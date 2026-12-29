// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

import type { Plain } from './xml.ts';

export interface Place {
  /** The parts exactly as sent. */
  country?: string;
  primaryCode?: string;
  name?: string;
  /** The operator's own finer code, such as a siding, and whose list it is from. */
  local?: { code?: string; type?: string; company?: string; name?: string };
  latitude?: string;
  longitude?: string;
  /** Country and code joined: HU and 1255 give HU01255. Missing when they cannot be. */
  code?: string;
}

export interface Wagon {
  number: string;
  /** Whether the check digit is right. */
  valid: boolean;
}

export interface TrainId {
  type?: string;
  company?: string;
  core?: string;
  variant?: string;
  timetableYear?: string;
  startDate?: string;
}

export interface Train {
  number: string;
  /** What tells this run of the train from another day's. Often missing. */
  ids: TrainId[];
  departureDate?: string;
  operator?: string;
}

export type Status = 'creation' | 'modification' | 'deletion';

interface Report {
  /** The sender's own number for the message, and which of its reports this is, from 1. */
  id: string;
  /** What a person should know before using the report. */
  notes: string[];
}

export interface EventReport extends Report {
  kind: 'wagon event' | 'train event';
  wagon?: Wagon;
  train?: Train;
  /**
   * The event by its official name, or null when the message does not say that one happened:
   * an unknown code, a forecast, a deleted message. `why` has the reason.
   */
  event: { list: 'EventType' | 'TrainLocationStatus'; code: string; name: string } | null;
  why?: string;
  /** In UTC. Null when it is not known, and `notes` says why. */
  time: string | null;
  /** Everything as the sender wrote it. */
  sent: {
    /** The code, or the name of the message for the older ones. */
    event: string;
    /** The schema's name for the code. */
    name?: string;
    time: string;
    place?: Place;
    /** The company that reports, and the one that sent the message. */
    reporter: string;
    sender: string;
    created?: string;
    /** For a train: whether the message is new, changes an earlier one or takes one back. */
    status?: Status;
    loading?: string;
    from?: Place;
    to?: Place;
    booked?: string;
    referenced?: string;
    /** The whole report as plain data, also the parts that have no field above. */
    all: Plain;
  };
}

export interface CompositionReport extends Report {
  kind: 'train composition';
  train: Train;
  /** In the sender's order. Position 1 is the first behind the front of the train. */
  wagons: (Wagon & {
    position: number;
    /** True when the message describes some on this wagon or gives an amount. False says only that it does not. */
    dangerousGoods: boolean;
  })[];
  /** False when the message takes back an earlier list. */
  stands: boolean;
  sent: {
    status: Status;
    sender: string;
    created?: string;
    from: Place;
    to: Place;
    bookedFrom?: string;
    bookedTo?: string;
    railway: string;
    trackOperator: string;
    dangerousGoods?: string;
    all: Plain;
  };
}

export type AnyReport = EventReport | CompositionReport;

export interface Message {
  /** The name of the message, such as WagonStatusMessages. */
  name: string;
  /** The schema version, from the namespace, or from the header when that names none. */
  version: string | null;
  result: 'read' | 'not supported' | 'refused';
  why?: string;
  notes: string[];
  reports: AnyReport[];
  /** Reports that could not be used, by their number in the message, from 1. */
  refused: { report: number; why: string }[];
}

export interface Options {
  /** The sender's time zone, such as Europe/Budapest, for times that carry none. */
  zone?: string;
}
