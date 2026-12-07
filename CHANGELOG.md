# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-07

### Added

- A device per watched TMB bus stop or metro station of Barcelona (optionally
  filtered by lines and direction): next and following arrival in minutes,
  line and destination of the next one, in real time.
- Configuration actions to find, add and remove stops, and to show what is
  watched, the last read and the requests of the day.
- A "Next arrivals" dashboard widget, with a setting to hide the legend.
- An "Arrival soon" scene trigger (1 to 20 minutes), limited to a stop and a
  line.
- A scene action reading the next arrivals, with a sentence ready to send.
- Sparing reads: one request per bus stop, one for every metro station,
  countdowns between reads, one read every 15 minutes at night, a pause on a 429.
- Texts and documentation in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-tmb-barcelona/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-tmb-barcelona/releases/tag/v1.0.0
