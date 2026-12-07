# TMB Barcelona

Next buses and metro trains of your Barcelona stops in Gladys, in real time: minutes to wait, line and
destination, a dashboard widget, an "arrival soon" scene trigger and a sentence ready for your speaker.

The data comes from **TMB** (Transports Metropolitans de Barcelona) through its official API
(`api.tmb.cat`, iBus and iMetro real time). It needs a **free `app_id` and `app_key`**, given when you
create an application on the TMB developer portal. This integration is not affiliated with TMB.

**Developed without TMB credentials: feedback welcome.** It was tested against a faithful fake server
(answer shapes captured on the real API, real stops, stations and lines), not against the live API.

## What you get

- **A device per watched stop**, a bus stop or a metro station, optionally filtered by lines and
  direction: next arrival and following arrival (minutes), and the line and destination of the next
  one (text).
- **A dashboard widget** with the next eight arrivals of a stop.
- **A scene trigger**: arrival soon, in the chosen number of minutes.
- **A scene action** that reads the next arrivals of a stop, with a sentence ready to send by message
  or speaker.

## Requirements

- Gladys Assistant 5.3.0 or later.
- A free TMB `app_id` and `app_key`, see below.
- Internet access from the Gladys host (the integration calls `api.tmb.cat`).

## Installation

1. In Gladys, open **Integrations → Install from GitHub**.
2. Paste `https://github.com/guim31/gladys-tmb-barcelona` and install.
3. Open the integration's **Configuration** tab.

## Configuration

### Getting the credentials

