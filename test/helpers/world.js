// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, a fake `fetch` answering like
// the TMB API from test/fixtures/tmb, a manual clock, a temporary /data, and
// the integration wired on top through registerHandlers. Nothing touches the
// network.
//
// The fixtures follow the shapes captured on the real API by tmb-cli
// (github.com/alegoml/tmb-cli, MIT, docs/tmb-api.md, October 2026), filled
// with real Barcelona stops, stations and lines; vehicle numbers and times are
// made up. The fake server answers as the real one was seen to: missing or
// wrong credentials are a 401 in text/plain, an unknown bus stop a 200 with
// an empty `parades`, and the metro answer holds only the stations asked for.
// -----------------------------------------------------------------------------

import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { Store } from '../../src/store.js';
import { API_URL } from '../../src/tmb.js';

process.env.LOG_LEVEL ??= 'silent';
process.env.TZ = 'Europe/Madrid';

export const fixtureJson = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/tmb/${name}`, import.meta.url), 'utf8'));

// 2026-11-26 09:00:00 in Barcelona: the `timestamp` of the real-time fixtures.
export const FIXTURE_TIME = Date.parse('2026-11-26T08:00:00Z');

export const TEST_ID = 'test0000';
export const TEST_KEY = 'test-app-key-00000000000000000000';
export const CATALUNYA_BUS = '1103'; // V15, V17, 55, N9
export const GRACIA_BUS = '2775'; // H12 both ways, 7
export const CATALUNYA_GROUP = '6660126'; // L1 (126) and L3 (326)

/**
 * A fake `fetch` answering like TMB. `bus` holds the answer of each bus stop
 * and `metro` the answer of every station (change them to stage a new
 * arrival or the night); `fail` makes every request fail with an Error or an
 * HTTP status. Every call is recorded in `calls`.
 */
export function createFetch() {
  const network = {
    bus: {
      [CATALUNYA_BUS]: fixtureJson('bus-1103.json'),
      [GRACIA_BUS]: fixtureJson('bus-2775.json'),
    },
    metro: fixtureJson('metro-catalunya.json'),
    calls: [],
    fail: null,
  };
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  const text = (body, status) =>
    new Response(body, { status, headers: { 'content-type': 'text/plain' } });
  network.fetch = async (url) => {
    network.calls.push({ url });
    if (network.fail instanceof Error) {
      throw network.fail;
    }
    if (typeof network.fail === 'number') {
      return text(network.fail === 429 ? 'Too Many Requests' : 'Server error', network.fail);
    }
    const parsed = new URL(url);
    const id = parsed.searchParams.get('app_id');
    const key = parsed.searchParams.get('app_key');
    if (!id || !key) {
      return text('Authentication failed. Authentication parameters missing', 401);
    }
    if (id !== TEST_ID || key !== TEST_KEY) {
      return text('Authentication failed. Invalid credentials', 401);
    }
    const path = parsed.pathname.replace(new URL(API_URL).pathname, '');
    const bus = path.match(/^\/itransit\/bus\/parades\/(\d+)$/);
    if (bus) {
      return json(structuredClone(network.bus[bus[1]] ?? fixtureJson('bus-unknown.json')));
    }
    if (path === '/itransit/metro/estacions') {
      const wanted = new Set((parsed.searchParams.get('estacions') ?? '').split(','));
      const body = structuredClone(network.metro);
      body.linies = body.linies
        .map((line) => ({
          ...line,
          estacions: line.estacions.filter((s) => wanted.has(String(s.codi_estacio))),
        }))
        .filter((line) => line.estacions.length > 0);
      return json(body);
    }
    if (path === '/transit/parades') {
      return json(fixtureJson('transit-parades.json'));
    }
    if (path === '/transit/linies/metro') {
      return json(fixtureJson('metro-lines.json'));
    }
    const stations = path.match(/^\/transit\/linies\/metro\/(\d+)\/estacions$/);
    if (stations) {
      return json(fixtureJson(`metro-stations-${stations[1]}.json`));
    }
    return text('Not found', 404);
  };
  network.realtimeRequests = () => network.calls.filter((call) => call.url.includes('/itransit/'));
  return network;
}

/** A manual clock. */
export function createClock(start = FIXTURE_TIME) {
  const clock = {
    time: start,
    now: () => clock.time,
    advance(ms) {
      clock.time += ms;
    },
  };
  return clock;
}

/**
 * @param {object} [options]
 * @param {object} [options.config] raw integration config (the test credentials unless overridden)
 * @param {object} [options.network] from createFetch
 * @param {Array} [options.devices] devices already created in Gladys
 * @param {object} [options.saved] content of /data/watch.json before the start
 * @param {boolean} [options.connect]
 * @param {boolean} [options.timers]
 */
export async function createWorld({
  config = {},
  network = createFetch(),
  devices = [],
  saved,
  connect = true,
  timers = false,
  clock = createClock(),
  dataDir = mkdtempSync(join(tmpdir(), 'gladys-tmb-')),
} = {}) {
  const gladys = createFakeGladys({
    config: { app_id: TEST_ID, app_key: TEST_KEY, ...config },
    devices,
  });
  const store = new Store(dataDir);
  if (saved) {
    await store.save(saved);
    await store.flush();
  }
  const app = registerHandlers(gladys, {
    store,
    fetch: network.fetch,
    timers,
    now: clock.now,
    dataDir,
  });
  const world = { gladys, fake: gladys.fake, app, service: app.service, network, clock, store };
  if (connect) {
    await gladys.connect();
    await app.ready;
  }
  return world;
}

/** Run a configuration action; resolves with its message (multi-language). */
export async function action(world, key, fields = {}) {
  const ack = await world.fake.action(key, fields);
  if (!ack.success) {
    throw new Error(`action ${key} failed: ${JSON.stringify(ack.error)}`);
  }
  return ack.data.message;
}

/** Run an action expected to fail: resolves with its error (multi-language). */
export async function failedAction(world, key, fields = {}) {
  const ack = await world.fake.action(key, fields);
  if (ack.success !== false || typeof ack.error?.fr !== 'string' || !ack.error.fr) {
    throw new Error(`action ${key} did not fail with a message: ${JSON.stringify(ack)}`);
  }
  return ack.error;
}

/** The discovered device whose name contains `name`. */
export function discovered(world, name) {
  const device = world.fake.discoveredDevices.find((d) => d.name.includes(name));
  if (!device) {
    throw new Error(`no discovered device named ${name}`);
  }
  return device;
}

/** "Add to Gladys" on the discovered device named `name`; resolves with it. */
export async function create(world, name) {
  const device = discovered(world, name);
  await world.fake.deviceCreated(device);
  return device;
}

/** The last state published on a feature of a device. */
export const lastState = (world, device, key) =>
  world.fake.lastState(`${device.external_id}:${key}`);

/** Captures the log lines of the integration at `level` and above. */
export function captureLogs(t, level = 'info') {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  const lines = [];
  const record = (...args) => {
    const text = args.map((arg) => (arg instanceof Error ? arg.message : String(arg))).join(' ');
    const match = /^\[[^\]]+\] \[(\w+)\]/.exec(text);
    lines.push({ level: match ? match[1].toLowerCase() : 'raw', text });
  };
  t.mock.method(console, 'log', record);
  t.mock.method(console, 'error', record);
  t.after(() => {
    process.env.LOG_LEVEL = previous;
  });
  return lines;
}
