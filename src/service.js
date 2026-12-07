// -----------------------------------------------------------------------------
// The TMB service: the watched stops (configuration actions, /data), their
// devices, the timers, the states and the scene trigger.
//
// Requests, sparingly (TMB publishes no quota, but the key is the user's):
// - one real-time request per distinct bus stop and read, and one for every
//   watched metro station together, only for the devices created in Gladys;
// - a read every `refresh_interval`; in between, a tick every 30 s ages the
//   last board (countdowns from the predicted times) and fires the "arrival
//   soon" trigger, without any request;
// - when nothing is announced at any watched stop (the night: the metro and
//   most TMB buses stop around midnight), the reads slow down to one every
//   15 minutes; when the first arrival is more than 30 minutes away, they
//   wait until 25 minutes before it;
// - a 429 pauses the reads 15 minutes; refused credentials stop them for an
//   hour, or until the configuration changes.
//
// The trigger fires once per arrival and threshold, never for an arrival
// first seen inside its threshold: what was there when the integration
// started is not news. Its memory is in RAM only (an arrival lives an hour).
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import {
  aged,
  applyFilters,
  clockTime,
  fold,
  lineMatches,
  linesOf,
  parseBusArrivals,
  parseMetroArrivals,
} from './arrivals.js';
import {
  MODES,
  STOP_TYPE,
  buildStopDevice,
  clip,
  stopStates,
  watchKey,
  watchName,
} from './devices.js';
import { ActionFailure } from './errors.js';
import { MODE_NAMES, TEXT, say, sayAll } from './messages.js';
import { GROUP_CODE, Tmb, parseStopCode } from './tmb.js';

const logger = createLogger({ name: 'tmb' });

export const TRIGGERS = { SOON: 'arrival_soon' };
// Options of the threshold filter of the trigger (manifest `scene_triggers`).
// Few values: every one reached is an event, and the core takes 300 a minute.
export const SOON_MINUTES = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20];
// Watched stops at most: each distinct bus stop is one request per read.
export const MAX_WATCHES = 10;
// Between two ticks (countdowns, "arrival soon"): no request.
export const TICK_MS = 30 * 1000;
// Quiet stops: no arrival in this many minutes pauses the reads...
export const QUIET_MINUTES = 30;
// ...until this long before the first arrival announced...
export const WAKE_BEFORE_MINUTES = 25;
// ...or this long when nothing at all is announced (the night).
export const EMPTY_PAUSE_MINUTES = 15;
// After a 429, before trying again.
export const QUOTA_PAUSE_MINUTES = 15;
// After refused credentials: tried again this late (a refusal may be a
// passing hiccup of the TMB gateway), or at once when they change.
export const KEY_RETRY_MINUTES = 60;
// A vehicle announced again this much later than before is on its next
// passage (a bus or train looping back): a new arrival for the trigger.
const NEW_PASSAGE_MS = 15 * 60000;
// The static network (stops, stations) is kept this long for the searches.
const NETWORK_TTL_MS = 24 * 3600 * 1000;
const SEARCH_RESULTS = 10;
const LANGS = ['en', 'fr', 'de', 'es'];
// A value that does not change is published again this often, so that Gladys
// does not show it as stale ("no recent value" after 48 h).
const HEARTBEAT_MS = 6 * 3600 * 1000;
// "Arrival soon" thresholds of an arrival, kept in memory this long after it.
const ARRIVAL_MEMORY_MS = 5 * 60000;
// Scene events sent per minute at most: the core refuses more than 300.
const EVENTS_PER_MINUTE = 200;

const each = (fn) => Object.fromEntries(LANGS.map((lang) => [lang, fn(lang)]));

/** "v15, H12 ; l1" → ["H12", "L1", "V15"]: sorted, so the order typed does not matter. */
export function parseLines(text) {
  return [
    ...new Set(
      String(text ?? '')
        .split(/[,;]+/)
        .map((line) => line.replace(/\s+/g, '').trim().toUpperCase())
        .filter(Boolean),
    ),
  ].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
}

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Madrid',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});
/** "2026-12-07" in Barcelona time: the day of the request counter. */
const dayOf = (ms) => dayFormat.format(new Date(ms));

