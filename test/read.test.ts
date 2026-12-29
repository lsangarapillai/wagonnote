// SPDX-FileCopyrightText: 2026 The Wagonnote authors
// SPDX-License-Identifier: Apache-2.0

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  decode,
  MESSAGES,
  OLDER_MESSAGES,
  readMessages,
  TRAIN_EVENTS,
  Unreadable,
  WAGON_EVENTS,
  type CompositionReport,
  type EventReport,
  type Options,
} from '../src/index.ts';

const SAMPLES = join(import.meta.dirname, '..', 'samples');
const sample = (name: string) => readFileSync(join(SAMPLES, `${name}.xml`), 'utf8');
function only(xml: string, options?: Options) {
  const all = readMessages(xml, options);
  assert.equal(all.length, 1);
  return all[0]!;
}
const events = (xml: string, options?: Options) => only(xml, options).reports as EventReport[];
const lists = (xml: string) => only(xml).reports as CompositionReport[];
const notes = (r: { notes: string[] } | undefined) => r!.notes.join('\n');

const WAGON = '338078459967';
const ALL = sample('wagon-status-4.0-all-13-events');
const HARD = sample('wagon-status-4.0-hard-cases');
const PASS = sample('train-running-4.0-pass-through');
const LIST = sample('train-composition-4.0-two-sections');
const older = (name: string) => sample(`older-${name}`);

test('each of the 13 wagon events has its official name and code', () => {
  const codes = ['10', '20', '01', '13', '04', '14', '24', '06', '16', '03', '60', '05', '15'];
  assert.deepEqual(
    events(ALL).map((r) => r.event),
    codes.map((code) => ({ list: 'EventType', code, name: WAGON_EVENTS[code]!.name })),
  );
  assert.deepEqual(Object.keys(WAGON_EVENTS).sort(), codes.sort());
});

test('a wagon event has the wagon, the time in UTC and as sent, the place and the train', () => {
  const r = events(ALL)[4]!;
  assert.deepEqual(r.wagon, { number: WAGON, valid: true });
  assert.deepEqual([r.sent.time, r.time], ['2026-11-17T18:20:00+01:00', '2026-11-17T17:20:00Z']);
  assert.deepEqual(r.sent.place, { country: 'AT', primaryCode: '2001', name: 'Beispielgrenze', code: 'AT02001' });
  assert.deepEqual(
    [r.sent.loading, r.sent.from!.code, r.sent.to!.code, r.sent.to!.name],
    ['loaded', 'DE01255', 'HU01388', 'Mintaváros'],
  );
  assert.deepEqual(r.train, { number: '45610', ids: [], departureDate: '2026-11-17', operator: '9999' });
  assert.deepEqual([r.sent.reporter, r.notes], ['9999', []]);
  const { latitude, longitude } = events(ALL)[10]!.sent.place!;
  assert.deepEqual([latitude, longitude], ['47.6875', '17.6504']);
});

test('what was sent is kept whole, also the parts without a field of their own', () => {
  const all = events(ALL)[7]!.sent.all as any;
  assert.deepEqual(all.WagonJourneyIrregularity, {
    DamageCodes: { DamageCodePosition1: '1', DamageCodePosition2: '3', DamageOldOrNew: '1' },
    IsAbleToRun: 'false',
  });
});

test('an unknown code is kept, and names no event', () => {
  for (const [xml, code] of [
    [sample('wrong-event-code'), '99'],
    [sample('wrong-train-status'), '42'],
    [ALL.replace('<EventType>10<', '<EventType>toString<'), 'toString'],
  ] as const) {
    const r = events(xml)[0]!;
    assert.deepEqual([r.sent.event, r.sent.name, r.event], [code, undefined, null]);
    assert.match(r.why!, /the schema has no/);
  }
});

