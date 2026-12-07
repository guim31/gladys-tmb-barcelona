// -----------------------------------------------------------------------------
// The TMB client and the parsing of its real-time answers, against the fake
// server of test/helpers/world.js (shapes captured on the real API).
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aged, applyFilters, fold, parseBusArrivals, parseMetroArrivals } from '../src/arrivals.js';
import { Tmb, parseStopCode } from '../src/tmb.js';
import { FIXTURE_TIME, TEST_ID, TEST_KEY, createFetch, fixtureJson } from './helpers/world.js';

const client = (network = createFetch(), credentials = { appId: TEST_ID, appKey: TEST_KEY }) =>
  new Tmb({ fetch: network.fetch, credentials: () => credentials });

test('a bus stop: every bus of every route, soonest first, minutes from the clock', () => {
  const arrivals = parseBusArrivals(fixtureJson('bus-1103.json'), '1103', FIXTURE_TIME);
  assert.deepEqual(
    arrivals.map((a) => [a.line, a.destination, a.minutes]),
    [
      ['V15', 'Barceloneta', 2],
      ['V17', 'Pl Catalunya', 4],
      ['55', 'Parc Tecnològic', 7],
      ['V15', 'Barceloneta', 10],
      ['55', 'Parc Tecnològic', 23],
    ],
  );
  // The vehicle makes the key: stable from one read to the next.
  assert.equal(arrivals[0].key, 'bus|2151|bus4101');
  // Another stop of the answer is not this one.
  assert.deepEqual(parseBusArrivals(fixtureJson('bus-1103.json'), '2775', FIXTURE_TIME), []);
  // Gone a minute ago: dropped.
  assert.equal(
    parseBusArrivals(fixtureJson('bus-1103.json'), '1103', FIXTURE_TIME + 4 * 60000).length,
    4,
  );
});

test('metro stations: the trains of the asked codes only, both tracks', () => {
  const body = fixtureJson('metro-catalunya.json');
  const l1 = parseMetroArrivals(body, ['126'], FIXTURE_TIME);
  assert.deepEqual(
    l1.map((a) => [a.line, a.destination, a.minutes]),
    [
      ['L1', 'Fondo', 1],
      ['L1', 'Hospital de Bellvitge', 3],
      ['L1', 'Fondo', 6],
      ['L1', 'Hospital de Bellvitge', 8],
    ],
  );
  assert.equal(parseMetroArrivals(body, ['126', '326'], FIXTURE_TIME).length, 8);
  assert.deepEqual(parseMetroArrivals({}, ['126'], FIXTURE_TIME), []);
});

test('filters: lines (case ignored) and part of the destination (accents ignored)', () => {
  const arrivals = parseBusArrivals(fixtureJson('bus-1103.json'), '1103', FIXTURE_TIME);
  assert.equal(applyFilters(arrivals, { lines: ['v15'] }).length, 2);
  assert.equal(applyFilters(arrivals, { direction: 'tecnologic' }).length, 2);
  assert.equal(applyFilters(arrivals, { lines: ['V15'], direction: 'tecno' }).length, 0);
  assert.equal(fold('Plaça  de Sants'), 'placa de sants');
  assert.equal(fold('Paral·lel'), 'parallel');
  // Countdowns go on between two reads; just gone shows 0 for a minute.
  assert.deepEqual(
    aged(arrivals, FIXTURE_TIME + 3 * 60000).map((a) => a.minutes),
    [0, 1, 4, 7, 20],
  );
});

test('the client sends the credentials, never shows them in an error', async () => {
  const network = createFetch();
  const body = await client(network).busArrivals('1103');
  assert.equal(body.parades[0].nom_parada, "Pl Catalunya - Portal de l'Àngel");
  const url = new URL(network.calls[0].url);
  assert.equal(url.pathname, '/v1/itransit/bus/parades/1103');
  assert.equal(url.searchParams.get('app_id'), TEST_ID);

  const refused = await client(network, { appId: TEST_ID, appKey: 'wrong' })
    .busArrivals('1103')
    .catch((err) => err);
  assert.equal(refused.kind, 'key');
  assert.equal(refused.status, 401);
  assert.doesNotMatch(refused.message, /wrong|app_key|test0000/);

  const missing = await client(network, { appId: '', appKey: '' })
    .busArrivals('1103')
    .catch((err) => err);
  assert.equal(missing.kind, 'key');
});

test('the client: 429, server errors, network errors, invalid JSON', async () => {
  const network = createFetch();
  network.fail = 429;
  assert.equal(
    (
      await client(network)
        .busArrivals('1103')
        .catch((e) => e)
    ).kind,
    'quota',
  );
  network.fail = 503;
  const down = await client(network)
    .busArrivals('1103')
    .catch((e) => e);
  assert.equal(down.kind, undefined);
  assert.equal(down.message, 'api.tmb.cat: HTTP 503');
  network.fail = new Error('ECONNREFUSED');
  assert.equal(
    (
      await client(network)
        .busArrivals('1103')
        .catch((e) => e)
    ).message,
    'api.tmb.cat: unreachable',
  );
  const html = new Tmb({
    fetch: async () => new Response('<html>', { status: 200 }),
    credentials: () => ({ appId: 'a', appKey: 'b' }),
  });
  assert.equal(
    (await html.busArrivals('1103').catch((e) => e)).message,
    'api.tmb.cat: invalid JSON',
  );
});

test('the metro request asks every station at once; the static network is grouped', async () => {
  const network = createFetch();
  const body = await client(network).metroArrivals(['126', '326', '126']);
  assert.equal(new URL(network.calls[0].url).searchParams.get('estacions'), '126,326');
  assert.equal(body.linies.length, 2);
  const stations = await client(network).metroStations();
  const catalunya = stations.find((s) => s.group === '6660126');
  assert.deepEqual(catalunya, {
    group: '6660126',
    name: 'Catalunya',
    lines: [
      { code: '126', name: 'L1' },
      { code: '326', name: 'L3' },
    ],
    codes: ['126', '326'],
  });
  const stops = await client(network).busStops();
  assert.deepEqual(stops[0], {
    code: '1103',
    name: "Pl Catalunya - Portal de l'Àngel",
    town: 'Barcelona',
  });
});

test('stop codes', () => {
  assert.equal(parseStopCode(' 1103 '), '1103');
  assert.equal(parseStopCode('0001'), '0001');
  assert.equal(parseStopCode('11a'), null);
  assert.equal(parseStopCode('../x'), null);
});
