#!/usr/bin/env node
// Reads the newest report from every Pacific moored buoy and writes them as one small JSON file.
//   node src/cli.js out/buoys.json
// Exits 1, writing nothing, when fewer than half the buoys could be read: the file already published is then left
// alone and the apps stop showing it once its readings are old.

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { FEED, buoyBook, buoyFolders, dayFolder, enoughRead, latestReport, parseReport } from './buoys.js'

const TIMEOUT_MS = 20_000
const AT_ONCE = 4
const DAY_MS = 86_400_000
const log = (event, fields = {}) => console.log(JSON.stringify({ time: new Date().toISOString(), event, ...fields }))

/** The body of a page, or null when the server says it is not there. Anything else is thrown. */
async function page(url) {
  const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { 'User-Agent': 'buoy-readings-job' } })
  if (response.status === 404) return null
  if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`)
  return response.text()
}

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

const out = process.argv[2]
if (!out) {
  console.error('usage: node src/cli.js <output file>')
  process.exit(2)
}
const now = Date.now()
const days = [dayFolder(now), dayFolder(now - DAY_MS)]
const listings = await Promise.all(days.map((day) => page(`${FEED}/${day}/`)))
const folders = [...new Set(listings.flatMap((listing) => (listing ? buoyFolders(listing) : [])))].sort()
log('buoys.listed', { days, folders: folders.length })

const buoys = []
const failed = []
for (let start = 0; start < folders.length; start += AT_ONCE) {
  const batch = folders.slice(start, start + AT_ONCE)
  const results = await Promise.allSettled(batch.map((folder) => readBuoy(folder, days)))
  results.forEach((result, index) => {
    if (result.status === 'fulfilled' && result.value) buoys.push(result.value)
    else failed.push({ folder: batch[index], why: result.status === 'rejected' ? String(result.reason) : 'no usable report' })
  })
}
for (const { folder, why } of failed) log('buoys.skipped', { folder, why })
if (!enoughRead(buoys.length, folders.length)) {
  log('buoys.failed', { why: 'too few buoys could be read', read: buoys.length, listed: folders.length })
  process.exit(1)
}

const { version } = JSON.parse(await readFile(path.join(path.dirname(fileURLToPath(import.meta.url)), '../package.json'), 'utf8'))
const book = buoyBook({ builtAt: new Date(now).toISOString(), version, buoys })
await mkdir(path.dirname(path.resolve(out)), { recursive: true })
await writeFile(out, JSON.stringify(book))
log('buoys.done', { out, version, buoys: buoys.length, skipped: failed.length, newest: buoys.map((buoy) => buoy.at).sort().at(-1) })
