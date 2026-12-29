<!--
SPDX-FileCopyrightText: 2026 The Wagonnote authors
SPDX-License-Identifier: Apache-2.0
-->

# Wagonnote

Reads the European Union's standard rail freight messages, and gives them back as plain data.

Railways in the EU tell each other in XML what happens to a wagon, where a train is and which wagons are in it. The rules are in Regulation (EU) 2026/253 (Telematics TSI, before that TAF TSI), and the format has had a dozen versions since 2.1. Wagonnote reads them all into one shape.

It has no dependencies, sends nothing anywhere, and never guesses: what it cannot be sure of is kept as sent, with a note.

**Status: draft.** Version 4.0 has been tried only on made-up messages that the official schema accepts, because no published real one was found.

## Get it

It is not on npm yet. Build it from this repository:

```console
git clone https://github.com/lsangarapillai/wagonnote.git
cd wagonnote
npm ci
npm run build
npm install --global .
```

## Use it

```ts
import { readFileSync } from 'node:fs';
import { decode, readMessages } from 'wagonnote';

const file = readFileSync('samples/wagon-status-3.5.xml');
for (const message of readMessages(decode(file), { zone: 'Europe/Vienna' })) {
  for (const report of message.reports) {
    if (report.kind !== 'wagon event') continue;
    console.log(report.wagon?.number, report.event?.name, report.time, report.sent.place?.code);
  }
}
```

Or from the command line, as text or with `--json`:

```console
$ wagonnote samples/train-running-4.0-pass-through.xml
TrainRunningInformationMessage 4.0: read
  train 45610, DE03100, 2026-11-17T14:05:00Z: Pass through (05)
```

It needs Node.js 22.18 or newer. The library itself uses nothing of Node, only what browsers have too.

## What it reads

| Message | About | Versions |
|---|---|---|
| `WagonStatusMessages` | What happened to a wagon, all 13 events | 3.4 to 4.0 |
| `TrainRunningInformationMessage` | When a train arrived, left or passed | 2.1 to 4.0 |
| `TrainCompositionMessage` | Which wagons are in a train, in order | 2.1 to 4.0 |
| Eleven older messages, such as `WagonArrivalNoticeMessage` | One event of one wagon, before the wagon status message replaced them | 2.1 to 3.4 |

Any other message or version is answered with `not supported`. [docs/codes.md](docs/codes.md) lists the codes.

## What comes back

One `Message` for each message in the file, with its `reports` and, under `refused`, those that could not be used and why. A report has:

- **`event`**: the event by its official name and code, or `null` with the reason in `why`.
- **`time`**: in UTC, or `null` when the message does not settle it.
- **`sent`**: time, place, companies and codes exactly as sent. `sent.all` is the whole report, so nothing is lost.
- **`notes`**: what a person should know before using it.

## When it does not guess

| Case | Answer |
|---|---|
| A time without a time zone, which the schema allows | Kept as sent. In UTC only when you give the sender's `zone` |
| A local time that came twice, or never, when the clocks changed | Kept as sent, no UTC time |
| An event later than the message that reports it | No event: it can only be a forecast |
| The same as written, but one of the two times has no time zone | No event. With the sender's `zone` it can be told |
| A message that takes back an earlier one | No event. A train list has `stands: false` |
| A code that the schema does not have, or gives no name | No event |
| An older notice whose time the schema calls scheduled | The event, and the time only as sent |
| A wrong check digit, a wagon listed twice, a count that does not add up | Kept, with a note |
| No wagon number, or a time or position that is not one | That report is refused, and the others are read |
| A header whose type belongs to another message, or two train numbers that differ | The message is refused |
| A wagon with no word about dangerous goods | `dangerousGoods: false`, which is no proof that there are none |
| XML that declares entities of its own | The file is refused |

It checks what it uses. It does not validate a message against the schema.

A train list is the composition that was planned. It does not show that the wagons left.

## Work on it

```console
npm ci
npm run typecheck
npm test
```

`scripts/check-schema.ts` compares the code lists and the samples with the EU Agency for Railways' own schema files. Its first lines say where to get them. See [CONTRIBUTING.md](CONTRIBUTING.md). Found a message that it reads wrongly? Open an issue, with a made-up sample.

## Licence

[Apache-2.0](LICENSES/Apache-2.0.txt). Where the names, codes and samples come from is in [docs/sources.md](docs/sources.md). This project is not connected to the EU Agency for Railways.
