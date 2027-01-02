import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pushModal, closeTopModal, modalCount } from '../../../src/lib/modalStack.js'
import { backupWarning } from '../../../src/lib/backupAge.js'

test('dialog: tombol kembali menutup dialog teratas lebih dulu', () => {
  const log = []
  const off1 = pushModal(() => log.push('a')), off2 = pushModal(() => log.push('b'))
  assert.equal(modalCount(), 2)
  assert.equal(closeTopModal(), true); assert.deepEqual(log, ['b'])
  off2(); assert.equal(closeTopModal(), true); assert.deepEqual(log, ['b', 'a'])
  off1(); assert.equal(closeTopModal(), false); assert.equal(modalCount(), 0)
})
test('peringatan cadangan: tidak ada peringatan bila cadangan <= 48 jam', () => {
  const now = Date.parse('2027-01-03T00:00:00Z')
  assert.equal(backupWarning('2027-01-02T00:00:00Z', now), null)
  assert.match(backupWarning('2026-12-29T19:00:00Z', now), /4 hari lalu/)
  assert.match(backupWarning(null, now), /Belum ada cadangan/)
})
