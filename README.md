# TMB Barcelona for Gladys Assistant

Next buses and metro trains of your Barcelona stops in [Gladys Assistant](https://gladysassistant.com),
in real time, from the official API of TMB (Transports Metropolitans de Barcelona).

**Developed without TMB credentials: feedback welcome.** The integration was tested against a
faithful fake server (answer shapes captured on the real API, real stops, stations and lines), not
against the live API.

## What it does

- A device per watched bus stop or metro station, optionally filtered by lines and direction: next
  and following arrival (minutes), line and destination of the next one.
- A "Next arrivals" dashboard widget.
- An "Arrival soon" scene trigger (1 to 20 minutes), limited to a stop and a line.
- A scene action reading the next arrivals, with a sentence ready for a message or a speaker.
- Texts and documentation in English, French, German and Spanish.

## Requirements

- Gladys Assistant 5.3.0 or later, with internet access.
- A free `app_id` and `app_key`: register on the [TMB developer portal](https://developer.tmb.cat)
  and create an application.

## Installation

1. In Gladys, open **Integrations → Install from GitHub**.
2. Paste `https://github.com/guim31/gladys-tmb-barcelona` and install.
3. In the **Configuration** tab, paste your `app_id` and `app_key`, then use **Find a stop** and
   **Add a stop**, and create the device in the **Discover** tab.

The full guide is in [`docs/en.md`](docs/en.md) ([fr](docs/fr.md), [de](docs/de.md),
[es](docs/es.md)).

## How it works

- `itransit/bus/parades/{code}` is read for each distinct watched bus stop, and
  `itransit/metro/estacions` once for every watched metro station, only for the devices created in
  Gladys, every 2 minutes by default (1 to 10).
- Between two reads, a 30-second tick ages the board: the countdowns and the trigger follow the
  predicted times without any request.
- With nothing announced at any watched stop (the night), one read every 15 minutes. A 429 pauses the
  reads 15 minutes; refused credentials stop them for an hour or until they change.
- `transit/parades` and `transit/linies/metro/…/estacions` serve the stop search (once a day). The
  credentials travel in the query string, as the API requires, and are never logged.

## Limits

- Developed without credentials and without living in Barcelona: feedback welcome.
- TMB buses and metro only (some AMB lines show at TMB stops); no Rodalies, FGC or tram.
- TMB gives predictions only: no timetable, delay, cancellation or service alert.
- Stop and destination names stay in Catalan.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests run against the SDK's fake Gladys and a fake TMB server (`test/helpers/world.js`) that
answers like the API: a 401 in text/plain for wrong credentials, a 200 with an empty `parades` for an
unknown stop, a 429 for too many requests. They never touch the network. See
[`CLAUDE.md`](CLAUDE.md) for the project rules.

## Credits

- Cover: the official TMB logo, from
  [Logo-TMB.svg](https://commons.wikimedia.org/wiki/File:Logo-TMB.svg) on Wikimedia Commons (CC0,
  Transports Metropolitans de Barcelona). The logo is a trademark of Transports Metropolitans de
  Barcelona.
- Data: [TMB](https://www.tmb.cat) open data API ([developer.tmb.cat](https://developer.tmb.cat)).
- Answer shapes of the API from the captures documented by
  [tmb-cli](https://github.com/alegoml/tmb-cli) (MIT, alegoml).
- Inspired by the Home Assistant TMB integration and by `gladys-rejseplanen` and `gladys-tfl`.

Not affiliated with Transports Metropolitans de Barcelona.

## License

Apache-2.0