/** A watch read from /data or from a device: null when unusable. */
export function cleanWatch(raw) {
  const mode = MODES.includes(raw?.mode) ? raw.mode : null;
  const id = String(raw?.id ?? '').trim();
  if (!mode || !(mode === 'bus' ? parseStopCode(id) : GROUP_CODE.test(id))) {
    return null;
  }
  const codes = (Array.isArray(raw.codes) ? raw.codes : String(raw.codes ?? '').split(','))
    .map(parseStopCode)
    .filter(Boolean);
  if (mode === 'metro' && codes.length === 0) {
    return null;
  }
  return {
    mode,
    id,
    name: String(raw.name || id),
    codes: mode === 'metro' ? codes : [],
    lines: parseLines((Array.isArray(raw.lines) ? raw.lines : [raw.lines ?? '']).join(',')),
    direction: String(raw.direction ?? ''),
  };
}

export class TmbService {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the fake one)
   * @param {object} options.store Store (src/store.js)
   * @param {typeof fetch} [options.fetch]
   * @param {() => number} [options.now]
   * @param {boolean} [options.timers] false in the tests: refresh and tick by hand
   */
  constructor({ gladys, store, fetch, now = Date.now, timers = true }) {
    this.gladys = gladys;
    this.store = store;
    this.now = now;
    this.timers = timers;
    this.config = { language: 'fr', refreshSeconds: 120, appId: '', appKey: '' };
    this.api = new Tmb({
      fetch,
      credentials: () => ({ appId: this.config.appId, appKey: this.config.appKey }),
    });
    this.api.onRequest = () => this.countRequest();
    this.watches = [];
    this.removed = [];
    this.usage = { day: dayOf(now()), count: 0 };
    // Static network for the searches: { at, value }.
    this.network = { bus: null, metro: null };
    // watchKey → { arrivals, at }
    this.boards = new Map();
    // watchKey → Map(arrival key → { expected, handled }), in memory only.
    this.soonDone = new Map();
    this.refreshedAt = 0;
    this.attemptedAt = 0;
    // When the next read is due; a pause (quiet stops, 429) moves it.
    this.nextReadAt = 0;
    this.pause = null; // 'quiet' | 'quota' | null
    this.lastError = null;
    this.lastErrorKind = null;
    // Stops failing while others answer: said once per streak.
    this.failing = new Set();
    this.inflight = null;
    this.queued = null;
    this.timer = null;
  }

  hasCredentials() {
    return Boolean(this.config.appId && this.config.appKey);
  }

  // --- Lifecycle ---------------------------------------------------------------

  async start(config) {
    this.config = config;
    const saved = await this.store.load();
    this.watches = (Array.isArray(saved.watches) ? saved.watches : [])
      .map(cleanWatch)
      .filter(Boolean);
    this.removed = Array.isArray(saved.removed) ? saved.removed : [];
    await this.restoreFromDevices();
    await this.publishDiscovered();
    await this.updateConnectionStatus();
    this.startTimer();
    // A failure here is not an initialization failure: the timer goes on.
    await this.refresh().catch((err) => logger.error('First refresh failed', err));
  }

  async resync(config) {
    this.config = config;
    await this.publishDiscovered();
    await this.updateConnectionStatus();
    // Gladys restarted: everything published again from the boards; a read
    // only for the stops never read (a restart loop must not spend requests).
    const unread = this.createdWatches().some((watch) => !this.boards.has(watchKey(watch)));
    if (unread) {
      await this.refresh({ republish: true });
    } else {
      await this.publishAll({ force: true });
    }
  }

  async reconfigure(config) {
    const previous = this.config;
    this.config = config;
    if (previous.appId !== config.appId || previous.appKey !== config.appKey) {
      // New credentials: the pause and the error of the old ones no longer hold.
      this.lastError = null;
      this.lastErrorKind = null;
      this.pause = null;
      this.nextReadAt = 0;
      logger.info(this.hasCredentials() ? 'TMB credentials changed' : 'TMB credentials removed');
      await this.updateConnectionStatus();
      await this.refresh({ republish: true });
    } else if (previous.refreshSeconds !== config.refreshSeconds && !this.pause) {
      this.nextReadAt = this.refreshedAt + config.refreshSeconds * 1000;
    }
    if (previous.language !== config.language) {
      // The device names follow the language; the feature names stay as they
      // were created (frozen by the core).
      await this.publishDiscovered();
      await this.publishAll({ force: true });
    }
  }

  startTimer() {
    clearInterval(this.timer);
    this.timer = null;
    if (this.timers) {
      this.timer = setInterval(() => {
        this.tick().catch((err) => logger.error('Tick failed', err));
      }, TICK_MS);
      this.timer.unref?.();
    }
  }

  async stop() {
    clearInterval(this.timer);
    this.timer = null;
    await this.inflight?.catch(() => {});
    await this.save();
    await this.store.flush();
  }

  save() {
    return this.store.save({ watches: this.watches, removed: this.removed });
  }

  countRequest() {
    const day = dayOf(this.now());
    if (this.usage.day !== day) {
      this.usage = { day, count: 0 };
    }
    this.usage.count += 1;
  }

  async updateConnectionStatus() {
    if (!this.hasCredentials()) {
      await this.gladys
        .setConnectionStatus(false, sayAll(TEXT, 'credentialsMissing'))
        .catch(() => {});
      return;
    }
    let message = null;
    if (this.lastErrorKind === 'key') {
      message = sayAll(TEXT, 'credentialsRefused');
    } else if (this.quotaPaused()) {
      message = sayAll(TEXT, 'quota', { minutes: QUOTA_PAUSE_MINUTES });
    } else if (this.lastError) {
      message = sayAll(TEXT, 'serviceDown', { error: this.lastError });
    }
    await (
      message
        ? this.gladys.setConnectionStatus(false, message)
        : this.gladys.setConnectionStatus(true)
    ).catch(() => {});
  }

  // --- Devices ----------------------------------------------------------------

  deviceId(watch) {
    return this.gladys.externalIds(STOP_TYPE, watchKey(watch)).device;
  }

  isCreated(externalId) {
    return (this.gladys.devices ?? []).some((device) => device.external_id === externalId);
  }

  watchOfDevice(externalId) {
    return this.watches.find((watch) => this.deviceId(watch) === externalId) ?? null;
  }

  createdWatches() {
    return this.watches.filter((watch) => this.isCreated(this.deviceId(watch)));
  }

  /** The watches of the devices created in Gladys but missing from /data. */
  async restoreFromDevices() {
    let devices;
    try {
      devices = await this.gladys.getDevices();
    } catch (err) {
      logger.warn(`Cannot read the devices of the integration: ${err.message}`);
      return;
    }
    const param = (device, name) => device.params?.find((p) => p.name === name)?.value ?? '';
    let changed = false;
    for (const device of devices ?? []) {
      const watch = cleanWatch({
        mode: param(device, 'mode'),
        id: param(device, 'stop_id'),
        name: param(device, 'stop_name'),
        codes: param(device, 'codes'),
        lines: param(device, 'lines'),
        direction: param(device, 'direction'),
      });
      if (!watch) {
        continue;
      }
      // A stop removed by the user keeps its device until deleted: not restored.
      const key = watchKey(watch);
      if (!this.removed.includes(key) && !this.watches.some((known) => watchKey(known) === key)) {
        this.watches.push(watch);
        changed = true;
      }
    }
    if (changed) {
      logger.info(`${this.watches.length} stop(s) restored from the Gladys devices`);
      await this.save();
    }
  }

  async publishDiscovered() {
    try {
      await this.gladys.publishDiscoveredDevices(
        this.watches.map((watch) => buildStopDevice(this.gladys, watch, this.config.language)),
      );
    } catch (err) {
      logger.warn(`Cannot publish the discovered devices: ${err.message}`);
    }
  }

  async onDeviceCreated(device) {
    const watch = this.watchOfDevice(device?.external_id);
    if (!watch) {
      return;
    }
    // A state published before the device existed was dropped by the core:
    // everything again (a read when this stop was never read), then the widget.
    if (this.boards.has(watchKey(watch))) {
      await this.publishAll({ force: true });
    } else {
      await this.refresh({ republish: true, force: true });
    }
    this.gladys.requestWidgetRefresh?.('arrivals');
  }

  // --- Refresh ----------------------------------------------------------------

  /** Polling fallback: Gladys does not poll these devices, but if it did. */
  poll() {
    return this.tick();
  }

  /** Every TICK_MS: a read when due, else the boards aged and the countdowns published. */
  async tick() {
    if (this.inflight) {
      return;
    }
    if (this.hasCredentials() && this.now() >= this.nextReadAt) {
      await this.refresh();
      return;
    }
    const events = [];
    for (const watch of this.createdWatches()) {
      const board = this.boards.get(watchKey(watch));
      if (board) {
        events.push(...this.detectSoon(watch, aged(board.arrivals, this.now())));
      }
    }
    await this.publishAll();
    for (const { key, data } of events) {
      await this.fire(key, data);
    }
  }

  refresh(options = {}) {
    if (this.inflight) {
      // A read in progress may predate a device just created: one more read
      // after it, shared by every caller arriving meanwhile.
      this.queuedRepublish ||= Boolean(options.republish);
      this.queuedForce ||= Boolean(options.force);
      this.queued ??= this.inflight
        .catch(() => {})
        .then(() => {
          const next = { republish: this.queuedRepublish, force: this.queuedForce };
          this.queued = null;
          this.queuedRepublish = false;
          this.queuedForce = false;
          return this.refresh(next);
        });
      return this.queued;
    }
    this.inflight = this.doRefresh(options).finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  async doRefresh({ republish = false, force = false } = {}) {
    const watches = this.createdWatches();
    if (watches.length === 0 || !this.hasCredentials()) {
      return;
    }
    const now = this.now();
    if (this.lastErrorKind === 'key' && !force && now < this.nextReadAt) {
      return;
    }
    if (this.quotaPaused(now)) {
      // No request during a 429 pause, even for a device just created.
      await this.publishAll({ force: republish });
      return;
    }
    this.attemptedAt = now;
    // One request per distinct bus stop, one for all the metro stations.
    const targets = [...new Set(watches.filter((w) => w.mode === 'bus').map((w) => `bus:${w.id}`))];
    const metroCodes = [
      ...new Set(watches.filter((w) => w.mode === 'metro').flatMap((w) => w.codes)),
    ];
    if (metroCodes.length > 0) {
      targets.push('metro');
    }
    const results = new Map();
    const failed = new Map();
    let lastError = null;
    for (const target of targets) {
      try {
        results.set(
          target,
          target === 'metro'
            ? await this.api.metroArrivals(metroCodes)
            : await this.api.busArrivals(target.slice(4)),
        );
      } catch (err) {
        lastError = err;
        failed.set(target, err);
        // Refused credentials or a 429 fail every request: no more requests.
        if (err.kind === 'key' || err.kind === 'quota') {
          break;
        }
      }
    }
    const stopped = lastError?.kind === 'key' || lastError?.kind === 'quota';
    if (results.size === 0 || stopped) {
      await this.readFailed(lastError, now);
      if (results.size === 0) {
        // The countdowns go on from the last predicted times.
        await this.publishAll();
        return;
      }
    } else if (this.lastError) {
      logger.info('TMB reachable again');
      this.lastError = null;
      this.lastErrorKind = null;
      await this.gladys.setConnectionStatus(true).catch(() => {});
    }
    // A stop failing while others answer: said once per streak.
    for (const target of targets) {
      const err = failed.get(target);
      if (err && !stopped && !this.failing.has(target)) {
        this.failing.add(target);
        logger.warn(`Cannot read the arrivals of ${target}: ${err.message}`);
      } else if (results.has(target) && this.failing.delete(target)) {
        logger.info(`Arrivals of ${target} read again`);
      }
    }
    this.refreshedAt = now;
    const events = [];
    for (const watch of watches) {
      const target = watch.mode === 'metro' ? 'metro' : `bus:${watch.id}`;
      const body = results.get(target);
      if (!body || !this.watches.includes(watch)) {
        // This stop only failed (or was removed meanwhile): its last board ages on.
        continue;
      }
      const arrivals = applyFilters(
        watch.mode === 'metro'
          ? parseMetroArrivals(body, watch.codes, now)
          : parseBusArrivals(body, watch.id, now),
        watch,
      );
      this.boards.set(watchKey(watch), { arrivals, at: now });
      events.push(...this.detectSoon(watch, arrivals));
    }
    if (!this.quotaPaused(now) && this.lastErrorKind !== 'key') {
      this.scheduleNextRead(watches, now);
    }
    this.pruneMemory(now);
    await this.publishAll({ force: republish });
    for (const { key, data } of events) {
      await this.fire(key, data);
    }
  }

  quotaPaused(now = this.now()) {
    return this.pause === 'quota' && now < this.nextReadAt;
  }

  /** Every request failed: said once per streak, and a pause on a 429. */
  async readFailed(err, now) {
    const kind = err?.kind ?? null;
    const message = err?.message ?? 'unknown error';
    if (kind === 'quota') {
      this.pause = 'quota';
      this.nextReadAt = now + QUOTA_PAUSE_MINUTES * 60000;
    } else {
      // A 429 pause no longer holds: the request went through to another error.
      this.pause = null;
      this.nextReadAt =
        now + (kind === 'key' ? KEY_RETRY_MINUTES * 60 : this.config.refreshSeconds) * 1000;
    }
    if (this.lastError !== message) {
      logger.warn(`Cannot read TMB: ${message}`);
      let text = sayAll(TEXT, 'serviceDown', { error: message });
      if (kind === 'key') {
        text = sayAll(TEXT, 'credentialsRefused');
      } else if (kind === 'quota') {
        text = sayAll(TEXT, 'quota', { minutes: QUOTA_PAUSE_MINUTES });
      }
      await this.gladys.setConnectionStatus(false, text).catch(() => {});
    }
    this.lastError = message;
    this.lastErrorKind = kind;
  }

  /** The next read: the interval, or later when every watched stop is quiet. */
  scheduleNextRead(watches, now) {
    const interval = this.config.refreshSeconds * 1000;
    const firsts = watches
      .map((watch) => this.boards.get(watchKey(watch))?.arrivals?.[0])
      .filter(Boolean)
      .map((arrival) => arrival.expected);
    const first = firsts.length > 0 ? Math.min(...firsts) : null;
    // A stop never read (it failed): no quiet pause, it is tried again soon.
    const unread = watches.some((watch) => !this.boards.has(watchKey(watch)));
    let next = now + interval;
    let pause = null;
    if (unread) {
      // next stays at the interval
    } else if (first === null) {
      pause = 'quiet';
      next = Math.max(next, now + EMPTY_PAUSE_MINUTES * 60000);
    } else if (first - now > QUIET_MINUTES * 60000) {
      pause = 'quiet';
      next = Math.max(next, first - WAKE_BEFORE_MINUTES * 60000);
    }
    if (pause && !this.pause) {
      logger.debug(`Nothing announced soon: next read at ${clockTime(next)}`);
    }
    this.pause = pause;
    this.nextReadAt = next;
  }

  async publishAll({ force = false } = {}) {
    const states = [];
    for (const watch of this.createdWatches()) {
      const board = this.boards.get(watchKey(watch));
      if (board) {
        states.push(
          ...stopStates(this.gladys, watch, aged(board.arrivals, this.now()), this.config.language),
        );
      }
    }
    if (states.length === 0) {
      return;
    }
    if (force) {
      this.gladys.forgetPublishedStates?.();
    }
    try {
      await this.gladys.publishChangedStates(states, { heartbeat: HEARTBEAT_MS });
      if (this.publishFailed) {
        this.publishFailed = false;
        logger.info('States published again');
      }
    } catch (err) {
      // Gladys restarting: said once, the next tick sends them again.
      if (!this.publishFailed) {
        logger.warn(`Cannot publish ${states.length} state(s): ${err.message}`);
      }
      this.publishFailed = true;
    }
  }

  // --- Scene trigger -------------------------------------------------------------

  eventData(watch, arrival) {
    return {
      stop: this.deviceId(watch),
      stop_name: watch.name,
      line: arrival.line,
      destination: arrival.destination,
      expected_time: clockTime(arrival.expected),
      minutes: arrival.minutes,
    };
  }

  /**
   * "Arrival soon": each threshold once per arrival, when its countdown
   * reaches it. An arrival first seen inside a threshold does not fire it,
   * nor a threshold crossed more than a minute before it is noticed.
   */
  detectSoon(watch, arrivals) {
    const key = watchKey(watch);
    const soon = this.soonDone.get(key) ?? new Map();
    this.soonDone.set(key, soon);
    const events = [];
    for (const arrival of arrivals) {
      let seen = soon.get(arrival.key);
      if (seen && arrival.expected - seen.expected > NEW_PASSAGE_MS) {
        // The same vehicle on its next passage: a new arrival.
        seen = null;
      }
      if (!seen) {
        soon.set(arrival.key, {
          expected: arrival.expected,
          handled: new Set(SOON_MINUTES.filter((minutes) => arrival.minutes <= minutes)),
        });
        continue;
      }
      seen.expected = arrival.expected;
      for (const threshold of SOON_MINUTES) {
        if (arrival.minutes <= threshold && !seen.handled.has(threshold)) {
          seen.handled.add(threshold);
          if (arrival.minutes >= threshold - 1) {
            events.push({
              key: TRIGGERS.SOON,
              data: { ...this.eventData(watch, arrival), threshold: String(threshold) },
            });
          }
        }
      }
    }
    return events;
  }

  pruneMemory(now) {
    for (const map of this.soonDone.values()) {
      for (const [arrival, entry] of map) {
        if (now - entry.expected > ARRIVAL_MEMORY_MS) {
          map.delete(arrival);
        }
      }
    }
  }

  async fire(key, data) {
    const minute = Math.floor(this.now() / 60000);
    if (this.eventMinute !== minute) {
      this.eventMinute = minute;
      this.eventCount = 0;
    }
    this.eventCount += 1;
    if (this.eventCount > EVENTS_PER_MINUTE) {
      logger.debug(`Too many scene events this minute, ${key} dropped`);
      return;
    }
    try {
      await this.gladys.publishSceneEvent(key, data);
      this.fireFailed = false;
    } catch (err) {
      // A 429 or Gladys restarting: said once per streak.
      if (!this.fireFailed) {
        logger.warn(`Cannot fire the ${key} trigger: ${err.message}`);
      }
      this.fireFailed = true;
    }
  }

  // --- Readings for the widget and the scene action ----------------------------

  /**
   * The watch and arrivals of a device. Read only when the stop was never
   * read (a scene action right after the start): an aged board is served as
   * is, so a widget or a scene never spends requests.
   */
  async boardOf(externalId) {
    const watch = this.watchOfDevice(externalId);
    if (!watch) {
      return null;
    }
    let board = this.boards.get(watchKey(watch));
    if (
      !board &&
      this.isCreated(externalId) &&
      !this.quotaPaused() &&
      !(this.now() - this.attemptedAt < this.config.refreshSeconds * 1000)
    ) {
      await this.refresh();
      board = this.boards.get(watchKey(watch));
    }
    return { watch, arrivals: board ? aged(board.arrivals, this.now()) : null };
  }

  // --- Configuration actions -------------------------------------------------
  //
  // Gladys shows in green what an action returns and in red what it throws:
  // every failure throws an ActionFailure with the four-language message.

  fail(key, params) {
    return new ActionFailure(sayAll(TEXT, key, params));
  }

  async call(fn) {
    if (!this.hasCredentials()) {
      throw this.fail('credentialsMissing');
    }
    try {
      return await fn();
    } catch (err) {
      if (err instanceof ActionFailure) {
        throw err;
      }
      if (err.kind === 'key') {
        throw this.fail('credentialsRefused');
      }
      if (err.kind === 'quota') {
        throw this.fail('quota', { minutes: QUOTA_PAUSE_MINUTES });
      }
      throw this.fail('serviceDown', { error: err.message });
    }
  }

  /** The static network of a mode, read once a day at most. */
  async networkOf(mode) {
    const cached = this.network[mode];
    if (cached && this.now() - cached.at < NETWORK_TTL_MS) {
      return cached.value;
    }
    const value = await this.call(() =>
      mode === 'metro' ? this.api.metroStations() : this.api.busStops(),
    );
    this.network[mode] = { at: this.now(), value };
    return value;
  }

  /** "Pl Catalunya - Portal de l'Àngel · Barcelona [1103]", "Catalunya · L1, L3 [6660126]". */
  placeLabel(place) {
    return place.mode === 'metro'
      ? `${place.name} · ${place.lines.map((line) => line.name).join(', ')} [${place.id}]`
      : `${place.name}${place.town ? ` · ${place.town}` : ''} [${place.id}]`;
  }

  /** The bus stops or metro stations matching a name or a code. */
  async findPlaces(mode, text) {
    const wanted = fold(text);
    const code = parseStopCode(text);
    const places = (await this.networkOf(mode)).map((entry) =>
      mode === 'metro'
        ? { mode, id: entry.group, name: entry.name, lines: entry.lines, codes: entry.codes }
        : { mode, id: entry.code, name: entry.name, town: entry.town },
    );
    const byCode = places.filter(
      (place) =>
        (code !== null &&
          (place.id === code ||
            Number(place.id) === Number(code) ||
            (place.codes ?? []).includes(code))) ||
        place.id === text.trim(),
    );
    if (byCode.length > 0) {
      return { exact: byCode, found: byCode };
    }
    const exact = places.filter((place) => fold(place.name) === wanted);
    const found = places.filter((place) => fold(place.name).includes(wanted));
    return { exact, found };
  }

  async searchStops({ query, mode } = {}) {
    const text = String(query ?? '').trim();
    if (!text) {
      throw this.fail('searchNeedText');
    }
    const modes = MODES.includes(mode) ? [mode] : MODES;
    const lines = [];
    let total = 0;
    for (const kind of modes) {
      const { found } = await this.findPlaces(kind, text);
      total += found.length;
      for (const place of found.slice(0, SEARCH_RESULTS)) {
        lines.push(place);
      }
    }
    if (total === 0) {
      throw this.fail('searchNone', { query: text });
    }
    return each(
      (lang) =>
        `${say(TEXT, lang, 'searchFound', { count: total, shown: lines.length })}\n${lines
          .map((place) => `• ${MODE_NAMES[lang][place.mode]} · ${this.placeLabel(place)}`)
          .join('\n')}\n${say(TEXT, lang, 'searchHint')}`,
    );
  }

  async addStop({ mode, stop: query, lines: lineText, direction } = {}) {
    if (!MODES.includes(mode)) {
      throw this.fail('addNeedMode');
    }
    const text = String(query ?? '').trim();
    if (!text) {
      throw this.fail('searchNeedText');
    }
    let lines = parseLines(lineText);
    const wantedDirection = clip(String(direction ?? '').trim(), 40);
    let place = null;
    let board = null;
    const code = parseStopCode(text);
    if (mode === 'bus' && code !== null) {
      // A bus stop by its code: the real-time answer names it, without the
      // 2.7 MB list of every stop (empty at night: the list then).
      board = await this.call(() => this.api.busArrivals(code));
      const named = (board.parades ?? []).find((p) => String(p?.codi_parada).trim() === code);
      if (named?.nom_parada) {
        place = { mode, id: code, name: String(named.nom_parada).replace(/\s+/g, ' ').trim() };
      }
    }
    if (!place) {
      const { exact, found } = await this.findPlaces(mode, text);
      const candidates = exact.length > 0 ? exact : found;
      if (candidates.length === 0) {
        throw this.fail('addUnknown', { query: text });
      }
      if (candidates.length > 1) {
        throw new ActionFailure(
          each(
            (lang) =>
              `${say(TEXT, lang, 'addAmbiguous')}\n${candidates
                .slice(0, 8)
                .map((candidate) => `• ${this.placeLabel(candidate)}`)
                .join('\n')}`,
          ),
        );
      }
      place = candidates[0];
    }
    let codes = [];
    if (mode === 'metro') {
      // The lines of a station are known: a typo fails here, and the
      // request asks only for the lines kept.
      const unknown = lines.filter(
        (line) => !place.lines.some((known) => fold(known.name) === fold(line)),
      );
      if (unknown.length > 0) {
        throw this.fail('addUnknownLines', {
          lines: unknown.join(', '),
          available: place.lines.map((line) => line.name).join(', '),
        });
      }
      lines = lines.map(
        (line) => place.lines.find((known) => fold(known.name) === fold(line)).name,
      );
      codes = place.lines
        .filter((line) => lines.length === 0 || lines.includes(line.name))
        .map((line) => line.code);
    }
    const watch = {
      mode,
      id: place.id,
      name: place.name,
      codes,
      lines,
      direction: wantedDirection,
    };
    const key = watchKey(watch);
    if (this.watches.some((known) => watchKey(known) === key)) {
      throw this.fail('alreadyWatched', { name: watchName(watch, this.config.language) });
    }
    if (this.watches.length >= MAX_WATCHES) {
      throw this.fail('tooMany', { max: MAX_WATCHES });
    }
    // What runs now, to warn about a filter that matches nothing yet (a line
    // or a direction may just have no vehicle announced: not refused).
    board ??= await this.call(() =>
      mode === 'metro' ? this.api.metroArrivals(codes) : this.api.busArrivals(place.id),
    );
    const now = this.now();
    const running =
      mode === 'metro'
        ? parseMetroArrivals(board, codes, now)
        : parseBusArrivals(board, place.id, now);
    let note = null;
    if (running.length > 0) {
      const ofLines = applyFilters(running, { lines });
      const missing = lines.filter((line) => !running.some((a) => lineMatches(a, line)));
      if (missing.length > 0) {
        note = {
          key: 'noteLines',
          lines: missing.join(', '),
          available: linesOf(running).join(', '),
        };
      } else if (wantedDirection && applyFilters(ofLines, watch).length === 0) {
        note = {
          key: 'noteDirection',
          direction: wantedDirection,
          available: clip([...new Set(ofLines.map((a) => a.destination))].join(', '), 120),
        };
      }
    }
    this.watches.push(watch);
    this.removed = this.removed.filter((removed) => removed !== key);
    await this.save();
    await this.publishDiscovered();
    logger.info(`Stop added: ${watchName(watch, 'en')} [${place.id}]`);
    if (this.isCreated(this.deviceId(watch))) {
      // Added again while its device stayed in Gladys: read it now, no
      // "Add to Gladys" will come to do it.
      await this.refresh({ republish: true, force: true });
    }
    return each(
      (lang) =>
        say(TEXT, lang, 'added', { name: watchName(watch, lang) }) +
        (note ? `\n${say(TEXT, lang, note.key, note)}` : ''),
    );
  }

  async remove({ name } = {}) {
    const text = fold(name);
    const matches = this.watches.filter(
      (watch) =>
        LANGS.some((lang) => fold(watchName(watch, lang)) === text) ||
        watchKey(watch) === text ||
        watch.id === String(name ?? '').trim(),
    );
    const found = matches.length > 0 ? matches : this.watches.filter((w) => fold(w.name) === text);
    if (found.length === 0) {
      throw this.fail('removeUnknown', { query: String(name ?? '').trim() });
    }
    if (found.length > 1) {
      throw this.fail('removeAmbiguous');
    }
    const [watch] = found;
    this.watches = this.watches.filter((known) => known !== watch);
    const key = watchKey(watch);
    this.boards.delete(key);
    // Added again later, the stop starts afresh.
    this.soonDone.delete(key);
    if (!this.removed.includes(key)) {
      this.removed.push(key);
    }
    await this.save();
    await this.publishDiscovered();
    logger.info(`Stop removed: ${watchName(watch, 'en')}`);
    return each((lang) => say(TEXT, lang, 'removed', { name: watchName(watch, lang) }));
  }

  status() {
    return each((lang) => {
      const out = [];
      if (!this.hasCredentials()) {
        out.push(say(TEXT, lang, 'credentialsMissing'));
      }
      if (this.watches.length === 0) {
        out.push(say(TEXT, lang, 'statusNone'));
        return out.join('\n');
      }
      out.push(say(TEXT, lang, 'statusHeader', { count: this.watches.length }));
      for (const watch of this.watches) {
        const created = this.isCreated(this.deviceId(watch));
        out.push(
          `• ${watchName(watch, lang)} [${watch.id}] — ${say(TEXT, lang, created ? 'statusCreated' : 'statusNotCreated')}`,
        );
      }
      out.push(
        this.refreshedAt
          ? say(TEXT, lang, 'statusRefreshed', {
              age: Math.round((this.now() - this.refreshedAt) / 60000),
            })
          : say(TEXT, lang, 'statusNeverRefreshed'),
      );
      if (this.pause === 'quiet' && this.nextReadAt > this.now()) {
        out.push(say(TEXT, lang, 'statusPaused', { time: clockTime(this.nextReadAt) }));
      }
      if (this.lastError) {
        out.push(say(TEXT, lang, 'statusError', { error: this.lastError }));
      }
      out.push(
        say(TEXT, lang, 'statusUsage', {
          count: this.usage.day === dayOf(this.now()) ? this.usage.count : 0,
        }),
      );
      return out.join('\n');
    });
  }

  /** "V15 to Barceloneta at Pl Catalunya: in 3 and 9 min". */
  sentence(watch, group, language) {
    const [first, second] = group;
    let when;
    if (!second) {
      when = first.minutes === 0 ? say(TEXT, language, 'now') : say(TEXT, language, 'in', first);
    } else {
      when =
        first.minutes === 0
          ? say(TEXT, language, 'nowThen', { second: second.minutes })
          : say(TEXT, language, 'inTwo', { first: first.minutes, second: second.minutes });
    }
    return say(TEXT, language, 'sentence', {
      line: first.line,
      destination: first.destination,
      stop: watch.name,
      when,
    });
  }
}
