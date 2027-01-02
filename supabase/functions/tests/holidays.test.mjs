import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expandRange, groupHolidays, MAKS_HARI_LIBUR } from '../../../src/lib/holidays.js'

test('expandRange: inklusif dan lintas bulan/tahun', () => {
  assert.deepEqual(expandRange('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02'])
  assert.deepEqual(expandRange('2027-03-05', '2027-03-05'), ['2027-03-05'])
})
test('expandRange: tahun kabisat', () => {
  assert.equal(expandRange('2028-02-27', '2028-03-01').length, 4)
})
test('expandRange: rentang tidak valid', () => {
  assert.deepEqual(expandRange('2027-03-06', '2027-03-05'), [])
  assert.deepEqual(expandRange('', '2027-03-05'), [])
  assert.deepEqual(expandRange('2027-13-01', '2027-13-02'), [])
})
test('expandRange: dibatasi panjangnya (pemanggil menolak bila > MAKS)', () => {
  assert.ok(expandRange('2027-01-01', '2028-12-31').length > MAKS_HARI_LIBUR)
})
test('groupHolidays: menggabungkan berurutan dengan nama sama', () => {
  const rows = [
    { att_date: '2027-06-28', name: 'Libur Semester' }, { att_date: '2027-06-29', name: 'Libur Semester' }, { att_date: '2027-06-30', name: 'Libur Semester' },
    { att_date: '2027-08-17', name: 'HUT RI' }, { att_date: '2027-07-01', name: 'Hari lain' },
  ]
  const g = groupHolidays(rows)
  assert.equal(g.length, 3)
  assert.deepEqual(g[0], { from: '2027-08-17', to: '2027-08-17', name: 'HUT RI', days: 1 })
  assert.deepEqual(g.find((x) => x.name === 'Libur Semester'), { from: '2027-06-28', to: '2027-06-30', name: 'Libur Semester', days: 3 })
})
test('groupHolidays: nama berbeda berdampingan tidak digabung; terbalik urutan input tetap benar', () => {
  const g = groupHolidays([{ att_date: '2027-01-02', name: 'B' }, { att_date: '2027-01-01', name: 'A' }])
  assert.equal(g.length, 2)
})
