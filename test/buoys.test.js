import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buoyBook, buoyFolders, buoyName, dayFolder, enoughRead, latestReport, parseReport } from '../src/buoys.js'

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
const report = fixture('halibut-bank.xml')

test('a real report becomes a reading with waves, sea temperature and wind', () => {
  const reading = parseReport(report)
  assert.equal(reading.id, '46146')
  assert.equal(reading.name, 'Halibut Bank')
  assert.equal(reading.lat, 49.34)
  assert.equal(reading.lon, -123.727)
  assert.equal(reading.at, '2026-12-01T20:05:00.000Z')
  assert.equal(reading.waveM, 0.6)
  assert.equal(reading.wavePeriodS, 3.1)
  assert.equal(reading.waveFromDeg, 264)
  assert.equal(reading.seaC, 9.1)
  assert.equal(reading.windKmh, 19)
  assert.equal(reading.gustKmh, 23)
  assert.equal(reading.windFromDeg, 258)
})

test('a value that is missing, flagged bad or impossible is left out, not passed on', () => {
  const missing = parseReport(report.replace('name="avg_sig_wave_hgt_pst20mts" uom="m" value="0.6"', 'name="avg_sig_wave_hgt_pst20mts" uom="m" value="MSNG"'))
  assert.equal(missing.waveM, null)
  assert.equal(missing.seaC, 9.1)
  const flagged = parseReport(report.replace(/(name="avg_sea_sfc_temp_pst10mts"[^>]*>\s*<[^>]*name="qa_summary"[^>]*value=")100/, '$110'))
  assert.equal(flagged.seaC, null)
  const impossible = parseReport(report.replace('name="avg_wnd_spd_pst10mts" uom="km/h" value="18.7"', 'name="avg_wnd_spd_pst10mts" uom="km/h" value="999"'))
  assert.equal(impossible.windKmh, null)
  assert.equal(impossible.gustKmh, 23)
})

test('a report with no name, no time, or nothing useful is no reading', () => {
  assert.equal(parseReport(report.replace('value="HALIBUT BANK"', 'value="MSNG"')), null)
  assert.equal(parseReport(report.replace('value="2026-12-01T20:05:00.000Z"', 'value=""')), null)
  const empty = ['avg_sig_wave_hgt_pst20mts', 'avg_sea_sfc_temp_pst10mts', 'avg_wnd_spd_pst10mts']
    .reduce((xml, name) => xml.replace(new RegExp(`(name="${name}"[^>]*value=")[^"]*`), '$1MSNG'), report)
  assert.equal(parseReport(empty), null)
  assert.equal(parseReport('<html>not found</html>'), null)
})

test('the day listing gives the Pacific buoys only', () => {
  const folders = buoyFolders(fixture('day-folder.html'))
  assert.ok(folders.includes('4600146'))
  assert.ok(folders.length >= 10)
  assert.ok(folders.every((folder) => folder.startsWith('46')))
})

test('the newest report in a buoy folder is the last by time', () => {
  assert.match(latestReport(fixture('buoy-folder.html')), /^2026-12-01-\d{4}-4600146-AUTO-swob\.xml$/)
  assert.equal(latestReport('<a href="2026-12-01-0905-4600146-AUTO-swob.xml">x</a><a href="2026-12-01-1005-4600146-AUTO-swob.xml">x</a><a href="2026-12-01-0805-4600146-AUTO-swob.xml">x</a>'), '2026-12-01-1005-4600146-AUTO-swob.xml')
  assert.equal(latestReport('<html>empty</html>'), null)
})

test('names, day folders and the book', () => {
  assert.equal(buoyName('ENTRANCE TO ENGLISH BAY'), 'Entrance to English Bay')
  assert.equal(dayFolder(Date.parse('2026-12-01T23:59:00Z')), '20261201')
  const book = buoyBook({ builtAt: '2026-12-01T20:20:00.000Z', version: '0.1.0', buoys: [{ id: '46206' }, { id: '46146' }] })
  assert.deepEqual(book.buoys.map((buoy) => buoy.id), ['46146', '46206'])
  assert.match(book.attribution, /Environment and Climate Change Canada/)
  assert.match(book.licenceUrl, /^https:/)
})

test('a run that read fewer than half the buoys publishes nothing', () => {
  assert.equal(enoughRead(17, 17), true)
  assert.equal(enoughRead(9, 17), true)
  assert.equal(enoughRead(8, 17), false)
  assert.equal(enoughRead(0, 0), false)
})
