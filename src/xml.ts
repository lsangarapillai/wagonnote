// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

// Just enough XML for these messages, with namespaces kept, because the namespace says which
// version of the schema a message is written to. Nothing is fetched, and a document that
// declares entities of its own is not read at all.

import { Unreadable } from './unreadable.ts';

export interface Element {
  name: string;
  /** The namespace's address, or "" when there is none. */
  space: string;
  attributes: Record<string, string>;
  children: Element[];
  text: string;
}

/**
 * An element as plain data with nothing left out: its text, or its children by name, as a
 * list where a name comes more than once. Attributes stand under "@name".
 */
export type Plain = string | { [name: string]: Plain | Plain[] };

/** The EU rail agency's address of the schema, with its version. */
export const NAMESPACE = /^http:\/\/www\.era\.europa\.eu\/schemes\/TAFTSI\/(\d+\.\d+)$/;
/** The railways' own address for these messages, from before the agency's. It names no version. */
export const EARLIER_NAMESPACE = 'http://taf-jsg.info/schemes';

const MAX_CHARACTERS = 50_000_000;
const MAX_DEPTH = 60;
const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

function unescape(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (whole, entity: string) => {
    if (entity[0] !== '#') return Object.hasOwn(ENTITIES, entity) ? ENTITIES[entity]! : whole;
    const hex = entity[1] === 'x' || entity[1] === 'X';
    const code = hex ? parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    const surrogate = code >= 0xd800 && code <= 0xdfff;
    return code > 0 && code <= 0x10ffff && !surrogate ? String.fromCodePoint(code) : whole;
  });
}

function splitName(name: string): [prefix: string, local: string] {
  const colon = name.indexOf(':');
  return colon < 0 ? ['', name] : [name.slice(0, colon), name.slice(colon + 1)];
}

function byteOrderMark(file: Uint8Array): string | undefined {
  if (file[0] === 0xff && file[1] === 0xfe) return 'utf-16le';
  if (file[0] === 0xfe && file[1] === 0xff) return 'utf-16be';
  if (file[0] === 0xef && file[1] === 0xbb && file[2] === 0xbf) return 'utf-8';
  return undefined;
}

/**
 * The text of a file in the encoding that it states: by its byte order mark, or else its first
 * line, or else UTF-8. It is never guessed. A file that is not in that encoding is not read.
 */
export function decode(file: Uint8Array): string {
  const firstLine = new TextDecoder('latin1').decode(file.subarray(0, 300));
  const stated = byteOrderMark(file) ?? /^<\?xml[^>]*?\sencoding\s*=\s*["']([^"']*)["']/.exec(firstLine)?.[1];
  const encoding = stated ?? 'utf-8';
  let decoder: TextDecoder;
  try {
    decoder = new TextDecoder(encoding, { fatal: true });
  } catch {
    throw new Unreadable(`the encoding ${encoding.slice(0, 40)} is not read`);
  }
  try {
    return decoder.decode(file);
  } catch {
    const how = stated === undefined ? 'and its first line states no other encoding' : 'the encoding that it states';
    throw new Unreadable(`the file is not in ${encoding.slice(0, 40)}, ${how}`);
  }
}

