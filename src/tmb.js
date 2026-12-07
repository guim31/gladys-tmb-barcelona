// -----------------------------------------------------------------------------
// The official TMB API (Transports Metropolitans de Barcelona,
// https://developer.tmb.cat). A free `app_id` and `app_key` pair, from an
// application created on the developer portal, travels in the query string of
// every request: a URL is never logged nor put in an error message, errors
// name the host only.
//
// - itransit/bus/parades/{code}: the next buses of one bus stop, per route;
// - itransit/metro/estacions?estacions=126,326: the next trains of metro
//   stations (one code per line and station), grouped by line;
// - transit/parades: every TMB bus stop (GeoJSON, about 2.7 MB), for the
//   stop search only;
// - transit/linies/metro and transit/linies/metro/{line}/estacions: the
//   metro lines and their stations, for the station search only.
//
// TMB publishes no quota; a 429 is handled anyway (src/service.js pauses).
// Answers seen (tmb-cli captures, October 2026): a wrong or missing key is a
// 401 in text/plain ("Authentication failed. Invalid credentials"), an
// unknown bus stop a 200 with an empty `parades`.
// -----------------------------------------------------------------------------

export const API_URL = 'https://api.tmb.cat/v1';
const HOST = 'api.tmb.cat';
const TIMEOUT_MS = 15000;
// The static network is larger: more time.
const STATIC_TIMEOUT_MS = 45000;

// Bus stop codes ("1103", "0001" kept as typed by TMB) and metro station codes.
export const STOP_CODE = /^\d{1,6}$/;
// A metro station group (CODI_GRUP_ESTACIO, e.g. 6660126 for Catalunya).
export const GROUP_CODE = /^\d{1,9}$/;

export class TmbError extends Error {
  /**
   * @param {string} message
   * @param {object} [details]
   * @param {number} [details.status] HTTP status
   * @param {string} [details.kind] 'key' (credentials refused), 'quota'
   */
  constructor(message, { status, kind } = {}) {
    super(message);
    this.status = status;
    this.kind = kind;
  }
}

/** " 1103 " → "1103"; anything else → null. */
export function parseStopCode(text) {
  const value = String(text ?? '').trim();
  return STOP_CODE.test(value) ? value : null;
}

function kindOf(status) {
  if (status === 401 || status === 403) {
    return 'key';
  }
  if (status === 429) {
    return 'quota';
  }
  return undefined;
}

const HINTS = { key: ' (credentials refused)', quota: ' (too many requests)' };

/** The `properties` of the features of a GeoJSON answer. */
export const featureProperties = (body) =>
  (Array.isArray(body?.features) ? body.features : [])
    .map((feature) => feature?.properties)
    .filter((properties) => properties && typeof properties === 'object');

export class Tmb {
  /**
   * @param {object} [options]
   * @param {typeof fetch} [options.fetch]
   * @param {() => { appId: string, appKey: string }} [options.credentials] read at each request
   */
  constructor({
    fetch: fetchImpl = globalThis.fetch,
    credentials = () => ({ appId: '', appKey: '' }),
  } = {}) {
    this.fetch = fetchImpl;
    this.credentials = credentials;
    // Requests sent (counted for the "status" action).
    this.onRequest = () => {};
  }

  async get(path, params = {}, timeout = TIMEOUT_MS) {
    const { appId, appKey } = this.credentials();
    if (!appId || !appKey) {
      throw new TmbError(`${HOST}: no credentials`, { kind: 'key' });
    }
    const url = new URL(`${API_URL}/${path}`);
    for (const [name, value] of Object.entries(params)) {
      url.searchParams.set(name, String(value));
    }
    url.searchParams.set('app_id', appId);
    url.searchParams.set('app_key', appKey);
    this.onRequest();
    let response;
    try {
      response = await this.fetch(url.toString(), {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(timeout),
      });
    } catch (err) {
      throw new TmbError(`${HOST}: ${err.name === 'TimeoutError' ? 'timeout' : 'unreachable'}`);
    }
    if (!response.ok) {
      // The body is text/plain ("Authentication failed. ..."): not read.
      await response.body?.cancel?.().catch(() => {});
      const kind = kindOf(response.status);
      throw new TmbError(`${HOST}: HTTP ${response.status}${HINTS[kind] ?? ''}`, {
        status: response.status,
        kind,
      });
    }
    const body = await response.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      throw new TmbError(`${HOST}: invalid JSON`);
    }
    return body;
  }

  /** The raw real-time answer of a bus stop: { timestamp, parades }. */
  busArrivals(code) {
    const stop = parseStopCode(code);
    if (!stop) {
      return Promise.reject(new TmbError(`${HOST}: invalid stop`));
    }
    return this.get(`itransit/bus/parades/${encodeURIComponent(stop)}`);
  }

  /** The raw real-time answer of metro stations: { timestamp, linies }. */
  metroArrivals(codes) {
    const list = [...new Set(codes.map(parseStopCode).filter(Boolean))];
    if (list.length === 0) {
      return Promise.reject(new TmbError(`${HOST}: no station`));
    }
    return this.get('itransit/metro/estacions', { estacions: list.join(',') });
  }

  /** Every TMB bus stop: [{ code, name, town }]. */
  async busStops() {
    const body = await this.get('transit/parades', {}, STATIC_TIMEOUT_MS);
    return featureProperties(body)
      .filter((p) => parseStopCode(p.CODI_PARADA) !== null && p.NOM_PARADA)
      .map((p) => ({
        code: String(p.CODI_PARADA).trim(),
        name: String(p.NOM_PARADA).replace(/\s+/g, ' ').trim(),
        town: String(p.NOM_POBLACIO ?? '').trim(),
      }));
  }

  /**
   * Every metro station, grouped as people know them: [{ group, name, lines:
   * [{ code, name }], codes }]. One request for the lines, one per line.
   */
  async metroStations() {
    const lines = featureProperties(
      await this.get('transit/linies/metro', {}, STATIC_TIMEOUT_MS),
    ).filter((p) => p.CODI_LINIA !== undefined && p.NOM_LINIA);
    const groups = new Map();
    for (const line of lines) {
      const stations = featureProperties(
        await this.get(
          `transit/linies/metro/${encodeURIComponent(String(line.CODI_LINIA))}/estacions`,
          {},
          STATIC_TIMEOUT_MS,
        ),
      );
      for (const p of stations) {
        const code = parseStopCode(p.CODI_ESTACIO);
        if (code === null || !p.NOM_ESTACIO) {
          continue;
        }
        // An interchange: one code per line, tied by the group code.
        const group = String(p.CODI_GRUP_ESTACIO ?? `0${code}`).trim();
        if (!groups.has(group)) {
          groups.set(group, {
            group,
            name: String(p.NOM_ESTACIO).replace(/\s+/g, ' ').trim(),
            lines: [],
            codes: [],
          });
        }
        const entry = groups.get(group);
        const lineName = String(p.NOM_LINIA ?? line.NOM_LINIA).trim();
        if (!entry.codes.includes(code)) {
          entry.codes.push(code);
          entry.lines.push({ code, name: lineName });
        }
      }
    }
    return [...groups.values()];
  }
}
