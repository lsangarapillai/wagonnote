// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

// One wagon: the wagon status message, and the older messages with one event each.

import { LOADING_STATUSES, OLDER_MESSAGES, WAGON_EVENTS } from './codes.ts';
import {
  forecast,
  hasDangerousGoods,
  nameEvent,
  NOTES,
  present,
  readPlace,
  readTrainIds,
  readTrainNumber,
  readWagon,
  withoutStartDate,
  type Context,
} from './parts.ts';
import { isoSeconds, toUtc } from './time.ts';
import type { EventReport, Place, Train } from './types.ts';
import { Unreadable } from './unreadable.ts';
import { asPlain, child, childrenOf, requiredText, textOf, type Element } from './xml.ts';

function readLoading(parent: Element | undefined): string | undefined {
  const value = textOf(parent, 'LoadingStatus');
  return value !== undefined && Object.hasOwn(LOADING_STATUSES, value) ? LOADING_STATUSES[value] : value;
}

const isDegrees = (value: string, most: number): boolean =>
  /^[+-]?(\d+\.?\d*|\.\d+)$/.test(value) && Math.abs(Number(value)) <= most;

function readEventPlace(event: Element | undefined): Place | undefined {
  const information = child(event, 'EventLocationInformation');
  const station = readPlace(child(information, 'EventLocation'));
  const position = child(information, 'Position');
  if (!position) return station;
  const latitude = requiredText(position, 'Latitude');
  const longitude = requiredText(position, 'Longitude');
  if (!isDegrees(latitude, 90) || !isDegrees(longitude, 180)) {
    throw new Unreadable('Position is not a latitude and a longitude');
  }
  return { ...station, latitude, longitude };
}

/** One WagonStatusMessage out of WagonStatusMessages. */
export function readWagonStatus(report: Element, id: string, context: Context): EventReport {
  const { zone } = context.options;
  const element = child(report, 'Event');
  const code = requiredText(element, 'EventType');
  const time = requiredText(element, 'EventDateTime');
  const reporter = requiredText(report, 'ReportingRU');
  const created = textOf(report, 'MessageCreationDateTime');
  const wagon = readWagon(report);
  const moment = toUtc(time, 'EventDateTime', zone);
  const place = readEventPlace(element);
  const known = Object.hasOwn(WAGON_EVENTS, code) ? WAGON_EVENTS[code] : undefined;

  const order = forecast(time, 'EventDateTime', created, zone);
  const against =
    order.against ?? (code === '60' && place?.latitude === undefined ? 'the message holds no coordinates' : undefined);

  const trainElement = child(report, 'Train');
  const train =
    trainElement &&
    present<Train>({
      number: readTrainNumber(trainElement),
      ids: readTrainIds(
        childrenOf(child(trainElement, 'TrainOperationalIdentification'), 'TransportOperationalIdentifiers'),
      ),
      departureDate: textOf(trainElement, 'TrainDepartureDate'),
      operator: textOf(trainElement, 'TrainOperatingRU'),
    });

  const notes: string[] = [];
  if (moment.utc === null) notes.push(moment.why);
  if (order.note) notes.push(order.note);
  if (!wagon.valid) notes.push(NOTES.checkDigit);
  // An irregularity, and its end, may come without a place.
  if (!place && code !== '06' && code !== '16')
    notes.push(`${NOTES.noPlace}, though the schema asks for one with this event`);
  if (hasDangerousGoods(report)) notes.push(NOTES.dangerousGoods);

  return present<EventReport>({
    kind: 'wagon event',
    id,
    wagon,
    train,
    ...nameEvent('EventType', code, known, against),
    time: moment.utc === null ? null : isoSeconds(moment.utc),
    sent: present<EventReport['sent']>({
      event: code,
      name: known?.name,
      time,
      place,
      reporter,
      sender: context.sender,
      created,
      loading: readLoading(report),
      from: readPlace(child(report, 'ShippingLocation')),
      to: readPlace(child(report, 'DestinationLocation')),
      all: asPlain(report),
    }),
    notes,
  });
}

/** One of the eleven older messages, each of which is a report by itself. */
export function readOlderWagonMessage(message: Element, id: string, context: Context): EventReport {
  const { zone } = context.options;
  const known = OLDER_MESSAGES[message.name]!;
  const holder = child(message, known.element);
  const point = message.name === 'WagonExceptionMessage' ? child(holder, 'ExceptionPoint') : holder;
  const information = child(message, 'WagonInformation');
  const time = requiredText(point, known.time);
  const wagon = readWagon(information ?? message);
  const place = readPlace(child(point, known.place));
  const moment = toUtc(time, known.time, zone);

  const number = textOf(message, 'OperationalTrainNumber');
  const train = number === undefined ? undefined : { number, ids: readTrainIds(childrenOf(message, 'TrainID')) };

  const order = forecast(time, known.time, context.created, zone);

  const notes: string[] = [];
  if (moment.utc === null) notes.push(moment.why);
  if (order.note) notes.push(order.note);
  if (known.scheduled) {
    notes.push(
      'the older schema describes this time as the scheduled one, so it is kept as sent and not given as the moment of the event',
    );
  }
  if (!wagon.valid) notes.push(NOTES.checkDigit);
  if (!place) notes.push(NOTES.noPlace);
  if (hasDangerousGoods(message)) notes.push(NOTES.dangerousGoods);
  if (child(message, 'Customers')) notes.push('it names a customer, perhaps with contact details');
  if (withoutStartDate(train)) notes.push(NOTES.noStartDate);

  const unclear = known.unclear ?? order.against;
  const named = known.code !== undefined && unclear === undefined;
  if (named)
    notes.push(
      `${message.name} says that ${known.about}. Taking that for EventType ${known.code} is our reading, not an official table`,
    );

  return present<EventReport>({
    kind: 'wagon event',
    id,
    wagon,
    train,
    event: named ? { list: 'EventType', code: known.code!, name: WAGON_EVENTS[known.code!]!.name } : null,
    why: named ? undefined : `${message.name} (${known.about}): ${unclear}`,
    time: moment.utc === null || known.scheduled ? null : isoSeconds(moment.utc),
    sent: present<EventReport['sent']>({
      event: message.name,
      time,
      place,
      reporter: context.sender,
      sender: context.sender,
      created: context.created,
      loading: readLoading(information),
      all: asPlain(message),
    }),
    notes,
  });
}
