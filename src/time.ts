// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

// Times as the messages write them (xs:dateTime), to UTC. The time zone is optional in the
// schema. A time without one has no UTC time until the caller names the sender's zone.

import { reason, Unreadable } from './unreadable.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 86_400_000;
const formats = new Map<string, Intl.DateTimeFormat>();

function formatFor(zone: string): Intl.DateTimeFormat {
  let format = formats.get(zone);
  if (!format) {
    try {
      format = new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
      });
    } catch {
      throw new Unreadable(`unknown time zone ${zone.slice(0, 40)}`);
    }
    formats.set(zone, format);
  }
  return format;
}

/** How far a zone's clocks are ahead of UTC at a moment, in milliseconds. */
function ahead(zone: string, utc: number): number {
  const minute = Math.floor(utc / MINUTE) * MINUTE;
  const parts = Object.fromEntries(
    formatFor(zone)
      .formatToParts(minute)
      .map((p) => [p.type, Number(p.value)]),
  );
  return Date.UTC(parts.year!, parts.month! - 1, parts.day!, parts.hour!, parts.minute!) - minute;
}

/** Every moment that a local clock can stand for: none in the hour that is left out, two in the one that comes twice. */
function moments(local: number, zone: string): { fits: number[]; near: number[] } {
  const offsets = new Set([ahead(zone, local - DAY), ahead(zone, local + DAY)]);
  const near = [...offsets].map((offset) => local - offset);
  return { near, fits: near.filter((utc) => utc + ahead(zone, utc) === local) };
}

/** A local clock to UTC. Twice a year an hour is missing or comes twice, and then it is not guessed. */
function localToUtc(local: number, zone: string): number {
  const { fits } = moments(local, zone);
  if (fits.length === 1) return fits[0]!;
  throw new Unreadable(
    fits.length === 0
      ? 'this local time does not exist, the clocks went forward'
      : 'this local time happened twice, the clocks went back',
  );
}

interface Clock {
  /** The clock as written, counted as if it were UTC. */
  local: number;
  /** Minutes ahead of UTC, when the time says so. */
  offset?: number;
  /** The digits of the second beyond the third, which `local` cannot hold. */
  finer: string;
}

function parseClock(value: string, field: string): Clock {
  const match = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d):(\d\d)(?:\.(\d+))?(?:(Z)|([+-])(\d\d):(\d\d))?$/.exec(value);
  const bad = () => new Unreadable(`${field} is not a time: ${value.slice(0, 40)}`);
  if (!match) throw bad();
  const [year, month, day, hour, minute, second] = match.slice(1, 7).map(Number) as [
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  const date = new Date(Date.UTC(year, month - 1, day));
  const realDate = date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  const fraction = match[7] ?? '';
  // The schema's own type lets a day end at 24:00:00, which is 00:00:00 of the next.
  const endOfDay = hour === 24 && minute === 0 && second === 0 && /^0*$/.test(fraction);
  if (!realDate || (hour > 23 && !endOfDay) || minute > 59 || second > 59) throw bad();
  const milliseconds = Number(fraction.slice(0, 3).padEnd(3, '0'));
  const finer = fraction.slice(3).replace(/0+$/, '');
  const local = Date.UTC(year, month - 1, day, hour, minute, second, milliseconds);
  if (match[8]) return { local, finer, offset: 0 };
  if (!match[9]) return { local, finer };
  const offset = Number(match[10]) * 60 + Number(match[11]);
  if (Number(match[11]) > 59 || offset > 14 * 60) throw bad();
  return { local, finer, offset: match[9] === '-' ? -offset : offset };
}

export type Moment = { utc: number } | { utc: null; why: string };

/** The moment in UTC, or null with the reason. */
export function toUtc(value: string, field: string, zone: string | undefined): Moment {
  const clock = parseClock(value, field);
  if (clock.offset !== undefined) return { utc: clock.local - clock.offset * MINUTE };
  if (zone === undefined) return { utc: null, why: `${field} has no time zone, and none was given for this sender` };
  formatFor(zone); // an unknown zone is the caller's mistake, and not a reason to go on without
  const minute = Math.floor(clock.local / MINUTE) * MINUTE;
  try {
    return { utc: localToUtc(minute, zone) + (clock.local - minute) };
  } catch (e) {
    return { utc: null, why: `${field}: ${reason(e)}` };
  }
}

export const isoSeconds = (utc: number): string => new Date(utc).toISOString().replace(/\.\d{3}Z$/, 'Z');

/** The first and the last moment that a time can stand for. Zones reach from 14 hours behind UTC to 14 ahead. */
function span({ local, offset }: Clock, zone: string | undefined): [first: number, last: number] {
  if (offset !== undefined) return [local - offset * MINUTE, local - offset * MINUTE];
  if (zone === undefined) return [local - 14 * HOUR, local + 14 * HOUR];
  const minute = Math.floor(local / MINUTE) * MINUTE;
  const { fits, near } = moments(minute, zone);
  const all = (fits.length > 0 ? fits : near).map((utc) => utc + (local - minute));
  return [Math.min(...all), Math.max(...all)];
}

/**
 * Whether an event lies after the message that reports it, as far as the two times settle it.
 * Two times without a zone, from one sender, are compared as they stand. Where the two do not
 * settle it, the answer is "perhaps" when the event is the later one as written, and else "not settled".
 */
export function isAfterMessage(
  event: string,
  field: string,
  message: string | undefined,
  zone: string | undefined,
): 'yes' | 'perhaps' | 'not settled' | 'no' {
  if (message === undefined) return 'no';
  const a = parseClock(event, field);
  const b = parseClock(message, 'the time of the message');
  const later = (x: number, y: number) => x > y || (x === y && a.finer > b.finer);
  if (a.offset === undefined && b.offset === undefined) {
    if (!later(a.local, b.local)) return 'no';
    if (zone === undefined) return 'yes';
  }
  const [firstEvent, lastEvent] = span(a, zone);
  const [firstMessage, lastMessage] = span(b, zone);
  if (later(firstEvent, lastMessage)) return 'yes';
  if (!later(lastEvent, firstMessage)) return 'no';
  return later(a.local, b.local) ? 'perhaps' : 'not settled';
}
