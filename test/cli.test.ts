// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';

const root = join(import.meta.dirname, '..');
const run = (...args: string[]) =>
  spawnSync(process.execPath, [join(root, 'src/cli.ts'), ...args], { cwd: join(root, 'samples'), encoding: 'utf8' });

test('it says what is in a file, as text or as JSON', () => {
  const text = run('wagon-status-4.0-hard-cases.xml', '--zone', 'Europe/Vienna');
  assert.equal(text.status, 0);
  assert.match(text.stdout, /wagon 338078459967, AT02001, 2026-11-17T17:20:00Z: Wagon Arrival \(04\)/);
  const [message] = JSON.parse(run('train-composition-4.0-two-sections.xml', '--json').stdout);
  assert.equal(message.reports.length, 2);
});

test('it fails when nothing was read, and says why', () => {
  assert.equal(run('wrong-message-status.xml').status, 1);
  const missing = run('no-such-file.xml');
  assert.deepEqual([missing.status, /Not read/.test(missing.stderr)], [1, true]);
  for (const args of [[], ['a.xml', 'b.xml'], ['a.xml', '--what']]) assert.equal(run(...args).status, 2);
});
