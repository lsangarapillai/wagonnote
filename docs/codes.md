<!--
SPDX-FileCopyrightText: 2026 The Wagonnote authors
SPDX-License-Identifier: Apache-2.0
-->

# The codes

Names and codes are those of schema 4.0.0. "Law" is the point of the Annex to [Regulation (EU) 2026/253](https://eur-lex.europa.eu/eli/reg_impl/2026/253/oj/eng) that describes the event.

## A wagon: `EventType`

| Code | Name | Law |
|---|---|---|
| 10 | Wagon Ready To Pull | 3.2.1.3 |
| 20 | Wagon Pulled | 3.2.1.4 |
| 01 | Wagon Left Origin | 3.2.1.5 |
| 04 | Wagon Arrival, at a place on the way | 3.2.1.6 |
| 03 | Wagon Departure, from a place on the way | 3.2.1.7 |
| 14 | Wagon Handed Over, sent by the railway that gives | 3.2.1.8 |
| 24 | Wagon Taken Over, sent by the railway that takes | 3.2.1.9 |
| 06 | Wagon Journey Irregularity | 3.2.1.10 |
| 16 | Wagon Journey Recovered, in the law "Rectified" | 3.2.1.11 |
| 05 | Wagon Reached Destination | 3.2.1.12 |
| 15 | Wagon Delivered | 3.2.1.13 |
| 13 | Passed through | only in the schema |
| 60 | GPS Location | only in the schema |

## A train: `TrainLocationStatus`

| Code | Name | `event` |
|---|---|---|
| 00 | Not specified | `null` |
| 01 | Arrival at destination | yes |
| 02 | Departure at origin | yes |
| 03 | Intermediate arrival | yes |
| 04 | Intermediate departure | yes |
| 05 | Pass through | yes |
| 06 to 09 | none in the schema | `null` |
| 10 to 19 | about a wagon, in a message that names only a train | `null` |

The same number means different things in the two lists: 03 is a wagon's departure and a train's arrival. So a code always comes with the name of its list.

Before version 3.4 the schema listed the train codes without names. The names of 3.4 are used, and a note says so.

## The older wagon messages

**This table is ours.** We found no official one from these messages to today's codes. Corrections are welcome.

| Message | What it is for | Taken for |
|---|---|---|
| `WagonReleaseNoticeMessage` | The wagon can be fetched | 10 |
| `WagonDepartureNoticeMessage` | The wagon was fetched from where it stood | 20, and not 01 |
| `WagonYardArrivalMessage` | It came to a yard on its way | 04 |
| `WagonYardDepartureMessage` | It left a yard on its way | 03 |
| `WagonArrivalNoticeMessage` | It came to its destination | 05 |
| `WagonDeliveryNoticeMessage` | It was put on the consignee's siding | 15 |
| `WagonInterchangeSubNoticeMessage` | It was handed over to the next railway | 14 |
| `WagonReceivedAtInterchangeMessage` | The next railway took it | 24 |
| `WagonExceptionMessage` | Something went wrong with it | 06 |
| `WagonInterchangeNoticeMessage` | The next railway is asked to take it | none, a request is no event |
| `WagonRefusedAtInterchangeMessage` | The next railway did not take it | none, today's list has no refusal |

## Versions

- The version is taken from the schema's address in the message. Where there is none, or the railways' earlier address (`taf-jsg.info`), the header decides.
- A release of the older schemas and the address inside do not always agree. The one released as 3.4.0 calls itself 3.3, and 2.5.0 calls itself 2.4.
- The interchange notice, received and refused messages are not in the schemas from 3.0 on. Published examples carry them labelled 3.4 all the same, so they are read as in 2.5, with a note.
- `BookedLocationDateTime` is the last replanned time in 3.5, and the time in the path contract in 4.0.
