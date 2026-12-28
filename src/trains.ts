// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

// One train: when it arrived, left or passed, and which wagons are in it.

import { TRAIN_EVENTS } from './codes.ts';
import {
  DELETION,
  FORECAST,
  hasDangerousGoods,
  nameEvent,
  NOTES,
  present,
  readPlace,
  readStatus,
  readTrainIds,
  readTrainNumber,
  readWagon,
  withoutStartDate,
  type Context,
} from './parts.ts';
import { isAfterMessage, isoSeconds, toUtc } from './time.ts';
import type { CompositionReport, EventReport, Train } from './types.ts';
import { Unreadable } from './unreadable.ts';
import { asPlain, child, childrenOf, requiredText, textOf, type Element } from './xml.ts';

/** A TrainRunningInformationMessage, which is one report. */
export function readTrainRunning(message: Element, id: string, context: Context): EventReport {
  const {
    version,
    options: { zone },
  } = context;
  const report = child(message, 'TrainLocationReport');
  const code = requiredText(report, 'TrainLocationStatus');
  const time = requiredText(report, 'LocationDateTime');
  const status = readStatus(message);
  const moment = toUtc(time, 'LocationDateTime', zone);
  const known = Object.hasOwn(TRAIN_EVENTS, code) ? TRAIN_EVENTS[code] : undefined;
  const place = readPlace(child(report, 'Location'));
  if (!place) throw new Unreadable('Location is missing');
  const booked = textOf(report, 'BookedLocationDateTime');

  const train = present<Train>({
    number: readTrainNumber(message),
    ids: readTrainIds(childrenOf(child(message, 'TrainOperationalIdentification'), 'TransportOperationalIdentifiers')),
    operator: textOf(message, 'ResponsibleRU'),
  });
  const against =
    status === 'deletion'
      ? DELETION
      : isAfterMessage(time, 'LocationDateTime', context.created, zone)
        ? FORECAST
        : undefined;

  const notes: string[] = [];
  if (moment.utc === null) notes.push(moment.why);
  if (status === 'modification') notes.push(NOTES.modification);
  if (withoutStartDate(train)) notes.push(NOTES.noStartDate);
  if (booked !== undefined && version === '3.5') {
    notes.push('in version 3.5 the booked time is the last replanned one, and in 4.0 the one in the path contract');
  }
  if (known?.name && /^(2|3\.[0-3])/.test(version)) {
    notes.push(
      `the schema of version ${version} lists the code with no name. The name is from 3.4, the first that has them`,
    );
  }

  return present<EventReport>({
    kind: 'train event',
    id,
    train,
    ...nameEvent('TrainLocationStatus', code, known, against),
    time: moment.utc === null ? null : isoSeconds(moment.utc),
    sent: present<EventReport['sent']>({
      event: code,
      name: known?.name || undefined,
      time,
      place,
      reporter: context.sender,
      sender: context.sender,
      created: context.created,
      status,
      booked,
      referenced: textOf(report, 'ReferencedLocationDateTime'),
      all: asPlain(message),
    }),
    notes,
  });
}

function repeated<T>(values: T[]): T[] {
  const seen = new Set<T>();
  return [...new Set(values.filter((v) => seen.has(v) || !seen.add(v)))];
}

/** One section of the journey in a TrainCompositionMessage, with the wagons on it. */
export function readComposition(message: Element, section: Element, id: string, context: Context): CompositionReport {
  const status = readStatus(message);
  const journey = child(section, 'JourneySection');
  const start = child(journey, 'JourneySectionOrigin');
  const end = child(journey, 'JourneySectionDestination');
  const responsible = child(journey, 'ResponsibilityActualSection');
  const running = child(section, 'TrainRunningData');
  const from = readPlace(start);
  const to = readPlace(end);
  if (!from || !to) throw new Unreadable('the section of the journey does not say from where to where');

  const wagons = childrenOf(section, 'WagonData').map((data) => {
    const position = requiredText(data, 'WagonTrainPosition');
    if (!/^\d{1,3}$/.test(position) || Number(position) === 0) {
      throw new Unreadable(`WagonTrainPosition ${position.slice(0, 20)} is not a place from 1 to 999`);
    }
    return { ...readWagon(data), position: Number(position), dangerousGoods: hasDangerousGoods(data) };
  });
  const train = {
    number: readTrainNumber(message),
    ids: readTrainIds(childrenOf(message, 'TransportOperationalIdentifiers')),
  };

  // Whatever does not add up is said. Nothing is dropped or put in another order.
  const notes: string[] = [];
  const wrong = wagons.filter((w) => !w.valid).length;
  const sameNumber = repeated(wagons.map((w) => w.number));
  const samePosition = repeated(wagons.map((w) => w.position));
  const vehicles = textOf(child(running, 'TrainRunningTechData'), 'NumberOfVehicles');
  const engines = childrenOf(section, 'LocoIdent').length;
  if (wagons.length === 0) notes.push('no wagon is listed');
  if (wrong > 0) notes.push(`${wrong} of ${wagons.length} wagon numbers have a wrong check digit`);
  if (sameNumber.length > 0) notes.push(`listed more than once: wagon ${sameNumber.slice(0, 5).join(', ')}`);
  if (samePosition.length > 0) notes.push(`more than one wagon at position ${samePosition.slice(0, 5).join(', ')}`);
  if (vehicles !== undefined && Number(vehicles) !== wagons.length + engines) {
    notes.push(
      `it does not add up: vehicles counted by the sender ${vehicles}, wagons listed ${wagons.length}, engines listed ${engines}`,
    );
  }
  if (status === 'modification') notes.push(NOTES.modification);
  if (status === 'deletion') notes.push(DELETION);
  if (hasDangerousGoods(section)) notes.push(NOTES.dangerousGoods);
  if (withoutStartDate(train)) notes.push(NOTES.noStartDate);

  return {
    kind: 'train composition',
    id,
    train,
    wagons,
    stands: status !== 'deletion',
    sent: present<CompositionReport['sent']>({
      status,
      sender: context.sender,
      created: context.created,
      from,
      to,
      bookedFrom: textOf(start, 'BookedLocationDateTime'),
      bookedTo: textOf(end, 'BookedLocationDateTime'),
      railway: requiredText(responsible, 'ResponsibleRU'),
      trackOperator: requiredText(responsible, 'ResponsibleIM'),
      dangerousGoods: textOf(running, 'DangerousGoodsIndicator'),
      all: asPlain(section),
    }),
    notes,
  };
}
