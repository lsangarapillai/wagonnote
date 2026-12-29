// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

// The names and codes of schema 4.0.0 of the EU rail telematics rules (Regulation (EU)
// 2026/253), and which messages are read in which versions.
// scripts/check-schema.ts compares these lists with the official schema files.

export interface Code {
  /** The schema's name for the code. Empty when it gives none. */
  name: string;
  /** Where the regulation describes the event: a point of its Annex. */
  law?: string;
  /** Why the code alone does not name an event. */
  unclear?: string;
}

/** EventType, in the wagon status message. */
export const WAGON_EVENTS: Record<string, Code> = {
  '10': { name: 'Wagon Ready To Pull', law: '3.2.1.3' },
  '20': { name: 'Wagon Pulled', law: '3.2.1.4' },
  '01': { name: 'Wagon Left Origin', law: '3.2.1.5' },
  '04': { name: 'Wagon Arrival', law: '3.2.1.6' },
  '03': { name: 'Wagon Departure', law: '3.2.1.7' },
  '13': { name: 'Passed through' },
  '14': { name: 'Wagon Handed Over', law: '3.2.1.8' },
  '24': { name: 'Wagon Taken Over', law: '3.2.1.9' },
  '06': { name: 'Wagon Journey Irregularity', law: '3.2.1.10' },
  // The regulation calls this one "Wagon Journey Rectified".
  '16': { name: 'Wagon Journey Recovered', law: '3.2.1.11' },
  '05': { name: 'Wagon Reached Destination', law: '3.2.1.12' },
  '15': { name: 'Wagon Delivered', law: '3.2.1.13' },
  '60': { name: 'GPS Location' },
};

const NO_NAME = 'the schema gives this code no name';
const ABOUT_A_WAGON = 'the code is about a wagon, in a message that names only a train';

/** TrainLocationStatus, in the train running information message. */
export const TRAIN_EVENTS: Record<string, Code> = {
  '00': { name: 'Not specified', unclear: 'that names no event' },
  '01': { name: 'Arrival at destination' },
  '02': { name: 'Departure at origin' },
  '03': { name: 'Intermediate arrival' },
  '04': { name: 'Intermediate departure' },
  '05': { name: 'Pass through' },
  '06': { name: '', unclear: NO_NAME },
  '07': { name: '', unclear: NO_NAME },
  '08': { name: '', unclear: NO_NAME },
  '09': { name: '', unclear: NO_NAME },
  '10': { name: 'Not specified for wagon', unclear: ABOUT_A_WAGON },
  '11': { name: 'Wagon arrival at its destination by train', unclear: ABOUT_A_WAGON },
  '12': { name: 'Wagon departure from its station of origin by train', unclear: ABOUT_A_WAGON },
  '13': { name: 'Wagon arrival at reporting point by train', unclear: ABOUT_A_WAGON },
  '14': { name: 'Wagon departure from reporting point by train', unclear: ABOUT_A_WAGON },
  '15': { name: 'Wagon run-through at reporting point by train', unclear: ABOUT_A_WAGON },
  '16': { name: 'Wagon parked at reporting point', unclear: ABOUT_A_WAGON },
  '17': { name: 'Wagon shunted at reporting point', unclear: ABOUT_A_WAGON },
  '18': { name: 'Wagon arrived at reporting point', unclear: ABOUT_A_WAGON },
  '19': { name: 'Wagon departure from reporting point', unclear: ABOUT_A_WAGON },
};

export const MESSAGE_STATUSES: Record<string, 'creation' | 'modification' | 'deletion'> = {
  '1': 'creation',
  '2': 'modification',
  '3': 'deletion',
};
export const LOADING_STATUSES: Record<string, string> = { '0': 'empty', '1': 'loaded' };

/**
 * Before version 3.4 joined them into the wagon status message, each wagon event had a message
 * of its own. `code` is the EventType of today that we take it for. That step is ours and not
 * an official table: see docs/codes.md.
 */
export interface OlderMessage {
  /** The element that holds time and place, and what they are called in it. */
  element: string;
  time: string;
  place: 'Location' | 'Destination';
  /** What the message is for, in our words. */
  about: string;
  code?: string;
  /** Why no event of today fits. */
  unclear?: string;
  /** The older schema describes this time as the scheduled one. */
  scheduled?: true;
}