// One piece of XML at a time: comment, instruction, CDATA (1), end tag (2),
// start tag (3) with its attributes (4) and closing slash (5), text (6).
const TOKEN =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[([\s\S]*?)\]\]>|<\/([^\s<>]+)\s*>|<([^\s<>/!?]+)((?:\s+[^\s=<>/]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>|([^<]+)/y;
const ATTRIBUTE = /\s+([^\s=<>/]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;

export function parseXml(content: string): Element {
  if (content.length > MAX_CHARACTERS) throw new Unreadable('the file is too large to read in one go');
  const xml = content.replace(/^\uFEFF/, '').trimStart();
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Unreadable('the XML declares its own entities, which is not read');
  const broken = (): never => {
    throw new Unreadable('the XML is broken');
  };

  const top: Element = { name: '', space: '', attributes: {}, children: [], text: '' };
  const open: { element: Element; tag: string; spaces: Map<string, string> }[] = [
    { element: top, tag: '', spaces: new Map() },
  ];

  for (let at = 0; at < xml.length;) {
    TOKEN.lastIndex = at;
    const token = TOKEN.exec(xml);
    if (!token) return broken();
    at = TOKEN.lastIndex;
    const [, cdata, endTag, startTag, attributeText, slash, text] = token;
    const here = open.at(-1)!;

    if (cdata !== undefined) here.element.text += cdata;
    else if (text !== undefined) here.element.text += unescape(text);
    else if (endTag !== undefined) {
      if (open.length === 1 || endTag !== here.tag) broken();
      open.pop();
    } else if (startTag !== undefined) {
      let spaces = here.spaces;
      const attributes: Record<string, string> = {};
      for (const [, name, double, single] of attributeText!.matchAll(ATTRIBUTE)) {
        const [prefix, local] = splitName(name!);
        const value = unescape(double ?? single ?? '');
        if (name === 'xmlns' || prefix === 'xmlns') {
          if (spaces === here.spaces) spaces = new Map(spaces);
          spaces.set(name === 'xmlns' ? '' : local, value);
        } else if (prefix !== 'xsi') attributes[local] = value;
      }
      const [prefix, name] = splitName(startTag);
      if (prefix !== '' && !spaces.has(prefix)) broken();
      const element: Element = { name, space: spaces.get(prefix) ?? '', attributes, children: [], text: '' };
      here.element.children.push(element);
      if (slash === '') {
        if (open.length > MAX_DEPTH) broken();
        open.push({ element, tag: startTag, spaces });
      }
    }
  }
  if (open.length !== 1 || top.children.length !== 1 || top.text.trim() !== '') broken();
  return top.children[0]!;
}

/** The outermost elements for which `wanted` holds, in the order they come. */
export function find(from: Element, wanted: (e: Element) => boolean): Element[] {
  return wanted(from) ? [from] : from.children.flatMap((child) => find(child, wanted));
}

/** Real messages leave the namespace out in some elements, or name another version there. */
export const isRail = (e: Element): boolean =>
  e.space === '' || e.space === EARLIER_NAMESPACE || NAMESPACE.test(e.space);

/** The children that belong to the message. What stands in it under another namespace is somebody else's. */
export const ownChildren = (parent: Element): Element[] =>
  parent.children.filter((child) => child.space === parent.space || (isRail(child) && isRail(parent)));

export function childrenOf(parent: Element | undefined, name: string): Element[] {
  return parent ? ownChildren(parent).filter((child) => child.name === name) : [];
}

/** The one child of that name. Where the schema has one and the message two, none is picked. */
export function child(parent: Element | undefined, name: string): Element | undefined {
  const all = childrenOf(parent, name);
  if (all.length > 1) throw new Unreadable(`${name} comes ${all.length} times where there can be only one`);
  return all[0];
}

/** The text of the one child of that name, or undefined when it is missing or empty. */
export function textOf(parent: Element | undefined, name: string): string | undefined {
  return child(parent, name)?.text.trim() || undefined;
}

/** The same, for a part that has to be there. */
export function requiredText(parent: Element | undefined, name: string): string {
  const text = textOf(parent, name);
  if (text === undefined) throw new Unreadable(`${name} is missing`);
  return text;
}

export function asPlain(element: Element): Plain {
  const attributes = Object.entries(element.attributes).map(([k, v]) => [`@${k}`, v] as const);
  const text = element.text.trim();
  if (element.children.length === 0 && attributes.length === 0) return text;
  const groups = new Map<string, Plain[]>();
  for (const kid of element.children) {
    const group = groups.get(kid.name);
    if (group) group.push(asPlain(kid));
    else groups.set(kid.name, [asPlain(kid)]);
  }
  return Object.fromEntries([
    ...attributes,
    ...(text === '' ? [] : [['#text', text] as const]),
    ...[...groups].map(([name, all]) => [name, all.length === 1 ? all[0]! : all] as const),
  ]);
}
