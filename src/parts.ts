// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

// The parts that the messages share.

import { MESSAGE_STATUSES, type Code } from './codes.ts';
import type { EventReport, Options, Place, Status, Train, TrainId, Wagon } from './types.ts';
import { Unreadable } from './unreadable.ts';
import { hasValidCheckDigit } from './vehicle-number.ts';
import { child, find, requiredText, textOf, type Element } from './xml.ts';

/** What every report of a message needs from around it. */
export interface Context {
  version: string;
  messageId: string;
  sender: string;
  created?: string;
  options: Options;
}

/** Leaves out what is undefined, so that a missing part is missing and not empty. */
export function present<T extends object>(parts: { [K in keyof T]: T[K] | undefined }): T {
  return Object.fromEntries(Object.entries(parts).filter(([, v]) => v !== undefined)) as T;
}

/** The country's two letters and the primary code, filled to five digits. */
function placeCode(country: string | undefined, code: string | undefined): string | undefined {
  if (country === undefined || code === undefined) return undefined;
  if (!/^[A-Za-z]{2}$/.test(country) || !/^\d{1,5}$/.test(code) || Number(code) === 0) return undefined;
  return `${country.toUpperCase()}${code.padStart(5, '0')}`;
}

export function readPlace(element: Element | undefined): Place | undefined {
  if (!element) return undefined;
  const finer = child(element, 'LocationSubsidiaryIdentification');
  const finerCode = child(finer, 'LocationSubsidiaryCode');
  const country = textOf(element, 'CountryCodeISO');
  const primaryCode = textOf(element, 'LocationPrimaryCode');
  return present<Place>({
    country,
    primaryCode,
    name: textOf(element, 'PrimaryLocationName'),
    code: placeCode(country, primaryCode),
    local:
      finer &&
      present({
        code: finerCode?.text.trim() || undefined,
        type: finerCode?.attributes.LocationSubsidiaryTypeCode,
        company: textOf(finer, 'AllocationCompany'),
        name: textOf(finer, 'LocationSubsidiaryName'),
      }),
  });
}

export function readWagon(element: Element): Wagon {
  const field = 'WagonNumberFreight';
  const number = requiredText(element, field);
  if (!/^\d{12}$/.test(number)) throw new Unreadable(`${field} is not twelve digits`);
  // Its check digit would be right.
  if (/^0+$/.test(number)) throw new Unreadable(`${field} is all zeros, which stands for no wagon`);
  return { number, valid: hasValidCheckDigit(number) };
}

export const readTrainIds = (elements: Element[]): TrainId[] =>
  elements.map((e) =>
    present<TrainId>({
      type: textOf(e, 'ObjectType'),
      company: textOf(e, 'Company'),
      core: textOf(e, 'Core'),
      variant: textOf(e, 'Variant'),
      timetableYear: textOf(e, 'TimetableYear'),
      startDate: textOf(e, 'StartDate'),
    }),
  );

export const readTrainNumber = (parent: Element): string =>
  requiredText(child(parent, 'OperationalTrainNumberIdentifier'), 'OperationalTrainNumber');

export function readStatus(message: Element): Status {
  const value = requiredText(message, 'MessageStatus');
  if (!Object.hasOwn(MESSAGE_STATUSES, value)) {
    throw new Unreadable(`MessageStatus ${value.slice(0, 20)} is none of 1, 2 and 3`);
  }
  return MESSAGE_STATUSES[value]!;
}

export const hasDangerousGoods = (element: Element): boolean =>
  find(element, (e) => e.name === 'DangerousGoodsIndication').length > 0;

export const NOTES = {
  checkDigit: 'the check digit of the wagon number is wrong',
  noStartDate: 'the train has a number and no start date. The same number can run on other days too',
  dangerousGoods: 'it carries details of dangerous goods',
  modification: 'it changes an earlier message, and does not say which',
  noPlace: 'the message names no place',
} as const;
export const FORECAST = 'the time is later than the message itself, so it can only be a forecast';
export const DELETION = 'the message takes back an earlier one';

export const withoutStartDate = (train: Train | undefined): boolean =>
  train !== undefined && !train.ids.some((id) => id.startDate !== undefined);

/** The event that a code names, or null with the reason. `against` is a reason from the message itself. */
export function nameEvent(
  list: 'EventType' | 'TrainLocationStatus',
  code: string,
  known: Code | undefined,
  against: string | undefined,
): Pick<EventReport, 'event' | 'why'> {
  if (!known) return { event: null, why: `the schema has no ${list} ${code.slice(0, 20)}` };
  const why = known.unclear ?? against;
  if (why !== undefined) return { event: null, why: `${list} ${code}${known.name ? ` (${known.name})` : ''}: ${why}` };
  return { event: { list, code, name: known.name } };
}
