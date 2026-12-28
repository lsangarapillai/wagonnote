<!--
SPDX-FileCopyrightText: 2026 The Wagonnote authors
SPDX-License-Identifier: Apache-2.0
-->

# What this rests on, and its licences

Checked on 28 December 2026. This is not legal advice.

| Source | Its licence | What is here |
|---|---|---|
| [Schema files 4.0 of the EU Agency for Railways](https://gitlab.com/era-europa-eu/public/era-telematics-tsi/tsi_telematics) | EUPL-1.2, by the README of releases V4.0.0 and V4.1.0. The README was deleted after V4.1.0, and the files themselves say only "ERA 2023" | No file. Codes, their short names, and the names of elements |
| [Schema files 2.1 to 3.5](https://github.com/EU-Agency-for-Railways/TSI_TAF) | None stated, "© European Agency for Railways" | No file. Names of messages and elements |
| [Regulation (EU) 2026/253](https://eur-lex.europa.eu/eli/reg_impl/2026/253/oj/eng) | EU law, which may be reused | Point numbers |
| [Reports with railways' example messages](https://www.era.europa.eu/era-folder/compliance-reports) | The [agency's website](https://www.era.europa.eu/content/disclaimer-and-copyright-notice) allows reproduction with the source named, "save where otherwise stated". The examples are the railways' own, and the reports looked at name no licence | Nothing |

- **The samples are made up.** Every wagon, train, place and company in `samples/` is invented. The wagon numbers have a right check digit, so one may by chance belong to a real wagon.
- **The descriptions are in our own words**, and not copied from the schema's documentation.
- **No other package is needed to run it.** TypeScript (Apache-2.0), Prettier (MIT) and `@types/node` (MIT) are used to work on it, and are not passed on.