test('a time after its own message is a forecast, and no event', () => {
  assert.match(events(HARD)[2]!.why!, /Wagon Arrival\): the time is later than the message itself/);
  assert.equal(events(sample('train-running-4.0-forecast'))[0]!.event, null);
  // Two times without a zone, from the same sender, can still be compared.
  const bare = ALL.replaceAll('+01:00', '');
  assert.equal(events(bare)[4]!.event!.code, '04');
  assert.equal(events(bare.replace('2026-11-17T18:20:00', '2026-11-18T18:20:00'))[4]!.event, null);
});

test('a time without a zone has no UTC time until the zone is given', () => {
  assert.equal(events(HARD)[0]!.time, null);
  assert.match(notes(events(HARD)[0]), /has no time zone/);
  const known = events(HARD, { zone: 'Europe/Vienna' });
  assert.equal(known[0]!.time, '2026-11-17T17:20:00Z');
  const refused = only(HARD, { zone: 'Europe/Nowhere' }).refused;
  assert.ok(refused.length > 0 && refused.every((r) => /unknown time zone Europe\/Nowhere/.test(r.why)));
});

test('an hour that came twice, or never, is not guessed', () => {
  const at = (time: string) => events(ALL.replaceAll('2026-11-17T18:20:00+01:00', time), { zone: 'Europe/Vienna' })[4]!;
  assert.deepEqual(
    [at('2026-10-25T01:59:59').time, at('2026-10-25T03:00:00').time],
    ['2026-10-24T23:59:59Z', '2026-10-25T02:00:00Z'],
  );
  assert.equal(at('2026-10-25T02:30:00').time, null);
  assert.match(notes(at('2026-10-25T02:30:00')), /happened twice/);
  assert.equal(at('2026-03-29T02:30:00').time, null);
  assert.match(notes(at('2026-03-29T02:30:00')), /does not exist/);
  assert.equal(at('2026-07-01T12:00:00').time, '2026-07-01T10:00:00Z');
  assert.equal(at('2026-07-01T12:00:00.5-03:30').time, '2026-07-01T15:30:00Z');
});

test('coordinates only, no place, or a wrong check digit: kept, with a note', () => {
  const found = events(HARD);
  assert.deepEqual(
    [found[1]!.sent.place, found[1]!.event!.code],
    [{ latitude: '47.6875', longitude: '17.6504' }, '04'],
  );
  assert.match(notes(found[3]), /names no place/);
  assert.equal(found[4]!.wagon!.valid, false);
  assert.match(notes(found[4]), /check digit/);
  assert.match(found[5]!.why!, /holds no coordinates/);
  assert.deepEqual(events(ALL)[7]!.notes, [], 'an irregularity may come without a place');
});

test('a report that cannot be used is refused by itself, and the others are read', () => {
  const m = only(sample('wrong-reports-among-good-ones'));
  assert.deepEqual([m.result, m.reports.length, m.reports[0]!.id], ['read', 1, 'wrong-2#4']);
  assert.deepEqual(m.refused, [
    { report: 1, why: 'EventDateTime is not a time: 2026-02-31T18:20:00+01:00' },
    { report: 2, why: 'WagonNumberFreight is not twelve digits' },
    { report: 3, why: 'Position is not a latitude and a longitude' },
  ]);
  const twice = only(ALL.replace(/<Event>.*?<\/Event>/, (e) => e + e));
  assert.deepEqual(twice.refused, [{ report: 1, why: 'Event comes 2 times where there can be only one' }]);
  const zeros = only(older('WagonArrivalNoticeMessage').replaceAll(WAGON, '000000000000'));
  assert.deepEqual([zeros.result, /all zeros/.test(zeros.why!), zeros.refused.length], ['refused', true, 1]);
});

test('train times have the train, the place and the booked time', () => {
  const r = events(PASS)[0]!;
  assert.deepEqual(
    [r.kind, r.event, r.time, r.wagon],
    [
      'train event',
      { list: 'TrainLocationStatus', code: '05', name: 'Pass through' },
      '2026-11-17T14:05:00Z',
      undefined,
    ],
  );
  assert.deepEqual(r.train, {
    number: '45610',
    operator: '9999',
    ids: [
      {
        type: 'TR',
        company: '9999',
        core: '-------45610',
        variant: '00',
        timetableYear: '2026',
        startDate: '2026-11-17',
      },
    ],
  });
  assert.deepEqual(
    [r.sent.booked, r.sent.referenced, r.sent.status, r.sent.reporter],
    ['2026-11-17T14:58:00+01:00', '2026-11-17T14:55:00+01:00', 'creation', '7777'],
  );
  assert.match(notes(events(sample('train-running-4.0-destination'))[0]), /no start date/);
});

