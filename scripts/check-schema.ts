// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

// Compares our code lists with the EU rail agency's own schema files, and runs every sample
// through them. The schema files are not part of this project, so fetch them first:
//
//   git clone https://gitlab.com/era-europa-eu/public/era-telematics-tsi/tsi_telematics.git
//   node scripts/check-schema.ts tsi_telematics/TD_105_xsd
//
// To check the older versions as well, give a folder with one folder for each older release:
//
//   git clone https://github.com/EU-Agency-for-Railways/TSI_TAF.git
//   for t in $(git -C TSI_TAF tag | grep -v v5); do
//     mkdir -p older/$t; git -C TSI_TAF archive $t '*.xsd' | tar x -C older/$t
//   done
//   node scripts/check-schema.ts tsi_telematics/TD_105_xsd older
//
// A release and the address in its schema do not always agree: v3.4.0 calls itself 3.3. We go
// by the address, as messages do. It needs the program xmllint (libxml2).

import { spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import {
  GONE_AFTER_2_5,
  LOADING_STATUSES,
  MESSAGE_STATUSES,
  MESSAGES,
  OLDER_MESSAGES,
  TRAIN_EVENTS,
  WAGON_EVENTS,
} from '../src/codes.ts';
import { find, parseXml, type Element } from '../src/xml.ts';

const [current, older] = process.argv.slice(2);
if (!current) {
  console.error('Usage: node scripts/check-schema.ts <folder of schema 4.0> [<folder of older releases>]');
  process.exit(2);
}
const CATALOGUE = 'taf_cat_complete.xsd';
const SAMPLES = join(import.meta.dirname, '..', 'samples');
let wrong = 0;
function say(ok: boolean, text: string): void {
  if (!ok) wrong++;
  console.log(`${ok ? 'ok   ' : 'WRONG'} ${text}`);
}
const load = (folder: string, file: string): Element => parseXml(readFileSync(join(folder, file), 'utf8'));
const documentation = (e: Element): string =>
  find(e, (x) => x.name === 'documentation')
    .map((d) => d.text.replace(/\s+/g, ' ').trim())
    .join(' ');

// ---- the code lists

const schemas = [load(current, CATALOGUE), load(current, 'taf_cat_codelists.xsd')];
const address = schemas[0]!.attributes.targetNamespace ?? '';
say(address.endsWith('/TAFTSI/4.0'), `the schema's own address is ${address}`);

/** A list by the name of its element or type, followed to where the values are. */
function valuesOf(name: string, depth = 0): Map<string, string> {
  const definitions = schemas
    .flatMap((s) => s.children)
    .filter((e) => e.attributes.name === name && e.name !== 'attribute');
  const values = definitions.flatMap((d) => find(d, (e) => e.name === 'enumeration'));
  if (values.length > 0) return new Map(values.map((v) => [v.attributes.value ?? '', documentation(v)]));
  const next = definitions
    .flatMap((d) => [d.attributes.type, ...find(d, (e) => e.name === 'restriction').map((r) => r.attributes.base)])
    .find((type) => type !== undefined && !type.startsWith('xs:'));
  return next === undefined || depth > 5 ? new Map() : valuesOf(next.replace(/^.*:/, ''), depth + 1);
}

function compareCodes(list: string, ours: string[]): Map<string, string> {
  const theirs = valuesOf(list);
  const same = theirs.size > 0 && [...ours].sort().join() === [...theirs.keys()].sort().join();
  say(same, `${list}: ${ours.length} codes of ours, ${theirs.size} of the schema's`);
  return theirs;
}
for (const [list, ours] of [
  ['EventType', WAGON_EVENTS],
  ['TrainLocationStatus', TRAIN_EVENTS],
] as const) {
  const theirs = compareCodes(list, Object.keys(ours));
  for (const [code, { name }] of Object.entries(ours)) {
    const official = theirs.get(code) ?? '';
    if (name !== '' && !official.toLowerCase().startsWith(name.toLowerCase())) {
      say(false, `${list} ${code}: "${name}" here, "${official}" in the schema`);
    }
  }
}
compareCodes('MessageStatus', Object.keys(MESSAGE_STATUSES));
compareCodes('LoadingStatus', Object.keys(LOADING_STATUSES));

// ---- validation, a few at a time

const waiting: (() => void)[] = [];
let free = availableParallelism();
async function xmllint(folder: string, text: string): Promise<string | undefined> {
  if (free === 0) await new Promise<void>((go) => waiting.push(go));
  else free--;
  try {
    return await new Promise((done, fail) => {
      const run = spawn('xmllint', ['--noout', '--nonet', '--schema', join(folder, CATALOGUE), '-']);
      let errors = '';
      run.stderr.on('data', (d) => (errors += d));
      run.stdin.on('error', () => {});
      run.on('error', () => fail(new Error('xmllint could not be started (package libxml2-utils)')));
      run.on('close', (status) => {
        if (status === 0) return done(undefined);
        const line = errors.split('\n').find((l) => l.includes('error :'));
        done(line?.replace(/^.*error : /, '').slice(0, 170) ?? `xmllint ended with ${status}`);
      });
      run.stdin.end(text);
    });
  } finally {
    const next = waiting.shift();
    if (next) next();
    else free++;
  }
}
/** What is wrong with a message, or undefined when one of the schemas takes it. */
async function faultOf(folders: string[], text: string): Promise<string | undefined> {
  const faults = await Promise.all(folders.map((f) => xmllint(f, text)));
  return faults.includes(undefined) ? undefined : faults[0];
}

/** The older schemas by the version in their own address. Several releases can carry the same one. */
const olderSchemas = new Map<string, string[]>();
for (const release of older ? readdirSync(older).sort() : []) {
  const folder = join(older!, release);
  if (!existsSync(join(folder, CATALOGUE))) continue;
  const start = readFileSync(join(folder, CATALOGUE), 'utf8');
  const version = /targetNamespace="[^"]*TAFTSI\/(\d+\.\d+)"/.exec(start)?.[1];
  if (version) olderSchemas.set(version, [...(olderSchemas.get(version) ?? []), folder]);
}

