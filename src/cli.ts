#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

// wagonnote <file.xml> [--zone Europe/Budapest] [--json]
// Says what is in a file of rail messages. Nothing leaves the computer.

import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { decode, readMessages, Unreadable, type AnyReport } from './index.ts';

const USAGE = 'Usage: wagonnote <file.xml> [--zone Europe/Budapest] [--json]';

function fail(text: string, code: number): never {
  console.error(text);
  process.exit(code);
}

function options() {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { zone: { type: 'string' }, json: { type: 'boolean' } },
    });
    if (positionals.length === 1) return { file: positionals[0]!, ...values };
  } catch (e) {
    fail(`${(e as Error).message}\n${USAGE}`, 2);
  }
  return fail(USAGE, 2);
}

function load(file: string): string {
  try {
    return decode(readFileSync(file));
  } catch (e) {
    if (e instanceof Unreadable || (e as NodeJS.ErrnoException).code !== undefined)
      fail(`Not read: ${(e as Error).message}`, 1);
    throw e;
  }
}

function describe(report: AnyReport): string {
  if (report.kind === 'train composition') {
    const { from, to } = report.sent;
    const taken = report.stands ? '' : ', taken back';
    return `train ${report.train.number}, ${from.code ?? '?'} to ${to.code ?? '?'}: ${report.wagons.length} wagons${taken}`;
  }
  const { place } = report.sent;
  const who = report.wagon ? `wagon ${report.wagon.number}` : `train ${report.train!.number}`;
  const where = place?.code ?? (place?.latitude ? `${place.latitude} ${place.longitude}` : place?.name) ?? 'no place';
  const what = report.event ? `${report.event.name} (${report.event.code})` : `no event, ${report.why}`;
  return `${who}, ${where}, ${report.time ?? `${report.sent.time} as sent`}: ${what}`;
}

const { file, zone, json } = options();
const messages = readMessages(load(file), zone === undefined ? {} : { zone });
if (json) console.log(JSON.stringify(messages, null, 2));
else {
  for (const message of messages) {
    const version = message.version ? ` ${message.version}` : '';
    console.log(`${message.name}${version}: ${message.result}${message.why ? `, ${message.why}` : ''}`);
    for (const note of message.notes) console.log(`  Note: ${note}`);
    for (const report of message.reports) {
      console.log(`  ${describe(report)}`);
      for (const note of report.notes) console.log(`    Note: ${note}`);
    }
    for (const { report, why } of message.refused) console.log(`  Report ${report} refused: ${why}`);
  }
}
if (!messages.some((m) => m.result === 'read')) process.exitCode = 1;
