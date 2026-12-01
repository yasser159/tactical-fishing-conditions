#!/usr/bin/env node
// Writes buoys.json and temps.json into a folder.
//   node src/cli.js out
// Each file is written only when its own sources were read; one failing leaves the other, and whatever copy of its
// own file is already in the folder. Exits 1 when anything failed, so the run shows red.

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { FEED, buoyBook, buoyFolders, dayFolder, enoughRead, latestReport, parseReport } from './buoys.js'
import { BATCH, NDBC_URL, STATIONS_URL, gaugeQuery, keepLastGood, parseGaugeCsv, parseNdbc, realTimeGauges, tempBook } from './temps.js'

const TIMEOUT_MS = 20_000
const AT_ONCE = 4
const DAY_MS = 86_400_000
const log = (event, fields = {}) => console.log(JSON.stringify({ time: new Date().toISOString(), event, ...fields }))

/** The body of a page, or null when the server says it is not there. Anything else is thrown. */
async function page(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'User-Agent': 'water-conditions-job' } })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).host}`)
  return response.text()
}

async function mustRead(url) {
  const body = await page(url)
  if (body === null) throw new Error(`HTTP 404 from ${new URL(url).host}`)
  return body
}

const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, index) => list.slice(index * size, (index + 1) * size))

/** The newest reading from one buoy: today's folder, or yesterday's just after midnight UTC. */
async function readBuoy(folder, days) {
  for (const day of days) {
    const listing = await page(`${FEED}/${day}/${folder}/`)
    const file = listing ? latestReport(listing) : null
    if (!file) continue
    const xml = await page(`${FEED}/${day}/${folder}/${file}`)
    const reading = xml ? parseReport(xml) : null
    if (reading) return reading
  }
  return null
}

async function readBuoys(now) {
  const days = [dayFolder(now), dayFolder(now - DAY_MS)]
  const listings = await Promise.all(days.map((day) => page(`${FEED}/${day}/`)))
  const folders = [...new Set(listings.flatMap((listing) => (listing ? buoyFolders(listing) : [])))].sort()
  const buoys = []
  for (const batch of chunks(folders, AT_ONCE)) {
    const results = await Promise.allSettled(batch.map((folder) => readBuoy(folder, days)))
    results.forEach((result, index) => {
      if (result.status === 'fulfilled' && result.value) buoys.push(result.value)
      else log('buoys.skipped', { folder: batch[index], why: result.status === 'rejected' ? String(result.reason) : 'no usable report' })
    })
  }
  if (!enoughRead(buoys.length, folders.length)) throw new Error(`only ${buoys.length} of ${folders.length} buoys could be read`)
  return buoys
}

async function readGauges(now) {
  const gauges = realTimeGauges(JSON.parse(await mustRead(STATIONS_URL)))
  const stations = []
  for (const batch of chunks(gauges, BATCH)) {
    const latest = parseGaugeCsv(await mustRead(gaugeQuery(batch.map((gauge) => gauge.id), now)))
    stations.push(...batch.filter((gauge) => latest[gauge.id]).map((gauge) => ({ ...gauge, ...latest[gauge.id] })))
  }
  if (!stations.length) throw new Error('no gauge reported a water temperature')
  return stations
}

const out = process.argv[2]
if (!out) {
  console.error('usage: node src/cli.js <output folder>')
  process.exit(2)
}
const now = Date.now()
const builtAt = new Date(now).toISOString()
const { version } = JSON.parse(await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '../package.json'), 'utf8'))
await mkdir(out, { recursive: true })

let failed = false
const settle = async (what, work) => {
  try {
    return await work()
  } catch (error) {
    failed = true
    log('source.failed', { what, why: String(error) })
    return null
  }
}
const write = async (file, book, count) => {
  await writeFile(path.join(out, file), JSON.stringify(book))
  log('file.written', { file, version, count })
}

const [buoys, gauges, ndbc] = await Promise.all([
  settle('buoys', () => readBuoys(now)),
  settle('gauges', () => readGauges(now)),
  settle('ndbc', async () => parseNdbc(await mustRead(NDBC_URL))),
])
if (buoys) await write('buoys.json', buoyBook({ builtAt, version, buoys }), buoys.length)
// What can't be read keeps its last good readings; they carry their own time, so the apps drop them once old.
if (gauges || ndbc) {
  const before = await readFile(path.join(out, 'temps.json'), 'utf8').then((text) => JSON.parse(text).stations, () => [])
  const stations = keepLastGood({ gauges, ndbc, before })
  await write('temps.json', tempBook({ builtAt, version, stations }), stations.length)
}
if (failed) process.exitCode = 1
