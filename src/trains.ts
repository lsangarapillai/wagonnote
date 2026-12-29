// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

// One train: when it arrived, left or passed, and which wagons are in it.

import { TRAIN_EVENTS } from './codes.ts';
import {
  DELETION,
  forecast,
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
import { isoSeconds, toUtc } from './time.ts';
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
  const order = forecast(time, 'LocationDateTime', context.created, zone);
  const against = status === 'deletion' ? DELETION : order.against;

  const notes: string[] = [];
  if (moment.utc === null) notes.push(moment.why);
  if (order.note) notes.push(order.note);
  if (status === 'modification') notes.push(NOTES.modification);
  if (withoutStartDate(train)) notes.push(NOTES.noStartDate);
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
    if (!/^\+?0*[1-9]\d{0,2}$/.test(position)) {
      throw new Unreadable(`WagonTrainPosition ${position.slice(0, 20)} is not a place from 1 to 999`);
    }
    return { ...readWagon(data), position: Number(position), dangerousGoods: hasDangerousGoods(data) };
  });
  // Versions 2.1 to 2.3 ask for the number twice. Nobody can tell which of two is wrong, so neither is believed.
  const number = readTrainNumber(message);
  const again = textOf(message, 'OperationalTrainNumber');
  if (again !== undefined && again !== number) {
    throw new Unreadable(`the message gives two train numbers, ${number.slice(0, 20)} and ${again.slice(0, 20)}`);
  }
  const train = {
    number,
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
  const allowed = textOf(running, 'DangerousGoodsIndicator');
  if ((allowed === '0' || allowed === 'false') && hasDangerousGoods(section)) {
    notes.push('it does not add up: the train is marked as one without dangerous goods');
  }
  if ((allowed === '1' || allowed === 'true') && !hasDangerousGoods(section)) {
    notes.push('the train is marked for dangerous goods, and no wagon is listed with any');
  }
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
      dangerousGoods: allowed,
      all: asPlain(section),
    }),
    notes,
  };
}
