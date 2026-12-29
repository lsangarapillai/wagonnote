// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

import { CURRENT_VERSION, GONE_AFTER_2_5, MESSAGES, type MessageType } from './codes.ts';
import type { Context } from './parts.ts';
import { readComposition, readTrainRunning } from './trains.ts';
import type { AnyReport, Message, Options } from './types.ts';
import { reason } from './unreadable.ts';
import { readOlderWagonMessage, readWagonStatus } from './wagons.ts';
import {
  child,
  childrenOf,
  EARLIER_NAMESPACE,
  find,
  isRail,
  NAMESPACE,
  parseXml,
  requiredText,
  textOf,
  type Element,
} from './xml.ts';

const isKnown = (e: Element): boolean => Object.hasOwn(MESSAGES, e.name);
/** One that is read, or another rail message. Each has a header, and an envelope is known by the messages in it. */
const isMessage = (e: Element): boolean =>
  isKnown(e) || (isRail(e) && childrenOf(e, 'MessageHeader').length > 0 && find(e, isKnown).length === 0);

/**
 * Every rail message in the text of an XML file, also inside an envelope. A bad message or
 * report is in the answer with its reason. It throws for nothing that a message can hold.
 */
export function readMessages(xml: string, options: Options = {}): Message[] {
  let root: Element;
  try {
    root = parseXml(xml);
  } catch (e) {
    return [unread('refused', 'unknown', null, reason(e))];
  }
  const found = find(root, isMessage);
  if (found.length === 0) {
    return [
      unread('not supported', root.name.slice(0, 80), null, 'this is not a message of the EU rail telematics rules'),
    ];
  }
  return found.map((e) => readMessage(e, options));
}

function unread(
  result: 'refused' | 'not supported',
  name: string,
  version: string | null,
  why: string,
  notes: string[] = [],
): Message {
  return { name, version, result, why, notes, reports: [], refused: [] };
}

function readMessage(element: Element, options: Options): Message {
  const name = element.name.slice(0, 80);
  const notes: string[] = [];
  let version: string | null = null;
  try {
    const header = child(element, 'MessageHeader');
    const reference = child(header, 'MessageReference');
    const inHeader = /^(\d+\.\d+)(\.\d+)*$/.exec(textOf(reference, 'MessageTypeVersion') ?? '')?.[1];
    const inNamespace = NAMESPACE.exec(element.space)?.[1];
    if (element.space !== '' && element.space !== EARLIER_NAMESPACE && inNamespace === undefined) {
      return unread(
        'not supported',
        name,
        null,
        `its namespace is not the EU rail agency's: ${element.space.slice(0, 120)}`,
      );
    }
    version = inNamespace ?? inHeader ?? null;

    const known = Object.hasOwn(MESSAGES, element.name) ? MESSAGES[element.name]! : undefined;
    if (!known) return unread('not supported', name, version, 'this message is not read yet');
    if (version === null)
      return unread(
        'not supported',
        name,
        null,
        'the message does not say which version of the schema it is written to',
      );
    if (!known.versions.includes(version)) {
      return unread(
        'not supported',
        name,
        version,
        `version ${version} is not read. Read are ${known.versions.join(', ')}`,
      );
    }

    if (inNamespace === undefined) {
      const lack = element.space === '' ? 'no namespace' : 'a namespace that names no version';
      notes.push(`the message has ${lack}, so its version is taken from its header: ${version}`);
    } else if (inHeader !== undefined && inHeader !== inNamespace) {
      notes.push(`the header says version ${inHeader}, the namespace ${inNamespace}. Read as ${inNamespace}`);
    }
    if (version !== CURRENT_VERSION)
      notes.push(`written to version ${version}. The version in force is ${CURRENT_VERSION}`);
    if (GONE_AFTER_2_5.has(element.name) && version.startsWith('3')) {
      notes.push(`the schema of version ${version} no longer has this message. Read as in 2.5, the last that had it`);
    }

    // Nobody can tell which of the two is wrong, so neither is believed.
    const type = textOf(reference, 'MessageType');
    if (type !== undefined && /^(\d{4}|SF\d\d)$/.test(type) && type !== known.type) {
      return unread('refused', name, version, `the header calls it type ${type}, and a ${name} is type ${known.type}`);
    }

    const created = textOf(reference, 'MessageDateTime');
    const context: Context = {
      version,
      messageId: requiredText(reference, 'MessageIdentifier'),
      sender: requiredText(header, 'Sender'),
      ...(created === undefined ? {} : { created }),
      options,
    };
    return readReports(element, known, context, notes);
  } catch (e) {
    return unread('refused', name, version, reason(e), notes);
  }
}

function readReports(message: Element, { kind }: MessageType, context: Context, notes: string[]): Message {
  const elements =
    kind === 'wagon status'
      ? childrenOf(message, 'WagonStatusMessage')
      : kind === 'train composition'
        ? childrenOf(message, 'TrainCompositionJourneySection')
        : [message];
  const readOne = (element: Element, id: string): AnyReport => {
    switch (kind) {
      case 'wagon status':
        return readWagonStatus(element, id, context);
      case 'older wagon message':
        return readOlderWagonMessage(element, id, context);
      case 'train running':
        return readTrainRunning(element, id, context);
      case 'train composition':
        return readComposition(message, element, id, context);
    }
  };

  const { name } = message;
  const { version } = context;
  if (elements.length === 0) return unread('refused', name, version, 'the message holds no report', notes);
  const reports: AnyReport[] = [];
  const refused: Message['refused'] = [];
  elements.forEach((element, i) => {
    try {
      reports.push(readOne(element, `${context.messageId}#${i + 1}`));
    } catch (e) {
      refused.push({ report: i + 1, why: reason(e) });
    }
  });
  if (reports.length === 0) return { ...unread('refused', name, version, refused[0]!.why, notes), refused };
  return { name, version, result: 'read', notes, reports, refused };
}