// ---- the samples. One whose name begins with "wrong-" has to fail.

const samples = readdirSync(SAMPLES)
  .filter((f) => f.endsWith('.xml'))
  .sort()
  .map((file) => ({ file, text: readFileSync(join(SAMPLES, file), 'utf8') }));
await Promise.all(
  samples.map(async ({ file, text }) => {
    const version = /TAFTSI\/(\d+\.\d+)"/.exec(text)?.[1] ?? '';
    const folders = version === '4.0' ? [current] : (olderSchemas.get(version) ?? []);
    if (folders.length === 0) return console.log(`-     ${file}: no schema given for ${version}`);
    const fault = await faultOf(folders, text);
    say((fault === undefined) !== file.startsWith('wrong-'), `${file} is ${fault ? `not valid: ${fault}` : 'valid'}`);
  }),
);

// ---- the versions we say we read: in each, one of our older samples has to be valid as it stands, but for its address

const checks: Promise<void>[] = [];
const unchecked = new Set<string>();
if (olderSchemas.size > 0) {
  const texts = samples.filter((s) => s.file.startsWith('older-')).map((s) => s.text);
  for (const [name, { versions }] of Object.entries(MESSAGES)) {
    const mine = texts.filter((t) => t.includes(`<${name} `));
    for (const version of versions) {
      if (version === '4.0' || mine.length === 0) continue;
      const folders = olderSchemas.get(version);
      if (folders === undefined || (GONE_AFTER_2_5.has(name) && version.startsWith('3'))) {
        unchecked.add(`${name} ${version}`);
        continue;
      }
      // Two parts that we do not read moved between versions.
      const shapes = mine
        .map((t) => t.replace(/TAFTSI\/\d+\.\d+/g, `TAFTSI/${version}`))
        .flatMap((t) => [
          t,
          t.replace(/<LeadRU>.*?<\/LeadRU>/, ''),
          t.replace(/<DangerousGoodsDetails>(.*?)<\/DangerousGoodsDetails>/g, '$1'),
        ]);
      checks.push(
        Promise.all(shapes.map((t) => faultOf(folders, t))).then((faults) =>
          say(faults.includes(undefined), `${name} in ${version}: a sample of ours is valid`),
        ),
      );
    }
  }
  const oldest = olderSchemas.get('2.1')?.[0];
  if (oldest) {
    const root = load(oldest, CATALOGUE);
    for (const [name, { time, scheduled }] of Object.entries(OLDER_MESSAGES)) {
      const about = root.children
        .filter((e) => e.attributes.name === time)
        .map(documentation)
        .join(' ');
      if (scheduled) say(/scheduled/i.test(about), `${name}: ${time} is a scheduled time`);
    }
  }
}
await Promise.all(checks);
// No schema calls itself 2.5: its release kept the address of 2.4.
if (unchecked.size > 0) console.log(`-     no schema to check these against: ${[...unchecked].join(', ')}`);
if (wrong > 0) {
  console.error(`${wrong} wrong`);
  process.exit(1);
}
