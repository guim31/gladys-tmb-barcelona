// -----------------------------------------------------------------------------
// From the TMB real-time answers to what a watched stop shows: arrivals
// (predicted time in milliseconds, minutes to wait, line, destination) kept by
// the filters of the watch (lines, direction). Pure functions: the clock is a
// parameter.
//
// TMB gives predictions only (no timetable, no delay, no cancellation), from
// the last known position of each vehicle, "to the minute" for buses; the
// metro refreshes them every 10 to 15 seconds.
// -----------------------------------------------------------------------------

/** Lower case, without accents nor middle dots: "Plaça" matches "placa", "L·l" "ll". */
export function fold(text) {
  return String(text ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[·•]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

const clean = (text) =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();

const list = (value) => (Array.isArray(value) ? value : []);

/**
 * Arrivals at a bus stop, soonest first; the ones already gone (an answer a
 * minute old) are dropped.
 * @param {object} body answer of itransit/bus/parades/{code}
 * @param {string} code the stop
 * @param {number} now ms
 */
export function parseBusArrivals(body, code, now) {
  const arrivals = [];
  for (const stop of list(body?.parades)) {
    if (String(stop?.codi_parada ?? '').trim() !== code) {
      continue;
    }
    for (const route of list(stop.linies_trajectes)) {
      const line = clean(route?.nom_linia) || clean(route?.codi_linia) || '?';
      const destination = clean(route?.desti_trajecte) || '?';
      const trip = clean(route?.codi_trajecte) || `${line}|${destination}`;
      for (const bus of list(route.propers_busos)) {
        const expected = Number(bus?.temps_arribada);
        if (!Number.isFinite(expected) || expected <= 0) {
          continue;
        }
        // The vehicle when TMB knows it; else the minute announced.
        const vehicle =
          bus.id_bus !== undefined && bus.id_bus !== null
            ? `bus${bus.id_bus}`
            : `t${Math.round(expected / 60000)}`;
        arrivals.push({
          key: `bus|${trip}|${vehicle}`,
          mode: 'bus',
          line,
          destination,
          expected,
        });
      }
    }
  }
  return finish(arrivals, now);
}

/**
 * Arrivals at metro stations (one code per line), soonest first.
 * @param {object} body answer of itransit/metro/estacions
 * @param {string[]} codes the station codes of the watch
 * @param {number} now ms
 */
export function parseMetroArrivals(body, codes, now) {
  const wanted = new Set(codes.map(String));
  const arrivals = [];
  for (const metroLine of list(body?.linies)) {
    for (const station of list(metroLine?.estacions)) {
      if (!wanted.has(String(station?.codi_estacio ?? '').trim())) {
        continue;
      }
      for (const route of list(station.linies_trajectes)) {
        const line = clean(route?.nom_linia) || clean(metroLine.nom_linia) || '?';
        const destination = clean(route?.desti_trajecte) || '?';
        for (const train of list(route.propers_trens)) {
          const expected = Number(train?.temps_arribada);
          if (!Number.isFinite(expected) || expected <= 0) {
            continue;
          }
          const service = clean(train.codi_servei) || `t${Math.round(expected / 60000)}`;
          arrivals.push({
            key: `metro|${line}|${station.codi_estacio}|${station.codi_via ?? ''}|${service}`,
            mode: 'metro',
            line,
            destination,
            expected,
          });
        }
      }
    }
  }
  return finish(arrivals, now);
}

function finish(arrivals, now) {
  const seen = new Set();
  return arrivals
    .filter((arrival) => {
      if (arrival.expected < now - 60000 || seen.has(arrival.key)) {
        return false;
      }
      seen.add(arrival.key);
      return true;
    })
    .map((arrival) => ({ ...arrival, minutes: minutesTo(arrival.expected, now) }))
    .sort((a, b) => a.expected - b.expected);
}

/** Whole minutes to wait, as the TMB boards round them (down, never below 0). */
export const minutesTo = (expected, now) => Math.max(0, Math.floor((expected - now) / 60000));

/** An arrival matches a typed line: "V15", "v15", "L1", "h12". */
export const lineMatches = (arrival, text) => {
  const wanted = fold(text);
  return wanted !== '' && fold(arrival.line) === wanted;
};

/**
 * The arrivals a watch keeps: its lines and its direction (part of the
 * destination, accents and case ignored).
 * @param {object[]} arrivals
 * @param {{ lines?: string[], direction?: string }} watch
 */
export function applyFilters(arrivals, watch) {
  const lines = watch.lines ?? [];
  const direction = fold(watch.direction);
  return arrivals.filter(
    (arrival) =>
      (lines.length === 0 || lines.some((line) => lineMatches(arrival, line))) &&
      (!direction || fold(arrival.destination).includes(direction)),
  );
}

/**
 * The arrivals of an earlier read, as of `now`: minutes counted again from
 * the predicted time, the ones gone dropped. A board read minutes ago never
 * shows a frozen countdown.
 */
export const aged = (arrivals, now) =>
  arrivals
    .filter((arrival) => arrival.expected >= now - 60000)
    .map((arrival) => ({ ...arrival, minutes: minutesTo(arrival.expected, now) }));

/** The distinct lines of a list of arrivals, in natural order. */
export const linesOf = (arrivals) =>
  [...new Set(arrivals.map((arrival) => arrival.line))].sort((a, b) =>
    a.localeCompare(b, 'ca', { numeric: true }),
  );

const clockFormat = new Map();

/** "07:45" in the time zone of the container (TZ, set by Gladys). */
export function clockTime(ms) {
  const zone = process.env.TZ || undefined;
  if (!clockFormat.has(zone)) {
    clockFormat.set(
      zone,
      new Intl.DateTimeFormat('en-GB', {
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
        timeZone: zone,
      }),
    );
  }
  return clockFormat.get(zone).format(new Date(ms));
}
