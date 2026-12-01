# tactical-fishing-conditions

Hourly readings from the moored buoys off the BC coast (wave height and period, sea temperature, wind) and water
temperatures from river and lake gauges, as small JSON files the Tactical Fishing website and phone app read.

Environment and Climate Change Canada publishes each buoy's report as an XML file every hour, on a server that
browsers are not allowed to read. This job reads the newest report from every Pacific buoy and republishes the
useful numbers where a browser can fetch them.

## buoys.json

`https://raw.githubusercontent.com/yasser159/tactical-fishing-conditions/data/buoys.json`

```json
{
  "builtAt": "2026-12-01T20:20:00.000Z",
  "version": "0.1.0",
  "source": "https://dd.weather.gc.ca/today/observations/swob-ml/marine/moored-buoys",
  "attribution": "Data Source: Environment and Climate Change Canada",
  "licenceUrl": "https://eccc-msc.github.io/open-data/licence/readme_en/",
  "buoys": [
    { "id": "46146", "name": "Halibut Bank", "lat": 49.34, "lon": -123.727, "at": "2026-12-01T20:05:00.000Z",
      "waveM": 0.6, "wavePeriodS": 3.1, "waveFromDeg": 264, "seaC": 9.1, "windKmh": 19, "gustKmh": 23, "windFromDeg": 258 }
  ]
}
```

A value is `null` when the buoy did not report it, flagged it as doubtful, or reported something impossible.
`waveM` is the significant wave height. Directions are where the waves or wind come from.

## temps.json

`https://raw.githubusercontent.com/yasser159/tactical-fishing-conditions/data/temps.json`

`{ builtAt, version, attribution, licenceUrl, stations: [{ id, name, kind, lat, lon, tempC, at }] }`: the newest water
temperature of the last six hours at every reporting river and lake gauge in BC (`kind` `river` or `lake`) and at
NOAA's buoys off the coast (`kind` `buoy`). `at` is in milliseconds. Gauge readings are provisional.

## How it runs

`.github/workflows/buoys.yml` runs at twenty past every hour (GitHub can start it late), runs the tests, reads the
sources and replaces the single commit on the `data` branch. It needs no keys or secrets. When a source can't be read
(or fewer than half the buoys can), its last good file stays, the other file is still refreshed, and the run shows
red; the apps stop showing readings once they are a few hours old.

## Run it here

```bash
npm test
```

```bash
npm run conditions
```

`bin/check` runs the tests. Node 22 or newer, no dependencies.

## Credit

- Buoys: Data Source: Environment and Climate Change Canada, under the
  [Data Servers End-use Licence](https://eccc-msc.github.io/open-data/licence/readme_en/).
- Gauges: Environment and Climate Change Canada, Water Survey of Canada
  ([terms](https://wateroffice.ec.gc.ca/disclaimer_info_e.html)): provisional; may be distributed with credit, and the
  raw data may not be resold.
- American buoys: NOAA National Data Buoy Center.

The readings are automatic and unchecked: not for navigation.
