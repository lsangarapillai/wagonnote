// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

export { CURRENT_VERSION, MESSAGES, OLDER_MESSAGES, TRAIN_EVENTS, WAGON_EVENTS } from './codes.ts';
export type { Code, Kind, MessageType, OlderMessage } from './codes.ts';
export { readMessages } from './read.ts';
export type {
  AnyReport,
  CompositionReport,
  EventReport,
  Message,
  Options,
  Place,
  Status,
  Train,
  TrainId,
  Wagon,
} from './types.ts';
export { Unreadable } from './unreadable.ts';
export { hasValidCheckDigit } from './vehicle-number.ts';
export { decode } from './xml.ts';
export type { Plain } from './xml.ts';