test('a train code that names no event, or one of a wagon, gives none', () => {
  for (const [code, known] of Object.entries(TRAIN_EVENTS)) {
    const r = events(PASS.replace('<TrainLocationStatus>05<', `<TrainLocationStatus>${code}<`))[0]!;
    assert.equal(r.event?.name, known.unclear ? undefined : known.name, code);
    assert.equal(r.event === null, r.why !== undefined, code);
  }
});

test('a message that takes back an earlier one is no event, and a change says that it does not name what it changes', () => {
  const gone = events(sample('train-running-4.0-deletion'))[0]!;
  assert.deepEqual([gone.sent.status, gone.event], ['deletion', null]);
  assert.match(notes(events(PASS.replace('<MessageStatus>1<', '<MessageStatus>2<'))[0]), /does not say which/);
  assert.equal(lists(LIST)[0]!.stands, true);
  assert.equal(lists(LIST.replace('<MessageStatus>1<', '<MessageStatus>3<'))[0]!.stands, false);
  assert.equal(only(sample('wrong-message-status')).why, 'MessageStatus 9 is none of 1, 2 and 3');
});

test('the wagons in a train: one list for each section, in order', () => {
  const [first, second] = lists(LIST);
  assert.deepEqual(
    [first, second].map((l) => [l!.sent.from.code, l!.sent.to.code]),
    [
      ['DE01255', 'AT02001'],
      ['AT02001', 'HU01388'],
    ],
  );
  assert.deepEqual(
    first!.wagons.map((w) => [w.number, w.position, w.valid, w.dangerousGoods]),
    [
      [WAGON, 1, true, false],
      ['338078459975', 2, true, true],
      ['338078459983', 3, true, false],
      ['318045570195', 4, true, false],
      ['318045570203', 5, true, false],
    ],
  );
  assert.equal(second!.wagons.length, 3);
  assert.deepEqual(
    [first!.sent.railway, first!.sent.trackOperator, first!.train.ids[0]!.startDate],
    ['9999', '7777', '2026-11-17'],
  );
});

test('a list that does not add up is kept as sent, and says what is wrong', () => {
  const r = lists(sample('train-composition-4.0-does-not-add-up'))[0]!;
  assert.deepEqual(
    r.wagons.map((w) => w.position),
    [1, 2, 2],
  );
  for (const what of [
    /more than once: wagon 338078459967/,
    /more than one wagon at position 2/,
    /by the sender 9, wagons listed 3, engines listed 1/,
  ]) {
    assert.match(notes(r), what);
  }
  const m = only(sample('wrong-position'));
  assert.deepEqual(
    [m.refused, m.reports.length],
    [[{ report: 1, why: 'WagonTrainPosition 0 is not a place from 1 to 999' }], 1],
  );
});

