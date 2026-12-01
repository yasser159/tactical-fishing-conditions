// Moored buoy reports off the BC coast (Environment and Climate Change Canada) into the small file the apps read.
// The reports are hourly XML files on a server browsers may not read, which is why this job exists. Pure
// functions only: cli.js does the fetching and writing.

export const FEED = 'https://dd.weather.gc.ca/today/observations/swob-ml/marine/moored-buoys'
export const ATTRIBUTION = 'Data Source: Environment and Climate Change Canada'
export const LICENCE_URL = 'https://eccc-msc.github.io/open-data/licence/readme_en/'
/** Pacific buoys carry World Meteorological Organization ids starting 46; the folder name puts 00 after it. */
const PACIFIC_BUOY = /href="(46\d{5})\/"/g
const REPORT = /href="([\d-]+-\d{7}-AUTO-swob\.xml)"/g
/** The quality summary beside each value: 100 is good, -1 not assessed; anything from 0 to 99 is doubtful or bad. */
const QA_GOOD = 100
const QA_NOT_ASSESSED = -1

/** What a buoy can honestly report; a value outside its range is an instrument fault, not weather. */
const FIELDS = {
  waveM: { element: 'avg_sig_wave_hgt_pst20mts', min: 0, max: 30, digits: 1 },
  wavePeriodS: { element: 'avg_wave_pd_pst20mts', min: 0.5, max: 30, digits: 1 },
  waveFromDeg: { element: 'avg_wave_dir_pst20mts', min: 0, max: 360, digits: 0 },
  seaC: { element: 'avg_sea_sfc_temp_pst10mts', min: -2, max: 30, digits: 1 },
  windKmh: { element: 'avg_wnd_spd_pst10mts', min: 0, max: 250, digits: 0 },
  gustKmh: { element: 'max_wnd_spd_pst10mts', min: 0, max: 300, digits: 0 },
  windFromDeg: { element: 'avg_wnd_dir_pst10mts', min: 0, max: 360, digits: 0 },
}
/** A report with none of these says nothing an angler can use. */
const USEFUL = ['waveM', 'seaC', 'windKmh']

/** "20261201" for the UTC day of `time`: the feed keeps one folder per day. */
export function dayFolder(time) {
  return new Date(time).toISOString().slice(0, 10).replaceAll('-', '')
}

/** The Pacific buoy folders in a day's listing, in order. */
export function buoyFolders(listing) {
  return [...new Set([...listing.matchAll(PACIFIC_BUOY)].map(([, id]) => id))].sort()
}

/** The newest report in a buoy's folder listing (file names start with their time), or null when it has none. */
export function latestReport(listing) {
  return [...listing.matchAll(REPORT)].map(([, file]) => file).sort().at(-1) ?? null
}

/** One element's value and quality summary from a report; null when the element is absent. */
function element(xml, name) {
  const found = new RegExp(`<(?:[\\w-]+:)?element\\b[^>]*\\bname="${name}"[^>]*\\bvalue="([^"]*)"[^>]*>(?:\\s*<(?:[\\w-]+:)?qualifier\\b[^>]*\\bname="qa_summary"[^>]*\\bvalue="([^"]*)")?`).exec(xml)
  return found ? { value: found[1], qa: found[2] === undefined ? QA_NOT_ASSESSED : Number(found[2]) } : null
}

function measured(xml, { element: name, min, max, digits }) {
  const found = element(xml, name)
  if (!found || found.value.trim() === '' || (found.qa !== QA_GOOD && found.qa !== QA_NOT_ASSESSED)) return null
  const value = Number(found.value)
  if (!Number.isFinite(value) || value < min || value > max) return null
  const scale = 10 ** digits
  return Math.round(value * scale) / scale
}

/** "HALIBUT BANK" reads better as "Halibut Bank"; "ENTRANCE TO ENGLISH BAY" as "Entrance to English Bay". */
export function buoyName(name) {
  const small = new Set(['to', 'of', 'the', 'and', 'at'])
  return name.trim().toLowerCase().split(/\s+/).map((word, index) => (index > 0 && small.has(word) ? word : word.charAt(0).toUpperCase() + word.slice(1))).join(' ')
}

/** One report as a reading; null when it has no name, place or time, or nothing an angler can use. */
export function parseReport(xml) {
  const text = (name) => element(xml, name)?.value.trim() ?? ''
  const id = text('wmo_synop_id')
  const name = text('stn_nam')
  const lat = Number(text('lat') || NaN)
  const lon = Number(text('long') || NaN)
  const at = Date.parse(text('date_tm'))
  if (!/^\d{5}$/.test(id) || !name || name === 'MSNG' || !(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180) || !Number.isFinite(at)) return null
  const values = Object.fromEntries(Object.entries(FIELDS).map(([field, spec]) => [field, measured(xml, spec)]))
  if (USEFUL.every((field) => values[field] === null)) return null
  return { id, name: buoyName(name), lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4, at: new Date(at).toISOString(), ...values }
}

/** The file the apps read. */
export function buoyBook({ builtAt, version, buoys }) {
  return { builtAt, version, source: FEED, attribution: ATTRIBUTION, licenceUrl: LICENCE_URL, buoys: [...buoys].sort((a, b) => a.id.localeCompare(b.id)) }
}

/** Fewer than half the listed buoys read means the server is struggling, not that the buoys are down: such a run
 *  must not replace a good file. */
export function enoughRead(read, listed) {
  return read > 0 && read >= listed / 2
}
