// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

// Times as the messages write them (xs:dateTime), to UTC. The time zone is optional in the
// schema. A time without one has no UTC time until the caller names the sender's zone.

import { reason, Unreadable } from './unreadable.ts';

const MINUTE = 60_000;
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

/** A local clock to UTC. Twice a year an hour is missing or comes twice, and then it is not guessed. */
function localToUtc(local: number, zone: string): number {
  const offsets = new Set([ahead(zone, local - DAY), ahead(zone, local + DAY)]);
  const fits = [...offsets].map((offset) => local - offset).filter((utc) => utc + ahead(zone, utc) === local);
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
  const realDate = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  if (!realDate || hour > 23 || minute > 59 || second > 59) throw bad();
  const milliseconds = Number((match[7] ?? '').slice(0, 3).padEnd(3, '0'));
  const local = Date.UTC(year, month - 1, day, hour, minute, second, milliseconds);
  if (match[8]) return { local, offset: 0 };
  if (!match[9]) return { local };
  const offset = Number(match[10]) * 60 + Number(match[11]);
  if (Number(match[11]) > 59 || offset > 14 * 60) throw bad();
  return { local, offset: match[9] === '-' ? -offset : offset };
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

/**
 * Whether an event lies after the message that reports it. Two times without a zone, from one
 * sender, are compared as they stand.
 */
export function isAfterMessage(
  event: string,
  field: string,
  message: string | undefined,
  zone: string | undefined,
): boolean {
  if (message === undefined) return false;
  const a = parseClock(event, field);
  const b = parseClock(message, 'the time of the message');
  if (a.offset === undefined && b.offset === undefined) return a.local > b.local;
  const x = toUtc(event, field, zone);
  const y = toUtc(message, 'the time of the message', zone);
  return x.utc !== null && y.utc !== null && x.utc > y.utc;
}
