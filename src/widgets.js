// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+).
//
// - arrivals: the board of one watched stop — a status row per arrival
//   ("V15 → Barceloneta" / "4 min · 09:58"), green when it is arriving (a
//   minute or less), blue otherwise; the heading is the device name given in
//   Gladys, the caption the legend (hidden by a setting).
//
// Budget of the core: 8 components, 2 texts, a status of 10 rows at most.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { clockTime } from './arrivals.js';
import { clip, watchName } from './devices.js';
import { TEXT, say } from './messages.js';

export const MAX_ROWS = 8;
const MAX_LABEL = 40;

const t = (language, key, params) => say(TEXT, language, key, params);

/** "4 min · 09:58": 40 characters at most. */
export function arrivalValue(arrival) {
  return clip(`${arrival.minutes} min · ${clockTime(arrival.expected)}`, 40);
}

export const arrivalColor = (arrival) =>
  arrival.minutes <= 1 ? WIDGET_COLORS.SUCCESS : WIDGET_COLORS.INFO;

// A boolean setting left untouched is absent: shown by default.
const shown = (value) => value !== false && value !== 'false';

async function arrivalsContent(service, { settings, language }) {
  const ttl = Math.max(30, Math.min(service.config.refreshSeconds, 60));
  if (!settings?.stop) {
    return { ttl_seconds: ttl, components: [{ type: 'text', text: t(language, 'pickStop') }] };
  }
  const found = await service.boardOf(settings.stop);
  if (!found) {
    return { ttl_seconds: ttl, components: [{ type: 'text', text: t(language, 'gone') }] };
  }
  const { watch } = found;
  // The name the user gave the device in Gladys, else the name of the watch.
  const device = (service.gladys.devices ?? []).find((d) => d.external_id === settings.stop);
  const components = [
    {
      type: 'text',
      variant: 'heading',
      text: clip(device?.name || watchName(watch, language), 40),
    },
  ];
  if (!found.arrivals) {
    components.push({ type: 'text', variant: 'body', text: t(language, 'loading') });
    return { ttl_seconds: ttl, components };
  }
  const rows = found.arrivals.slice(0, MAX_ROWS);
  if (rows.length === 0) {
    components.push({ type: 'text', variant: 'caption', text: t(language, 'noArrival') });
    return { ttl_seconds: ttl, components };
  }
  if (shown(settings.show_legend)) {
    components.push({ type: 'text', variant: 'caption', text: t(language, 'legend') });
  }
  components.push({
    type: 'status',
    items: rows.map((arrival) => ({
      label: clip(`${arrival.line} → ${arrival.destination}`, MAX_LABEL),
      value: arrivalValue(arrival),
      color: arrivalColor(arrival),
    })),
  });
  return { ttl_seconds: ttl, components };
}

export const WIDGETS = {
  arrivals: { get: arrivalsContent },
};