test('the older messages: the event of today, or none', () => {
  const got = Object.keys(OLDER_MESSAGES).map((name) => {
    const r = events(older(name))[0]!;
    assert.equal(r.sent.event, name);
    return [name, r.event?.name, r.event?.code, r.time, r.sent.place!.code];
  });
  assert.deepEqual(got, [
    ['WagonReleaseNoticeMessage', 'Wagon Ready To Pull', '10', null, 'DE01255'],
    ['WagonDepartureNoticeMessage', 'Wagon Pulled', '20', null, 'DE01255'],
    ['WagonYardArrivalMessage', 'Wagon Arrival', '04', '2026-11-17T17:20:00Z', 'AT02001'],
    ['WagonYardDepartureMessage', 'Wagon Departure', '03', null, 'AT02001'],
    ['WagonArrivalNoticeMessage', 'Wagon Reached Destination', '05', '2026-11-18T05:45:00Z', 'HU01388'],
    ['WagonDeliveryNoticeMessage', 'Wagon Delivered', '15', '2026-11-18T08:30:00Z', 'HU01388'],
    ['WagonInterchangeNoticeMessage', undefined, undefined, null, 'AT02001'],
    ['WagonInterchangeSubNoticeMessage', 'Wagon Handed Over', '14', '2026-11-17T17:40:00Z', 'AT02001'],
    ['WagonReceivedAtInterchangeMessage', 'Wagon Taken Over', '24', '2026-11-17T17:55:00Z', 'AT02001'],
    ['WagonRefusedAtInterchangeMessage', undefined, undefined, '2026-11-17T17:55:00Z', 'AT02001'],
    ['WagonExceptionMessage', 'Wagon Journey Irregularity', '06', '2026-11-17T18:40:00Z', 'AT02001'],
  ]);
  assert.match(notes(events(older('WagonYardDepartureMessage'))[0]), /scheduled one, so it is kept as sent/);
  assert.match(notes(events(older('WagonDepartureNoticeMessage'))[0]), /names a customer/);
});

test('the older messages: an event later than its message is a forecast', () => {
  for (const [name, { time }] of Object.entries(OLDER_MESSAGES)) {
    const later = older(name).replace(new RegExp(`<${time}>[^<]*`), `<${time}>2026-11-20T06:45:00+01:00`);
    assert.equal(events(later)[0]!.event, null, name);
  }
});

test('the older train messages are read, with the same answer in each shape', () => {
  for (const version of ['2.1', '2.2', '2.4', '3.1']) {
    const r = lists(older(`train-composition-${version}`))[0]!;
    assert.deepEqual([r.train.number, r.sent.from.code, r.sent.to.code], ['45610', 'DE01255', 'AT02001'], version);
    assert.deepEqual(
      r.wagons.map((w) => [w.number, w.dangerousGoods]),
      [
        [WAGON, false],
        ['338078459975', true],
        ['338078459983', false],
      ],
    );
    assert.doesNotMatch(notes(r), /does not add up/);
  }
  const r = events(older('train-running'))[0]!;
  assert.equal(r.event!.name, 'Pass through');
  assert.match(notes(r), /version 2.1 lists the code with no name/);
});

test('a version that is not read is not supported, and never read as another', () => {
  for (const name of ['wagon-status-3.4', 'wagon-status-3.5', 'train-running-3.5', 'train-composition-3.5']) {
    const m = only(sample(name));
    assert.deepEqual([m.result, m.version], ['read', name.slice(-3)]);
    assert.match(notes(m), /The version in force is 4.0/);
  }
  for (const xml of [ALL, PASS, LIST]) {
    for (const version of ['5.0', '4.1', '3.6', '2.0']) {
      const m = only(xml.replace('TAFTSI/4.0', `TAFTSI/${version}`));
      assert.deepEqual([m.result, m.version, m.reports], ['not supported', version, []]);
    }
  }
  assert.equal(only(ALL.replace('TAFTSI/4.0', 'TAFTSI/3.3')).result, 'not supported', 'it did not exist in 3.3');
});

test('the namespace decides the version, and the header only where the namespace names none', () => {
  assert.match(notes(only(ALL.replace('>4.0.0<', '>3.5.0<'))), /the header says version 3.5, the namespace 4.0/);
  const at = (name: string, space: string, version: string) =>
    only(
      older(name)
        .replace(/xmlns="[^"]*"/, space)
        .replace('Version>2.1<', `Version>${version}<`),
    );
  const earlier = at('WagonArrivalNoticeMessage', 'xmlns="http://taf-jsg.info/schemes"', '2.2.2');
  assert.deepEqual([earlier.result, earlier.version], ['read', '2.2']);
  assert.match(notes(earlier), /a namespace that names no version/);
  assert.equal(at('WagonArrivalNoticeMessage', '', 'x').result, 'not supported');
  assert.equal(at('WagonArrivalNoticeMessage', '', '3.5').result, 'not supported');
  assert.match(notes(at('WagonReceivedAtInterchangeMessage', '', '3.4.0')), /no longer has this message/);
});

