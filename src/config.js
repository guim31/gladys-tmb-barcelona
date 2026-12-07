// -----------------------------------------------------------------------------
// Integration configuration: the defaults (they mirror the `default` values of
// the manifest `config_schema`, test/manifest.test.js checks it) and the
// normalization of what Gladys sends (strings from the form).
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

// Seconds between two reads of the arrivals: one request per watched bus stop
// and one for every watched metro station together. Between two reads the
// countdowns go on from the predicted times (src/service.js).
export const REFRESH_INTERVALS = [60, 120, 180, 300, 600];

export const DEFAULT_CONFIG = {
  app_id: '',
  app_key: '',
  language: 'fr',
  refresh_interval: '120',
};

// A value pasted with spaces or quotes around it.
const credential = (value) =>
  String(value ?? '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();

/**
 * @param {Record<string, unknown>} [raw] config returned by the SDK
 * @returns {{ language: string, refreshSeconds: number, appId: string, appKey: string }}
 */
export function normalizeConfig(raw = {}) {
  const language = LANGUAGES.includes(raw?.language) ? raw.language : DEFAULT_CONFIG.language;
  const seconds = Number(raw?.refresh_interval ?? DEFAULT_CONFIG.refresh_interval);
  return {
    language,
    refreshSeconds: REFRESH_INTERVALS.includes(seconds)
      ? seconds
      : Number(DEFAULT_CONFIG.refresh_interval),
    appId: credential(raw?.app_id),
    appKey: credential(raw?.app_key),
  };
}