1. Open the [TMB developer portal](https://developer.tmb.cat) and register (free).
2. Create an application: the portal shows its **app_id** and **app_key**.
3. Paste them in **TMB app_id** and **TMB app_key** and save.

### Settings

- **Language of the texts**: language of the feature names (set when a device is created), of the
  widget and of the scene sentences. Stop and destination names stay in Catalan, as TMB writes them.
- **Refresh interval**: 1, 2 (default), 3, 5 or 10 minutes. Between two reads the countdowns go on
  from the predicted times.

### Adding a stop

1. **Find a stop**: type a name (`Catalunya`, `Diagonal`…) or a code, optionally choosing bus or
   metro. The answer lists the bus stops (`Pl Catalunya - Portal de l'Àngel · Barcelona [1103]`) and
   the metro stations with their lines (`Catalunya · L1, L3 [6660126]`).
2. **Add a stop**: choose bus stop or metro station, then type the code in brackets (or the exact name
   when it is unique). The code of a bus stop is also written on the stop itself. Optional filters:
   - **Lines**: `V15, H16` keeps only these lines, as TMB writes them (`L1`, `L9S`, `59`). For a
     metro station they are checked against the lines of the station.
   - **Direction**: `Fondo` keeps only the arrivals whose destination contains this text (accents and
     case ignored).
3. Open the **Discover** tab and add the device to Gladys.

A filter that matches no vehicle announced right now is accepted, with a note: a line may simply have
no bus on its way yet. The same stop with other filters makes another device: add Catalunya L1
towards Fondo and towards Hospital de Bellvitge to follow both directions. Up to 10 stops can be
watched.

### Removing a stop, checking the state

- **Remove a stop**: type its name as shown by the status (`Catalunya (Metro · L1)`) or its code. Its
  device stays in Gladys until you delete it.
- **Show what is watched**: the stops, whether their device exists, the last read, the pause when
  nothing is announced, the last error and the requests of the day.

## Devices

| Feature              | Type           | Content                                             |
| -------------------- | -------------- | --------------------------------------------------- |
| Next arrival         | duration (min) | minutes before the next bus or train (0 = arriving) |
| Following arrival    | duration (min) | minutes before the one after                        |
| Line and destination | text           | `V15 → Barceloneta`, `L3 → Trinitat Nova`           |

With nothing announced (at night), the countdowns show 1440 minutes and the text says so. Only the
arrivals kept by the filters count; a metro station counts both directions unless filtered.

## Dashboard widget

**Next arrivals**: choose a stop. The widget shows its next eight arrivals (line, destination,
minutes, predicted time), green when arriving within a minute. The heading is the name you gave the
device in Gladys. A setting hides the legend.

## Scene triggers

**Arrival soon**: a bus or train reaches the chosen stop in the chosen number of minutes (1 to 20).
It can be limited to a line, exactly as TMB writes it, capitals included (`V15`, `H12`, `L1`). It
fires once per arrival, when its countdown reaches the number; an arrival first seen inside the
window does not fire, and nothing is announced at the first read after a start.

Variables passed to the scene: stop, line, destination, predicted time, minutes.

## Scene actions

**Read the next arrivals**: choose a stop, optionally a line. Outputs: a sentence
(`V15 to Barceloneta at Pl Catalunya - Portal de l'Àngel: in 2 and 10 min`), the stop, the line and
destination of the next arrival, minutes to wait, minutes to the following one and the predicted
time. The sentence follows the language of the configuration.

## Scene examples

- **Leave for the bus**: trigger "Arrival soon", your stop, line `V15`, 6 min → send "Your V15 is in
  {{minutes}} min" and blink the hall light.
- **Morning briefing**: at 7:45 on weekdays, action "Read the next arrivals" → send its sentence to
  the kitchen speaker.
- **Only when it is worth running**: action "Read the next arrivals", then "Continue only if" minutes
  is less than 4 → send a notification.

## Data, refresh and quotas

TMB publishes no request quota for its free API. The integration spends requests sparingly anyway:

- only the devices created in Gladys are read: one request per distinct bus stop and read, and one
  request for every watched metro station together;
- between two reads, a tick every 30 seconds ages the board (countdowns, "arrival soon") without any
  request;
- when nothing is announced at any watched stop (the metro and most TMB buses stop around midnight),
  one read every 15 minutes; when the first arrival is more than 30 minutes away, the reads wait
  until 25 minutes before it;
- an HTTP 429 answer pauses the reads 15 minutes; refused credentials stop them for an hour or until they change;
  the widget and the scene action never trigger a read;
- finding a stop downloads the list of stops (about 2.7 MB) or of stations (one request per metro
  line) once a day; adding a stop costs one or two requests.

One bus stop read every 2 minutes from 6:00 to midnight is about 540 requests a day. Times are TMB's
predictions from the last known position of each vehicle, to the minute; TMB gives no timetable,
delay or cancellation.

## Troubleshooting

- **"Enter your TMB app_id and app_key"**: paste both values of your application in the
  configuration.
- **"TMB refuses the app_id and app_key"**: check them (no space, the whole value, the same
  application); nothing is read for an hour, or until they change.
- **"TMB answers too many requests"**: read less often or watch fewer stops; the reads resume after
  15 minutes.
- **No device in Discover**: add the stop first, with "Add a stop".
- **A stop shows nothing**: at night or on a line without a bus on its way, TMB announces nothing;
  stops served only by other AMB operators have no TMB real time.
- **A trigger does not fire**: check the line (as TMB writes it) and that the device exists in
  Gladys: only created devices are read.

## Limits

- Developed without TMB credentials and without living in Barcelona: feedback welcome.
- TMB buses and metro only: no Rodalies, FGC, tram or night buses of other operators (some AMB lines
  show at TMB stops).
- Feature names are set when the device is created.
- No service alerts: the TMB API has none for real time.
- Stop and destination names are in Catalan, as TMB writes them.

## Credits

Data: [TMB](https://www.tmb.cat) open data API ([developer.tmb.cat](https://developer.tmb.cat)).
Answer shapes from the captures documented by [tmb-cli](https://github.com/alegoml/tmb-cli) (MIT,
alegoml). Inspired by the Home Assistant TMB integration and by the `gladys-rejseplanen` and
`gladys-tfl` integrations.
