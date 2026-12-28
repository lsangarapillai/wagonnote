<!--
SPDX-FileCopyrightText: 2026 The Wagonnote authors
SPDX-License-Identifier: Apache-2.0
-->

# Contributing

- **No real messages.** They hold wagon numbers, customers and dangerous goods of real companies. Make up a sample that shows the same thing, and say in a comment at its top that it is made up.
- **A new version or message** needs a sample that the official schema accepts. Show it with `scripts/check-schema.ts`.
- **Do not guess.** Where a message leaves something open, keep what was sent and add a note.
- **Before you send a change:** `npm run format`, `npm run typecheck`, `npm test`, and `reuse lint`.
- **Licence labels:** every file says who holds it and under which licence, as [REUSE](https://reuse.software) asks. Files that cannot hold a comment are listed in `REUSE.toml`.
- **Sign off your commits** with `git commit -s`. With it you state the [Developer Certificate of Origin](https://developercertificate.org): that you may give this work under the project's licence.
