// -----------------------------------------------------------------------------
// The Gladys device of a watched stop (a bus stop or a metro station, with its
// filters): minutes to the next arrival and to the following one, and the line
// and destination of the next one.
//
// Read-only, no polling: the service refreshes everything on its own timer
// (src/service.js), Gladys never polls (`should_poll: false`). Countdowns and
// texts keep no history: a value re-read every minute whose past means nothing
// would write thousands of rows a day per stop.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES,
  DEVICE_FEATURE_TYPES,
  DEVICE_FEATURE_UNITS,
} from '@gladysassistant/integration-sdk';
import { createHash } from 'node:crypto';
import { fold } from './arrivals.js';
import { MODE_NAMES, NAMES, TEXT, say } from './messages.js';

export const STOP_TYPE = 'stop';
export const MODES = ['bus', 'metro'];
// Published when nothing is announced (the countdown max, a day).
export const NO_ARRIVAL_MINUTES = 1440;
export const MAX_TEXT_STATE = 200;
export const FEATURE_KEYS = ['next', 'following', 'line'];

/** Shortens a text to `max` characters, with an ellipsis. */
export function clip(text, max) {
  const value = String(text ?? '');
  return value.length <= max ? value : `${value.slice(0, max - 1).trimEnd()}…`;
}

const slug = (text) =>
  fold(text)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

/**
 * The platform id of a watch: its mode and code, then its filters
 * ("bus-1103", "metro-6660126-l3", "bus-1103-v15-to-barceloneta"). Two
 * watches of the same stop with other filters are two devices.
 */
export function watchKey(watch) {
  const parts = [
    ...(watch.lines ?? []).map(slug),
    ...(watch.direction ? ['to', slug(watch.direction)] : []),
  ].filter(Boolean);
  const key = [watch.mode, String(watch.id), ...parts].join('-');
  // Too long: cut, with a short hash of the whole so two keys never meet.
  return key.length <= 80
    ? key
    : `${key.slice(0, 71)}-${createHash('sha1').update(key).digest('hex').slice(0, 8)}`;
}

/** "Catalunya (Metro · L1)", "Pl Catalunya (Bus · V15 · → Barceloneta)". */
export function watchName(watch, language) {
  const parts = [
    (MODE_NAMES[language] ?? MODE_NAMES.en)[watch.mode],
    ...(watch.lines?.length ? [watch.lines.join(', ')] : []),
    ...(watch.direction ? [`→ ${watch.direction}`] : []),
  ];
  return `${watch.name} (${parts.join(' · ')})`;
}

const readOnly = { read_only: true, has_feedback: false };

const countdown = (name, externalId) => ({
  name,
  external_id: externalId,
  category: DEVICE_FEATURE_CATEGORIES.DURATION,
  type: DEVICE_FEATURE_TYPES.DURATION.INTEGER,
  unit: DEVICE_FEATURE_UNITS.MINUTES,
  min: 0,
  max: NO_ARRIVAL_MINUTES,
  ...readOnly,
  keep_history: false,
});

/**
 * The device of a watched stop.
 * @param {object} gladys
 * @param {{ mode: string, id: string, name: string, codes?: string[], lines: string[], direction: string }} watch
 * @param {string} language
 */
export function buildStopDevice(gladys, watch, language) {
  const ids = gladys.externalIds(STOP_TYPE, watchKey(watch));
  const names = NAMES[language] ?? NAMES.en;
  return {
    name: clip(`TMB · ${watchName(watch, language)}`, 80),
    external_id: ids.device,
    should_poll: false,
    // What is needed to watch the stop again when /data is lost.
    // Empty ones are left out (an empty value may be refused by the core).
    params: [
      { name: 'mode', value: watch.mode },
      { name: 'stop_id', value: String(watch.id) },
      { name: 'stop_name', value: watch.name },
      { name: 'codes', value: (watch.codes ?? []).join(',') },
      { name: 'lines', value: (watch.lines ?? []).join(',') },
      { name: 'direction', value: watch.direction ?? '' },
    ].filter((param) => param.value !== ''),
    features: [
      countdown(names.next, ids.feature('next')),
      countdown(names.following, ids.feature('following')),
      {
        name: names.line,
        external_id: ids.feature('line'),
        category: DEVICE_FEATURE_CATEGORIES.TEXT,
        type: DEVICE_FEATURE_TYPES.TEXT.TEXT,
        // NOT NULL in the core, even for a text (422 on "Add to Gladys" without).
        min: 0,
        max: 0,
        ...readOnly,
        keep_history: false,
      },
    ],
  };
}

/** "V15 → Barceloneta", or "no arrival announced". */
export function lineText(arrival, language) {
  return arrival
    ? clip(`${arrival.line} → ${arrival.destination}`, MAX_TEXT_STATE)
    : say(TEXT, language, 'noArrival');
}

/**
 * The states of a watched stop.
 * @param {object} gladys
 * @param {object} watch
 * @param {object[]} arrivals the arrivals of the watch (applyFilters, aged)
 * @param {string} language
 */
export function stopStates(gladys, watch, arrivals, language) {
  const ids = gladys.externalIds(STOP_TYPE, watchKey(watch));
  const [next, following] = arrivals;
  const minutes = (arrival) =>
    arrival ? Math.min(arrival.minutes, NO_ARRIVAL_MINUTES) : NO_ARRIVAL_MINUTES;
  return [
    { device_feature_external_id: ids.feature('next'), state: minutes(next) },
    { device_feature_external_id: ids.feature('following'), state: minutes(following) },
    { device_feature_external_id: ids.feature('line'), text: lineText(next, language) },
  ];
}