export const OLDER_MESSAGES: Record<string, OlderMessage> = {
  WagonReleaseNoticeMessage: {
    element: 'WagonPickupAtOrigin',
    time: 'DepartureTimeAtLocation',
    place: 'Location',
    about: 'the wagon can be fetched',
    code: '10',
    scheduled: true,
  },
  WagonDepartureNoticeMessage: {
    element: 'WagonAtDeparture',
    time: 'DepartureTimeAtLocation',
    place: 'Location',
    about: 'the wagon was fetched from where it stood',
    code: '20',
    scheduled: true,
  },
  WagonYardArrivalMessage: {
    element: 'YardArrival',
    time: 'ArrivalTimeAtLocationActual',
    place: 'Location',
    about: 'the wagon came to a yard on its way',
    code: '04',
  },
  WagonYardDepartureMessage: {
    element: 'YardDeparture',
    time: 'DepartureTimeAtLocation',
    place: 'Location',
    about: 'the wagon left a yard on its way',
    code: '03',
    scheduled: true,
  },
  WagonArrivalNoticeMessage: {
    element: 'ArrivalAtDestination',
    time: 'ArrivalTimeAtDestination',
    place: 'Destination',
    about: 'the wagon came to its destination',
    code: '05',
  },
  WagonDeliveryNoticeMessage: {
    element: 'DeliveryAtDestination',
    time: 'DeliveryTimeAtDestination',
    place: 'Destination',
    about: "the wagon was put on the consignee's siding",
    code: '15',
  },
  WagonInterchangeNoticeMessage: {
    element: 'DeliveryInterchangePoint',
    time: 'DeliveryTimeAtInterchange',
    place: 'Location',
    about: 'the next railway is asked to take the wagon',
    unclear: 'a request is no event, and its time is a planned one',
    scheduled: true,
  },
  WagonInterchangeSubNoticeMessage: {
    element: 'AcceptanceInterchangePoint',
    time: 'AcceptanceTimeAtInterchange',
    place: 'Location',
    about: 'the wagon was handed over to the next railway',
    code: '14',
  },
  WagonReceivedAtInterchangeMessage: {
    element: 'AcceptanceInterchangePoint',
    time: 'AcceptanceTimeAtInterchange',
    place: 'Location',
    about: 'the next railway took the wagon',
    code: '24',
  },
  WagonRefusedAtInterchangeMessage: {
    element: 'RefusalAtInterchange',
    time: 'RefusalTimeAtInterchange',
    place: 'Location',
    about: 'the next railway did not take the wagon',
    unclear: "today's list has no event for a refusal",
  },
  WagonExceptionMessage: {
    element: 'WagonExceptionReport',
    time: 'ExceptionTimeAtLocation',
    place: 'Location',
    about: 'something went wrong with the wagon, such as damage',
    code: '06',
  },
};

export type Kind = 'wagon status' | 'older wagon message' | 'train running' | 'train composition';
export interface MessageType {
  kind: Kind;
  /** The number that its header carries. */
  type: string;
  /**
   * The schema versions it is read in. An older one is listed only because the official schema
   * files show the fields used here to be the same in it.
   */
  versions: string[];
}

/** The version in force. */
export const CURRENT_VERSION = '4.0';
const V2 = ['2.5', '2.4', '2.3', '2.2', '2.1'];
const V3 = ['3.3', '3.2', '3.1', '3.0'];
const SINCE_2_1 = ['4.0', '3.5', '3.4', ...V3, ...V2];
const older = (type: string, versions = ['3.4', ...V3, ...V2]): MessageType => ({
  kind: 'older wagon message',
  type,
  versions,
});

export const MESSAGES: Record<string, MessageType> = {
  WagonStatusMessages: { kind: 'wagon status', type: '5020', versions: ['4.0', '3.5', '3.4'] },
  TrainRunningInformationMessage: { kind: 'train running', type: '4005', versions: SINCE_2_1 },
  TrainCompositionMessage: { kind: 'train composition', type: '3003', versions: SINCE_2_1 },
  WagonArrivalNoticeMessage: older('5002'),
  WagonDeliveryNoticeMessage: older('5003'),
  WagonDepartureNoticeMessage: older('5004'),
  WagonExceptionMessage: older('5007'),
  WagonInterchangeNoticeMessage: older('5009'),
  WagonInterchangeSubNoticeMessage: older('5010', V2),
  WagonReceivedAtInterchangeMessage: older('5012'),
  WagonRefusedAtInterchangeMessage: older('5013'),
  WagonReleaseNoticeMessage: older('5014'),
  WagonYardArrivalMessage: older('5015'),
  WagonYardDepartureMessage: older('5016'),
};

/**
 * The schemas from 3.0 on no longer hold these three, though they still list their numbers.
 * Published examples carry them labelled 3.4, so they are read as in 2.5, with a note.
 */
export const GONE_AFTER_2_5 = new Set([
  'WagonInterchangeNoticeMessage',
  'WagonReceivedAtInterchangeMessage',
  'WagonRefusedAtInterchangeMessage',
]);
