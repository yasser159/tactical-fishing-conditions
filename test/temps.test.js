import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gaugeKind, gaugeQuery, keepLastGood, parseGaugeCsv, parseNdbc, realTimeGauges, tempBook } from '../src/temps.js'

test('keeps the newest plausible reading of each gauge', () => {
  const csv = ' ID,Date,Parameter,Value\n08MF005,2026-11-25T16:00:00Z,5,6.16,,\n08MF005,2026-11-25T18:00:00Z,5,6.14,,\n08MF005,2026-11-25T19:00:00Z,5,,,\n08XX001,2026-11-25T18:00:00Z,5,99,,\n08XX002,2026-11-25T18:00:00Z,46,1.2,,\n'
  assert.deepEqual(parseGaugeCsv(csv), { '08MF005': { tempC: 6.1, at: Date.UTC(2026, 10, 25, 18) } })
})

test('keeps only buoys off BC with a water temperature', () => {
  const text = [
    '#STN       LAT      LON  YYYY MM DD hh mm WDIR WSPD   GST WVHT  DPD APD MWD   PRES  PTDY  ATMP  WTMP  DEWP  VIS   TIDE',
    '22101    37.24   126.02  2026 11 25 16 00 240  11.0    MM  1.0   0   MM  MM     MM    MM  12.2  14.2    MM   MM     MM',
    '46088    48.332 -123.179 2026 11 25 18 00  80  10.0  12.0  1.1   4   MM  MM 1012.5  +2.1  10.9   9.5    MM   MM     MM',
    '46999    49.340 -123.730 2026 11 25 18 00  80  10.0  12.0  1.1   4   MM  MM 1012.5  +2.1  10.9    MM    MM   MM     MM',
  ].join('\n')
  assert.deepEqual(parseNdbc(text), [{ id: 'ndbc-46088', name: 'Buoy 46088', kind: 'buoy', lat: 48.332, lon: -123.179, tempC: 9.5, at: Date.UTC(2026, 10, 25, 18) }])
})

test('a gauge is a lake gauge or a river gauge by the water it is named for', () => {
  assert.equal(gaugeKind('OKANAGAN LAKE AT KELOWNA'), 'lake')
  assert.equal(gaugeKind('COWICHAN RIVER AT LAKE COWICHAN'), 'river')
  assert.equal(gaugeKind('NECHAKO RESERVOIR AT SKINS LAKE SPILLWAY'), 'lake')
})

test('only live gauges with a place are asked for, for the last six hours', () => {
  const feature = (id, live, coordinates = [-121.45123, 49.38]) => ({ properties: { STATION_NUMBER: id, STATION_NAME: 'FRASER RIVER AT HOPE', REAL_TIME: live }, geometry: { coordinates } })
  assert.deepEqual(realTimeGauges({ features: [feature('08MF005', 1), feature('08MF006', 0), feature('08MF007', 1, [null, 1])] }),
    [{ id: '08MF005', name: 'FRASER RIVER AT HOPE', kind: 'river', lat: 49.38, lon: -121.4512 }])
  assert.deepEqual(realTimeGauges({}), [])
  const query = new URL(gaugeQuery(['08MF005', '08MF006'], Date.parse('2026-12-01T12:00:00Z'))).searchParams
  assert.deepEqual(query.getAll('stations[]'), ['08MF005', '08MF006'])
  assert.equal(query.get('parameters[]'), '5')
  assert.equal(query.get('start_date'), '2026-12-01 06:00:00')
})

test('the book carries its credit', () => {
  const book = tempBook({ builtAt: '2026-12-01T12:00:00.000Z', version: '0.2.0', stations: [{ id: 'b' }, { id: 'a' }] })
  assert.deepEqual(book.stations.map((station) => station.id), ['a', 'b'])
  assert.match(book.attribution, /Water Survey of Canada.*NOAA/)
  assert.match(book.licenceUrl, /^https:/)
})

test('a source that could not be read keeps what it published before', () => {
  const before = [{ id: '08MF005', tempC: 5 }, { id: 'ndbc-46088', tempC: 10 }]
  const gauges = [{ id: '08MF005', tempC: 6 }]
  const ndbc = [{ id: 'ndbc-46087', tempC: 11 }]
  assert.deepEqual(keepLastGood({ gauges, ndbc, before }), [...gauges, ...ndbc])
  assert.deepEqual(keepLastGood({ gauges, ndbc: null, before }), [gauges[0], before[1]])
  assert.deepEqual(keepLastGood({ gauges: null, ndbc, before }), [before[0], ndbc[0]])
  assert.deepEqual(keepLastGood({ gauges, ndbc: null, before: [] }), gauges)
})
