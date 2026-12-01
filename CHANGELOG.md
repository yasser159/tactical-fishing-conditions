# Changelog

## [0.2.0] — 2026-12-01 — Water temperatures

### Added
- `temps.json`: the latest measured water temperature at every reporting river and lake gauge in BC (Water Survey of
  Canada) and at NOAA's buoys off the coast. Moved here from the Tactical Fishing website's `npm run temps`, which
  nothing ran on a schedule.

### Changed
- `src/cli.js` takes a folder and writes both files. A source that can't be read keeps its last good file and turns
  the run red without stopping the other.

## [0.1.0] — 2026-12-01 — Hourly buoy readings

### Added
- Reads the newest report from every Pacific moored buoy (Environment and Climate Change Canada) and writes
  `buoys.json`: wave height, period and direction, sea temperature, wind, gust and wind direction.
- Values that are missing, flagged doubtful or impossible are left out as `null`.
- A GitHub workflow runs it every hour and replaces the single commit on the `data` branch. No keys or secrets.
