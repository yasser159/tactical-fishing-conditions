// Measured water temperatures into the file the apps read. Pure functions only: cli.js does the fetching.
//   - Water Survey of Canada real-time gauges in BC, parameter 5 (water temperature): rivers and a few lakes.
//     Provisional. Distributing them is allowed with credit; the terms only bar reselling the raw data.
//   - NOAA NDBC buoys off the BC coast (WTMP), for the American ones the Canadian feed does not carry.

export const STATIONS_URL = 'https://api.weather.gc.ca/collections/hydrometric-stations/items?f=json&PROV_TERR_STATE_LOC=BC&limit=5000&properties=STATION_NUMBER,STATION_NAME,REAL_TIME'
export const GAUGE_URL = 'https://wateroffice.ec.gc.ca/services/real_time_data/csv/inline'
export const NDBC_URL = 'https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt'
export const ATTRIBUTION = 'Environment and Climate Change Canada (Water Survey of Canada, provisional) and NOAA National Data Buoy Center'
export const LICENCE_URL = 'https://wateroffice.ec.gc.ca/disclaimer_info_e.html'
const WATER_TEMPERATURE = 5
export const BATCH = 40
const LOOK_BACK_HOURS = 6
const HOUR_MS = 3_600_000
/** BC's coast and offshore waters. */
const BUOY_BOX = { minLat: 47.5, maxLat: 56, minLon: -140, maxLon: -122 }
const PLAUSIBLE_C = { min: -1, max: 35 }
const plausible = (value) => Number.isFinite(value) && value >= PLAUSIBLE_C.min && value <= PLAUSIBLE_C.max
const round = (value, digits) => Math.round(value * 10 ** digits) / 10 ** digits

/** "OKANAGAN LAKE AT KELOWNA" is a lake gauge; "COWICHAN RIVER AT LAKE COWICHAN" is a river gauge. */
export function gaugeKind(name) {
  const water = name.split(/ (?:AT|NEAR|ABOVE|BELOW|BETWEEN|AND) /)[0]
  return /(?:LAKE|RESERVOIR)$/.test(water.trim()) ? 'lake' : 'river'
}

const stamp = (time) => new Date(time).toISOString().slice(0, 19).replace('T', ' ')

/** Where to ask for the last hours of water temperature at these gauges. */
export function gaugeQuery(ids, now) {
  const query = new URLSearchParams([
    ...ids.map((id) => ['stations[]', id]), ['parameters[]', String(WATER_TEMPERATURE)],
    ['start_date', stamp(now - LOOK_BACK_HOURS * HOUR_MS)], ['end_date', stamp(now)],
  ])
  return `${GAUGE_URL}?${query}`
}

/** Latest plausible reading per station from the gauge CSV: { id: { tempC, at } }. */
export function parseGaugeCsv(csv) {
  const latest = {}
  for (const line of csv.split('\n').slice(1)) {
    const [id, date, parameter, value] = line.split(',')
    const tempC = Number(value)
    const at = Date.parse(date)
    if (!id || Number(parameter) !== WATER_TEMPERATURE || value === '' || !plausible(tempC) || !Number.isFinite(at)) continue
    if (!latest[id.trim()] || at > latest[id.trim()].at) latest[id.trim()] = { tempC: round(tempC, 1), at }
  }
  return latest
}

/** The real-time gauges in the station list: { id, name, kind, lat, lon }. */
export function realTimeGauges(json) {
  return (json?.features ?? []).flatMap((feature) => {
    const { STATION_NUMBER: id, STATION_NAME: name, REAL_TIME: live } = feature.properties ?? {}
    const [lon, lat] = feature.geometry?.coordinates ?? []
    return live === 1 && id && name && Number.isFinite(lat) && Number.isFinite(lon) ? [{ id, name, kind: gaugeKind(name), lat: round(lat, 4), lon: round(lon, 4) }] : []
  })
}

/** Buoys inside the box with a water temperature, from NDBC's fixed-column latest observations. */
export function parseNdbc(text, box = BUOY_BOX) {
  const stations = []
  for (const line of text.split('\n')) {
    if (line.startsWith('#') || !line.trim()) continue
    const [id, lat, lon, year, month, day, hour, minute, , , , , , , , , , , water] = line.trim().split(/\s+/)
    const tempC = Number(water)
    const position = { lat: Number(lat), lon: Number(lon) }
    if (water === 'MM' || !plausible(tempC)) continue
    if (!(position.lat >= box.minLat && position.lat <= box.maxLat && position.lon >= box.minLon && position.lon <= box.maxLon)) continue
    stations.push({ id: `ndbc-${id}`, name: `Buoy ${id}`, kind: 'buoy', ...position, tempC, at: Date.UTC(+year, +month - 1, +day, +hour, +minute) })
  }
  return stations
}

const isNdbc = (station) => String(station?.id).startsWith('ndbc-')

/** This run's stations; a source that could not be read (null) keeps the ones it published before. */
export function keepLastGood({ gauges, ndbc, before }) {
  return [...(gauges ?? before.filter((station) => !isNdbc(station))), ...(ndbc ?? before.filter(isNdbc))]
}

/** The file the apps read. */
export function tempBook({ builtAt, version, stations }) {
  return { builtAt, version, attribution: ATTRIBUTION, licenceUrl: LICENCE_URL, stations: [...stations].sort((a, b) => a.id.localeCompare(b.id)) }
}
