// -----------------------------------------------------------------------------
// The integration end to end, against the SDK's fake Gladys and the fake TMB
// server: configuration actions, devices and states, the reading rhythm, the
// trigger, the widget, the scene action and the failure cases (wrong
// credentials, 429, TMB down, the night).
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import { NO_ARRIVAL_MINUTES } from '../src/devices.js';
import { EMPTY_PAUSE_MINUTES, MAX_WATCHES, QUOTA_PAUSE_MINUTES, TICK_MS } from '../src/service.js';
import { stageArrivals } from './helpers/scenario.js';
import {
  CATALUNYA_BUS,
  CATALUNYA_GROUP,
  GRACIA_BUS,
  TEST_ID,
  TEST_KEY,
  action,
  captureLogs,
  create,
  createWorld,
  discovered,
  failedAction,
  fixtureJson,
  lastState,
} from './helpers/world.js';

const world = async (t, options) => {
  const created = await createWorld(options);
  t.after(() => created.app.stop());
  return created;
};

const paths = (network) => network.calls.map((call) => new URL(call.url).pathname.slice(3));

test('a bus stop by its code: named by the real-time answer, no 2.7 MB list', async (t) => {
  const w = await world(t);
  const message = await action(w, 'add_stop', { mode: 'bus', stop: CATALUNYA_BUS });
  assert.match(message.fr, /^Pl Catalunya - Portal de l'Àngel \(Bus\) ajouté\./);
  assert.deepEqual(paths(w.network), ['/itransit/bus/parades/1103']);
  const device = discovered(w, 'Portal');
  assert.equal(device.name, "TMB · Pl Catalunya - Portal de l'Àngel (Bus)");
  assert.equal(device.should_poll, false);
  assert.equal(device.poll_frequency, undefined);
  // Not created yet: nothing read.
  await w.service.refresh();
  assert.equal(w.network.realtimeRequests().length, 1);
});

test('created, the device gets its states at once, then counts down without requests', async (t) => {
  const w = await world(t);
  await action(w, 'add_stop', { mode: 'bus', stop: CATALUNYA_BUS });
  const device = await create(w, 'Portal');
  assert.equal(lastState(w, device, 'next'), 2);
  assert.equal(lastState(w, device, 'following'), 4);
  assert.equal(lastState(w, device, 'line'), 'V15 → Barceloneta');
  assert.equal(w.fake.widgetRefreshes.at(-1), 'arrivals');
  const requests = w.network.realtimeRequests().length;
  w.clock.advance(60000);
  await w.service.tick();
  assert.equal(lastState(w, device, 'next'), 1);
  assert.equal(w.network.realtimeRequests().length, requests, 'no request before the interval');
  w.clock.advance(60000);
  await w.service.tick();
  assert.equal(w.network.realtimeRequests().length, requests + 1, 'a read after 2 min');
});

test('the device names follow the language; feature names exist in it', async (t) => {
  const w = await world(t, { config: { language: 'es' } });
  await action(w, 'add_stop', { mode: 'metro', stop: 'Catalunya', lines: 'l1' });
  const device = discovered(w, 'Catalunya');
  assert.equal(device.name, 'TMB · Catalunya (Metro · L1)');
  assert.deepEqual(
    device.features.map((f) => f.name),
    ['Próxima llegada', 'Llegada siguiente', 'Línea y destino'],
  );
});

test('a bus stop code at night (nothing announced): named by the list of stops', async (t) => {
  const w = await world(t);
  w.network.bus[CATALUNYA_BUS] = fixtureJson('bus-unknown.json');
  const message = await action(w, 'add_stop', { mode: 'bus', stop: '1103', lines: 'V15' });
  assert.match(message.en, /^Pl Catalunya - Portal de l'Àngel \(Bus · V15\) added\./);
  assert.ok(paths(w.network).includes('/transit/parades'));
});

test('add_stop failures are red, in four languages', async (t) => {
  const w = await world(t);
  assert.match((await failedAction(w, 'add_stop', { stop: '1103' })).fr, /bus ou station/);
  assert.match((await failedAction(w, 'add_stop', { mode: 'bus', stop: ' ' })).en, /Type a stop/);
  assert.match(
    (await failedAction(w, 'add_stop', { mode: 'bus', stop: '9999' })).es,
    /no conoce ninguna parada/,
  );
  const ambiguous = await failedAction(w, 'add_stop', { mode: 'bus', stop: 'Pl Catalunya' });
  assert.match(ambiguous.en, /\[1103\]/);
  assert.match(ambiguous.en, /\[1104\]/);
  const line = await failedAction(w, 'add_stop', { mode: 'metro', stop: 'Catalunya', lines: 'L5' });
  assert.equal(line.en, 'Line(s) not serving this station: L5. Lines: L1, L3.');
  await action(w, 'add_stop', { mode: 'bus', stop: '1103' });
  assert.match(
    (await failedAction(w, 'add_stop', { mode: 'bus', stop: '1103' })).de,
    /schon verfolgt/,
  );
});

test('an exact name wins over the names that contain it', async (t) => {
  const w = await world(t);
  const message = await action(w, 'add_stop', {
    mode: 'bus',
    stop: 'pl catalunya - rda universitat',
  });
  assert.match(message.en, /Rda Universitat \(Bus\) added/);
});

test('a filter that matches nothing right now is accepted with a note', async (t) => {
  const w = await world(t);
  const lines = await action(w, 'add_stop', { mode: 'bus', stop: GRACIA_BUS, lines: 'h12, 22' });
  assert.match(lines.en, /Note: no 22 announced right now \(lines announced: 7, H12\)/);
  const direction = await action(w, 'add_stop', {
    mode: 'bus',
    stop: GRACIA_BUS,
    lines: 'H12',
    direction: 'Badalona',
  });
  assert.match(direction.fr, /rien vers « Badalona ».*Besòs Verneda, Gornal/);
});

test('no more than the maximum of watched stops', async (t) => {
  const watches = Array.from({ length: MAX_WATCHES }, (_, i) => ({
    mode: 'bus',
    id: String(2000 + i),
    name: `Stop ${i}`,
  }));
  const w = await world(t, { saved: { watches } });
  assert.match(
    (await failedAction(w, 'add_stop', { mode: 'bus', stop: '1103' })).en,
    /already watch 10 stops/,
  );
});

test('a metro station: one code per line kept, every metro watch in one request', async (t) => {
  const w = await world(t);
  await action(w, 'add_stop', { mode: 'metro', stop: CATALUNYA_GROUP, lines: 'L1' });
  await action(w, 'add_stop', { mode: 'metro', stop: '326', direction: 'trinitat' });
  await action(w, 'add_stop', { mode: 'bus', stop: GRACIA_BUS });
  const l1 = await create(w, 'Catalunya (Métro · L1)');
  const l3 = await create(w, 'Catalunya (Métro · → trinitat)');
  await create(w, 'Diagonal');
  assert.equal(lastState(w, l1, 'line'), 'L1 → Fondo');
  assert.equal(lastState(w, l1, 'next'), 1);
  assert.equal(lastState(w, l3, 'line'), 'L3 → Trinitat Nova');
  assert.equal(lastState(w, l3, 'following'), 5);
  const before = w.network.realtimeRequests().length;
  w.clock.advance(120000);
  await w.service.tick();
  const read = w.network.realtimeRequests().slice(before);
  assert.equal(read.length, 2, 'one bus stop, one metro request');
  const metro = new URL(read.find((call) => call.url.includes('metro')).url);
  assert.equal(metro.searchParams.get('estacions'), '126,326');
});

test('"arrival soon" fires once per arrival and threshold, never at the first read', async (t) => {
  const w = await world(t);
  const { events } = await stageArrivals(w);
  const fired = events.map((e) => `${e.data.line}@${e.data.threshold}:${e.data.minutes}`);
  // In 5 minutes: V15 (2 min at the first read) reaches 1; V17 (4 min) 3, 2,
  // 1; 55 (7 min) 6 to 2; the second V15 (10 min) 8 to 5; the second 55
  // (23 min) 20.
  assert.deepEqual(fired.sort(), [
    '55@20:20',
    '55@2:2',
    '55@3:3',
    '55@4:4',
    '55@5:5',
    '55@6:6',
    'V15@1:1',
    'V15@5:5',
    'V15@6:6',
    'V15@7:7',
    'V15@8:8',
    'V17@1:1',
    'V17@2:2',
    'V17@3:3',
  ]);
  const event = events.find((e) => e.data.line === 'V17' && e.data.threshold === '2');
  assert.deepEqual(event.data, {
    stop: discovered(w, 'Portal').external_id,
    stop_name: "Pl Catalunya - Portal de l'Àngel",
    line: 'V17',
    destination: 'Pl Catalunya',
    expected_time: '09:04',
    minutes: 2,
    threshold: '2',
  });
  assert.ok(events.every((e) => e.key === 'arrival_soon'));
});

test('wrong credentials: said in red, reads stop until the configuration changes', async (t) => {
  const w = await world(t, { config: { app_key: 'wrong' } });
  const error = await failedAction(w, 'search_stops', { query: 'Catalunya' });
  assert.match(error.fr, /TMB refuse l'app_id et l'app_key/);
  w.service.watches.push({
    mode: 'bus',
    id: '1103',
    name: 'Pl Catalunya',
    codes: [],
    lines: [],
    direction: '',
  });
  await w.fake.deviceCreated((await w.service.publishDiscovered(), discovered(w, 'Pl Catalunya')));
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.en, /refuses the app_id/);
  const count = w.network.calls.length;
  w.clock.advance(10 * 60000);
  await w.service.tick();
  assert.equal(w.network.calls.length, count, 'no request with refused credentials');
  await w.fake.configUpdated({ app_id: TEST_ID, app_key: TEST_KEY });
  await w.service.inflight;
  assert.equal(w.fake.connectionStatus.connected, true);
  // Ten minutes later: the second V15 is arriving.
  assert.equal(lastState(w, discovered(w, 'Pl Catalunya'), 'next'), 0);
  assert.equal(lastState(w, discovered(w, 'Pl Catalunya'), 'line'), 'V15 → Barceloneta');
});

test('no credentials: the configuration says what to enter, actions too', async (t) => {
  const w = await world(t, { config: { app_id: '', app_key: '' } });
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.deepEqual(Object.keys(w.fake.connectionStatus.message), ['en', 'fr', 'de', 'es']);
  const error = await failedAction(w, 'add_stop', { mode: 'bus', stop: '1103' });
  assert.match(error.de, /Gib deine TMB-app_id/);
  assert.equal(w.network.calls.length, 0);
});

test('a 429 pauses every request 15 minutes', async (t) => {
  const w = await world(t);
  await action(w, 'add_stop', { mode: 'bus', stop: '1103' });
  const device = await create(w, 'Portal');
  w.network.fail = 429;
  w.clock.advance(120000);
  await w.service.tick();
  assert.match(w.fake.connectionStatus.message.en, /too many requests/);
  const count = w.network.calls.length;
  for (let i = 0; i < 10; i += 1) {
    w.clock.advance(60000);
    await w.service.tick();
  }
  assert.equal(w.network.calls.length, count, 'no request during the pause');
  // The countdown went on from the last read (12 min later: the 55 at 23).
  assert.equal(lastState(w, device, 'line'), '55 → Parc Tecnològic');
  w.network.fail = null;
  w.clock.advance((QUOTA_PAUSE_MINUTES - 10) * 60000);
  await w.service.tick();
  assert.equal(w.network.calls.length, count + 1);
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('TMB down: one warning, one line when back, the countdowns go on', async (t) => {
  const logs = captureLogs(t, 'info');
  const w = await world(t);
  await action(w, 'add_stop', { mode: 'bus', stop: '1103' });
  const device = await create(w, 'Portal');
  w.network.fail = new Error('ECONNRESET');
  for (let i = 0; i < 3; i += 1) {
    w.clock.advance(120000);
    await w.service.tick();
  }
  const warnings = logs.filter((l) => l.level === 'warn');
  assert.equal(warnings.length, 1);
  assert.match(warnings[0].text, /Cannot read TMB: api\.tmb\.cat: unreachable/);
  assert.doesNotMatch(warnings[0].text, new RegExp(TEST_KEY));
  assert.equal(w.fake.connectionStatus.connected, false);
  // Six minutes on, from the last read: the 55 in a minute.
  assert.equal(lastState(w, device, 'next'), 1);
  w.network.fail = null;
  w.clock.advance(120000);
  await w.service.tick();
  assert.ok(logs.some((l) => l.level === 'info' && /TMB reachable again/.test(l.text)));
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('a normal cycle writes nothing at info level', async (t) => {
  const w = await world(t);
  await action(w, 'add_stop', { mode: 'bus', stop: '1103' });
  await create(w, 'Portal');
  const logs = captureLogs(t, 'info');
  for (let i = 0; i < 6; i += 1) {
    w.clock.advance(60000);
    await w.service.tick();
  }
  assert.ok(w.network.realtimeRequests().length >= 3);
  assert.deepEqual(logs, []);
});

test('the night: nothing announced, one read every 15 minutes', async (t) => {
  const w = await world(t);
  await action(w, 'add_stop', { mode: 'bus', stop: '1103' });
  const device = await create(w, 'Portal');
  w.network.bus[CATALUNYA_BUS] = fixtureJson('bus-1103-night.json');
  w.clock.advance(120000);
  await w.service.tick();
  assert.equal(lastState(w, device, 'next'), NO_ARRIVAL_MINUTES);
  assert.equal(lastState(w, device, 'line'), 'Aucun passage annoncé');
  const count = w.network.realtimeRequests().length;
  for (let i = 0; i < EMPTY_PAUSE_MINUTES - 1; i += 1) {
    w.clock.advance(60000);
    await w.service.tick();
  }
  assert.equal(w.network.realtimeRequests().length, count);
  assert.match((await action(w, 'status')).en, /Nothing announced soon: next read at/);
  w.clock.advance(60000);
  await w.service.tick();
  assert.equal(w.network.realtimeRequests().length, count + 1);
});

test('the integration reads on its own timer, without any poll from Gladys', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const w = await world(t, { timers: true });
  await action(w, 'add_stop', { mode: 'bus', stop: '1103' });
  await create(w, 'Portal');
  const count = w.network.realtimeRequests().length;
  w.clock.advance(150000);
  t.mock.timers.tick(TICK_MS);
  await new Promise((resolve) => setImmediate(resolve));
  await w.service.inflight;
  assert.equal(w.network.realtimeRequests().length, count + 1);
});

test('/data lost: the stops come back from the Gladys devices', async (t) => {
  const first = await world(t);
  await action(first, 'add_stop', { mode: 'metro', stop: 'Catalunya', lines: 'L3' });
  const device = await create(first, 'Catalunya');
  const w = await world(t, { devices: [device] });
  assert.equal(w.service.watches.length, 1);
  assert.deepEqual(w.service.watches[0].codes, ['326']);
  assert.equal(lastState(w, device, 'line'), 'L3 → Trinitat Nova');
});

test('remove and status', async (t) => {
  const w = await world(t);
  assert.match((await action(w, 'status')).en, /No stop watched yet/);
  await action(w, 'add_stop', { mode: 'bus', stop: '1103' });
  const device = await create(w, 'Portal');
  const status = await action(w, 'status');
  assert.match(status.en, /Watched stops: 1\n• .*\[1103\] — device created/);
  assert.match(status.en, /Requests to TMB today: 2\./);
  assert.match((await failedAction(w, 'remove_stop', { name: 'nowhere' })).en, /No watched stop/);
  const removed = await action(w, 'remove_stop', { name: '1103' });
  assert.match(removed.fr, /n'est plus suivi/);
  assert.equal(w.fake.discoveredDevices.length, 0);
  // Not restored from its device at the next start.
  await w.store.flush();
  const again = await world(t, { devices: [device], saved: await w.store.load() });
  assert.equal(again.service.watches.length, 0);
});

test('search: bus stops and metro stations, or one of them', async (t) => {
  const w = await world(t);
  const both = await action(w, 'search_stops', { query: 'catalunya' });
  assert.match(both.en, /^3 found:/);
  assert.match(both.en, /• Metro · Catalunya · L1, L3 \[6660126\]/);
  const metro = await action(w, 'search_stops', { query: 'gracia', mode: 'metro' });
  assert.match(metro.en, /Passeig de Gràcia · L3 \[6660327\]/);
  assert.doesNotMatch(metro.en, /Bus/);
  assert.match(
    (await failedAction(w, 'search_stops', { query: 'Sagrada' })).fr,
    /Aucun arrêt de bus ni station/,
  );
  // The static network is read once a day.
  await action(w, 'search_stops', { query: 'diagonal' });
  assert.equal(paths(w.network).filter((p) => p === '/transit/parades').length, 1);
});

test('the widget: a valid board, the name given in Gladys, the legend hidden', async (t) => {
  const w = await world(t);
  await action(w, 'add_stop', { mode: 'bus', stop: '1103' });
  const device = await create(w, 'Portal');
  w.gladys.devices.find((d) => d.external_id === device.external_id).name = 'Bus home';
  const ack = await w.fake.widgetGet('arrivals', {
    settings: { stop: device.external_id, show_legend: false },
    language: 'de',
  });
  const content = ack.data.content;
  assert.doesNotThrow(() => validateWidgetContent(content));
  assert.equal(content.components[0].text, 'Bus home');
  assert.equal(content.components.length, 2);
  assert.deepEqual(content.components[1].items[0], {
    label: 'V15 → Barceloneta',
    value: '2 min · 09:02',
    color: 'info',
  });
  const empty = await w.fake.widgetGet('arrivals', { settings: {}, language: 'fr' });
  assert.match(empty.data.content.components[0].text, /Choisissez un arrêt/);
});

test('the scene action: a sentence, a line filter, red for an unknown stop', async (t) => {
  const w = await world(t, { config: { language: 'en' } });
  await action(w, 'add_stop', { mode: 'bus', stop: GRACIA_BUS });
  const device = await create(w, 'Diagonal');
  const ack = await w.fake.sceneAction('get_next_arrivals', {
    stop: device.external_id,
    line: 'h12',
  });
  assert.equal(ack.success, true);
  assert.equal(
    ack.data.outputs.sentence,
    'H12 to Besòs Verneda at Pg de Gràcia - Diagonal: in 1 and 8 min. H12 to Gornal at Pg de Gràcia - Diagonal: in 5 min',
  );
  assert.equal(ack.data.outputs.following_minutes, 8);
  const none = await w.fake.sceneAction('get_next_arrivals', {
    stop: device.external_id,
    line: 'V15',
  });
  assert.equal(none.data.outputs.minutes, NO_ARRIVAL_MINUTES);
  assert.equal(none.data.outputs.sentence, 'Pg de Gràcia - Diagonal: no arrival announced.');
  const gone = await w.fake.sceneAction('get_next_arrivals', { stop: 'tmb:stop:nowhere' });
  assert.equal(gone.success, false);
  assert.equal(gone.error.fr, "Cet arrêt n'est plus suivi.");
});

test('a vehicle back on its next passage fires the trigger again', async (t) => {
  const w = await world(t);
  await action(w, 'add_stop', { mode: 'metro', stop: 'Catalunya', lines: 'L1' });
  await create(w, 'Catalunya');
  // An hour later, train 121 is announced again towards Fondo, 5 min away.
  w.clock.advance(60 * 60000);
  const body = w.network.metro;
  const train = body.linies[0].estacions[0].linies_trajectes[0].propers_trens[0];
  train.temps_arribada = w.clock.now() + 5 * 60000 + 30000;
  await w.service.refresh();
  const before = w.fake.sceneEvents.length;
  for (let i = 0; i < 4; i += 1) {
    w.clock.advance(60000);
    await w.service.tick();
  }
  const fired = w.fake.sceneEvents
    .slice(before)
    .filter((e) => e.data.destination === 'Fondo')
    .map((e) => e.data.threshold);
  assert.deepEqual(fired, ['4', '3', '2', '1']);
});

test('a 429 then another error: the 429 pause no longer holds', async (t) => {
  const w = await world(t);
  await action(w, 'add_stop', { mode: 'bus', stop: '1103' });
  await create(w, 'Portal');
  w.network.fail = 429;
  w.clock.advance(120000);
  await w.service.tick();
  w.network.fail = 500;
  w.clock.advance(QUOTA_PAUSE_MINUTES * 60000);
  await w.service.tick();
  assert.equal(w.service.quotaPaused(), false);
  assert.match(w.fake.connectionStatus.message.en, /cannot be reached \(api\.tmb\.cat: HTTP 500\)/);
  // Gladys restarts: the status stays red while TMB fails.
  await w.service.resync(w.service.config);
  assert.equal(w.fake.connectionStatus.connected, false);
});

test('refused credentials are tried again after an hour', async (t) => {
  const w = await world(t);
  await action(w, 'add_stop', { mode: 'bus', stop: '1103' });
  await create(w, 'Portal');
  w.network.fail = 401;
  w.clock.advance(120000);
  await w.service.tick();
  const count = w.network.calls.length;
  w.network.fail = null;
  w.clock.advance(59 * 60000);
  await w.service.tick();
  assert.equal(w.network.calls.length, count);
  w.clock.advance(60000);
  await w.service.tick();
  assert.equal(w.network.calls.length, count + 1);
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('a stop removed then added again while its device stayed: read at once', async (t) => {
  const w = await world(t);
  await action(w, 'add_stop', { mode: 'bus', stop: '1103' });
  const device = await create(w, 'Portal');
  await action(w, 'remove_stop', { name: '1103' });
  w.clock.advance(30000);
  await action(w, 'add_stop', { mode: 'bus', stop: '1103' });
  assert.equal(lastState(w, device, 'line'), 'V15 → Barceloneta');
  const found = await w.fake.widgetGet('arrivals', { settings: { stop: device.external_id } });
  assert.equal(found.data.content.components.at(-1).type, 'status');
});

test('a bus stop device carries no empty parameter', async (t) => {
  const w = await world(t);
  await action(w, 'add_stop', { mode: 'bus', stop: '1103' });
  const device = discovered(w, 'Portal');
  assert.deepEqual(
    device.params.map((p) => p.name),
    ['mode', 'stop_id', 'stop_name'],
  );
  assert.ok(device.params.every((p) => p.value !== ''));
});
