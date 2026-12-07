// -----------------------------------------------------------------------------
// Scene action (manifest `scene_actions`, Gladys 5.1+).
//
// - get_next_arrivals: the next arrivals of a watched stop, as numbers for a
//   "Continue only if" step and as a sentence ready for a message or a
//   speaker ("V15 to Barceloneta at Pl Catalunya: in 3 and 9 min").
//
// A scene action does not receive the user's language: the sentence follows
// the `language` of the configuration. Outputs are numbers and strings, never
// booleans: the core's "Continue only if" compares with ===.
// -----------------------------------------------------------------------------

import { clockTime, lineMatches } from './arrivals.js';
import { NO_ARRIVAL_MINUTES } from './devices.js';
import { ActionFailure } from './errors.js';
import { TEXT, say, sayAll } from './messages.js';

// Line and destination groups in the sentence.
export const MAX_SENTENCE_GROUPS = 3;

/** The arrivals grouped by line and destination, soonest first. */
export function groupArrivals(arrivals) {
  const groups = new Map();
  for (const arrival of arrivals) {
    const key = `${arrival.line}|${arrival.destination}`;
    if (!groups.has(key)) {
      groups.set(key, []);
    }
    groups.get(key).push(arrival);
  }
  return [...groups.values()];
}

export const SCENE_ACTIONS = {
  async get_next_arrivals(service, { fields }) {
    const language = service.config.language;
    const found = await service.boardOf(fields.stop);
    if (!found) {
      throw new ActionFailure(sayAll(TEXT, 'gone'));
    }
    if (!found.arrivals) {
      throw new ActionFailure(sayAll(TEXT, 'unavailable'));
    }
    const { watch } = found;
    const line = String(fields.line ?? '').trim();
    const arrivals = found.arrivals.filter((arrival) => !line || lineMatches(arrival, line));
    const groups = groupArrivals(arrivals);
    const first = groups[0];
    if (!first) {
      return {
        sentence: say(TEXT, language, 'nothingAt', { stop: watch.name }),
        stop_name: watch.name,
        line,
        destination: '',
        minutes: NO_ARRIVAL_MINUTES,
        following_minutes: NO_ARRIVAL_MINUTES,
        expected_time: '',
      };
    }
    const [next, following] = first;
    return {
      sentence: groups
        .slice(0, MAX_SENTENCE_GROUPS)
        .map((group) => service.sentence(watch, group, language))
        .join('. '),
      stop_name: watch.name,
      line: next.line,
      destination: next.destination,
      minutes: next.minutes,
      following_minutes: following ? following.minutes : NO_ARRIVAL_MINUTES,
      expected_time: clockTime(next.expected),
    };
  },
};