test('other messages and broken files say what they are', () => {
  const other = '<ErrorMessage xmlns="http://www.era.europa.eu/schemes/TAFTSI/4.0"><MessageHeader/></ErrorMessage>';
  assert.deepEqual([only(other).result, only(other).name], ['not supported', 'ErrorMessage']);
  assert.match(only(ALL.replace(/xmlns="[^"]*"/, 'xmlns="http://example.org/mine"')).why!, /not the EU rail agency's/);
  assert.equal(only('<a><b/></a>').result, 'not supported');
  assert.match(
    only(ALL.replace('>5020<', '>4005<')).why!,
    /calls it type 4005, and a WagonStatusMessages is type 5020/,
  );
  assert.equal(
    only(ALL.replace(/<MessageIdentifier>.*?<\/MessageIdentifier>/, '')).why,
    'MessageIdentifier is missing',
  );
  assert.match(only(`<!DOCTYPE a [<!ENTITY b "c">]>${other}`).why!, /declares its own entities/);
  const deep = '<a>'.repeat(100) + '</a>'.repeat(100);
  for (const bad of ['', '{"a":1}', '<a>', '<a></b>', '<a/><b/>', '<x:a/>', ALL.slice(0, -5), deep]) {
    assert.deepEqual([only(bad).result, only(bad).why], ['refused', 'the XML is broken']);
  }
});

test('several messages in one envelope are all read', () => {
  const inside = [ALL, PASS, LIST].map((xml) => xml.replace(/^<\?xml.*?\?>/, '')).join('');
  assert.deepEqual(
    readMessages(`<Envelope>${inside}</Envelope>`).map((m) => [m.name, m.result]),
    [
      ['WagonStatusMessages', 'read'],
      ['TrainRunningInformationMessage', 'read'],
      ['TrainCompositionMessage', 'read'],
    ],
  );
});

test('a file is read in the encoding that it states, or not at all', () => {
  const as = (name: string) =>
    ALL.replace(/encoding="[^"]*"/, `encoding="${name}"`).replaceAll('Musterhafen', 'München');
  const good: [string, Uint8Array][] = [
    ['UTF-8', Buffer.from(as('UTF-8'))],
    ['a byte order mark goes before the first line', Buffer.from(`\uFEFF${as('ISO-8859-1')}`)],
    ['ISO-8859-1', Buffer.from(as('ISO-8859-1'), 'latin1')],
    ['UTF-16', Buffer.from(`\uFEFF${as('UTF-16')}`, 'utf16le')],
  ];
  for (const [what, file] of good)
    assert.ok(
      events(decode(file)).some((r) => r.sent.place?.name === 'München'),
      what,
    );
  assert.throws(() => decode(Buffer.from(as('UTF-8'), 'latin1')), Unreadable);
  assert.throws(() => decode(Buffer.from(as('MADE-UP'))), /MADE-UP is not read/);
});

test('every message that is said to be read has a sample, and every sample is read as its name says', () => {
  const seen = new Set<string>();
  for (const file of readdirSync(SAMPLES).filter((f) => f.endsWith('.xml'))) {
    const m = only(sample(file.slice(0, -4)));
    seen.add(m.name);
    if (!file.startsWith('wrong-')) assert.deepEqual([m.result, m.refused], ['read', []], file);
  }
  assert.deepEqual([...seen].sort(), Object.keys(MESSAGES).sort());
});

/** The same text with one part changed, which has to be there. */
function change(xml: string, from: string | RegExp, to: string): string {
  const out = xml.replace(from, to);
  assert.notEqual(out, xml);
  return out;
}

test('dangerous goods are seen by their weight or volume too, and an amount of 0 is none', () => {
  const list = older('train-composition-2.1');
  const carries = (inside: string) => {
    const xml = change(list, /<DangerousGoodsIndication>[^]*?<\/DangerousGoodsIndication>/, inside);
    const [first] = lists(xml);
    return [first!.wagons.map((w) => w.dangerousGoods), /dangerous goods/.test(notes(first))];
  };
  const weight = (kilos: string) => `<WeightOfDangerousGoods>${kilos}</WeightOfDangerousGoods>`;
  const none = [[false, false, false], false];
  assert.deepEqual(carries(weight('40000')), [[false, true, false], true]);
  assert.deepEqual(carries(weight('0.5')), [[false, true, false], true]);
  assert.deepEqual(carries(weight('0')), none);
  assert.deepEqual(carries(''), none);
});

test('a train marked for dangerous goods, or as one without, is held against its wagons', () => {
  const marked = (value: string) =>
    LIST.replace(/<DangerousGoodsIndicator>\w+</g, `<DangerousGoodsIndicator>${value}<`);
  assert.match(marked('0'), /DangerousGoodsIndicator>0</);
  const both = (xml: string) => lists(xml).map((r) => [r.wagons.some((w) => w.dangerousGoods), notes(r)] as const);
  for (const [some, said] of both(marked('0'))) assert.equal(/without dangerous goods/.test(said), some);
  for (const [some, said] of both(marked('true'))) assert.equal(/no wagon is listed with any/.test(said), !some);
});

test('with one time zone missing, an event that is later as written does not count', () => {
  const sent = (time: string, options?: Options) =>
    events(change(PASS, '2026-11-17T15:06:00+01:00', time), options)[0]!;
  // The train passed at 14:05 UTC. A clock without a zone is up to 14 hours off UTC.
  assert.match(sent('2026-11-15T15:06:00').why!, /can only be a forecast/);
  assert.match(sent('2026-11-17T00:04:59').why!, /can only be a forecast/);
  assert.match(sent('2026-11-17T00:05:00').why!, /may be a forecast/);
  assert.match(sent('2026-11-17T15:04:59').why!, /may be a forecast/);
  // Not later as written, so it counts, with a note until even the farthest zone would do.
  for (const [time, noted] of [
    ['2026-11-17T15:05:00', true],
    ['2026-11-18T04:04:59', true],
    ['2026-11-18T04:05:00', false],
  ] as const) {
    const r = sent(time);
    assert.deepEqual([r.event!.code, /only one of the two times/.test(notes(r))], ['05', noted], time);
  }
  assert.equal(sent('2026-11-17T15:06:00', { zone: 'Europe/Vienna' }).event!.code, '05');
  assert.match(sent('2026-11-17T15:04:00', { zone: 'Europe/Vienna' }).why!, /can only be a forecast/);
  const far = change(ALL, '<EventDateTime>2026-11-17T18:20:00+01:00<', '<EventDateTime>2026-12-17T18:20:00<');
  assert.match(events(far)[4]!.why!, /can only be a forecast/);
});

test('in the hour that comes twice, the order of two times is not guessed', () => {
  const at = (event: string, sent: string, zone?: string) =>
    events(
      change(
        change(PASS, '2026-11-17T15:06:00+01:00', sent),
        '<LocationDateTime>2026-11-17T15:05:00+01:00',
        `<LocationDateTime>${event}`,
      ),
      zone === undefined ? {} : { zone },
    )[0]!;
  const vienna = 'Europe/Vienna';
  assert.match(at('2026-10-25T02:55:00', '2026-10-25T02:05:00', vienna).why!, /may be a forecast/);
  assert.equal(at('2026-10-25T02:05:00', '2026-10-25T02:55:00', vienna).event!.code, '05');
  assert.match(at('2026-10-25T04:00:00', '2026-10-25T02:55:00', vienna).why!, /can only be a forecast/);
  assert.match(at('2026-10-25T02:55:00', '2026-10-25T02:05:00').why!, /can only be a forecast/);
});

test('times are compared to the last digit, and a day may end at 24:00:00', () => {
  const at = (time: string) => only(change(PASS, '2026-11-17T15:05:00+01:00', time));
  const report = (time: string) => at(time).reports[0] as EventReport;
  assert.equal(report('2026-11-17T15:06:00.0000+01:00').event!.code, '05');
  assert.equal(report('2026-11-17T15:06:00.000001+01:00').event, null);
  assert.equal(report('2026-11-16T24:00:00+01:00').time, '2026-11-16T23:00:00Z');
  assert.equal(report('2026-10-31T24:00:00.0Z').time, '2026-11-01T00:00:00Z');
  for (const wrong of ['2026-11-16T24:00:01+01:00', '2026-11-16T24:01:00+01:00', '2026-11-16T25:00:00+01:00']) {
    assert.match(at(wrong).why!, /is not a time/);
  }
});

test('numbers are read in every spelling that the schema allows', () => {
  const position = (value: string) => only(change(LIST, '<WagonTrainPosition>1<', `<WagonTrainPosition>${value}<`));
  for (const value of ['0001', '+1', '01']) {
    const m = position(value);
    assert.deepEqual([m.refused, (m.reports[0] as CompositionReport).wagons[0]!.position], [[], 1], value);
  }
  for (const value of ['0', '000', '1000', '-1', '1.5']) assert.equal(position(value).refused.length, 1, value);
  const longitude = (value: string) => only(change(ALL, '<Longitude>17.6504<', `<Longitude>${value}<`));
  for (const value of ['-.5', '17.', '+17.65']) assert.deepEqual(longitude(value).refused, [], value);
  for (const value of ['.', '-', '180.1', '1e2']) assert.equal(longitude(value).refused.length, 1, value);
  assert.equal(events(change(PASS, 'Status>05<', 'Status>0&#00000053;<'))[0]!.event!.code, '05');
  assert.equal(events(change(PASS, 'Status>05<', 'Status>0&#x0000035;<'))[0]!.event!.code, '05');
});

test('two train numbers that differ are neither believed', () => {
  const m = only(change(older('train-composition-2.1'), /^( *<OperationalTrainNumber>)45610</m, '$199999<'));
  assert.equal(m.result, 'refused');
  assert.match(m.why!, /two train numbers, 45610 and 99999|two train numbers, 99999 and 45610/);
});

test('an envelope in the namespace of the messages hides none of them', () => {
  const body = PASS.replace(/^<\?xml.*?\?>/, '');
  const wrap = (inside: string) =>
    readMessages(`<Envelope xmlns="http://www.era.europa.eu/schemes/TAFTSI/4.0">${inside}</Envelope>`);
  assert.deepEqual(
    wrap(body + body).map((m) => m.result),
    ['read', 'read'],
  );
  const other = '<PathRequestMessage><MessageHeader/></PathRequestMessage>';
  assert.deepEqual(
    wrap(other + body).map((m) => [m.name, m.result]),
    [
      ['PathRequestMessage', 'not supported'],
      ['TrainRunningInformationMessage', 'read'],
    ],
  );
  const bare = readMessages('<TrainRunningForecastMessage><MessageHeader/></TrainRunningForecastMessage>');
  assert.deepEqual(
    bare.map((m) => [m.name, m.why]),
    [['TrainRunningForecastMessage', 'this message is not read yet']],
  );
  assert.deepEqual(
    wrap('').map((m) => m.result),
    ['not supported'],
  );
});

test("a field in somebody else's namespace is not the message's own, and is kept as sent", () => {
  const foreign = change(PASS, '<TrainLocationStatus>', '<TrainLocationStatus xmlns="urn:example">');
  assert.match(only(foreign).why!, /TrainLocationStatus is missing/);
  const extra = change(
    PASS,
    '<TrainLocationStatus>',
    '<x:TrainLocationStatus xmlns:x="urn:example">03</x:TrainLocationStatus><TrainLocationStatus>',
  );
  const r = events(extra)[0]!;
  assert.equal(r.event!.code, '05');
  assert.match(JSON.stringify(r.sent.all), /"03"/);
});

test('a header with a type of the driver advice family is refused', () => {
  assert.equal(only(change(PASS, '<MessageType>4005<', '<MessageType>SF01<')).result, 'refused');
});
