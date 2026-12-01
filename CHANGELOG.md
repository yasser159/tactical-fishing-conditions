# Changelog

## [0.1.0] — 2026-12-01 — Hourly buoy readings

### Added
- Reads the newest report from every Pacific moored buoy (Environment and Climate Change Canada) and writes
  `buoys.json`: wave height, period and direction, sea temperature, wind, gust and wind direction.
- Values that are missing, flagged doubtful or impossible are left out as `null`.
- A GitHub workflow runs it every hour and replaces the single commit on the `data` branch. No keys or secrets.
