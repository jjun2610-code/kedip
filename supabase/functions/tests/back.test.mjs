import { test } from 'node:test'
import assert from 'node:assert/strict'
import { decideBack, homeFor } from '../../../src/lib/backNav.js'

const base = { role: 'ADMIN', histIdx: 0, lastBackAt: 0, now: 100000 }
test('kembali: halaman selain beranda kembali ke halaman sebelumnya bila ada riwayat', () => {
  assert.deepEqual(decideBack({ ...base, path: '/lainnya', histIdx: 2 }), { act: 'back' })
})
test('kembali: tanpa riwayat di aplikasi, ke beranda (bukan keluar)', () => {
  assert.deepEqual(decideBack({ ...base, path: '/lainnya', histIdx: 0 }), { act: 'home', to: '/dashboard' })
  assert.deepEqual(decideBack({ ...base, path: '/kartu-saya', role: 'SISWA' }), { act: 'home', to: '/portal' })
})
test('kembali: di beranda ketuk pertama hanya petunjuk, kedua dalam 2 detik keluar', () => {
  assert.deepEqual(decideBack({ ...base, path: '/dashboard' }), { act: 'hint' })
  assert.deepEqual(decideBack({ ...base, path: '/dashboard', lastBackAt: 99000 }), { act: 'exit' })
  assert.deepEqual(decideBack({ ...base, path: '/dashboard', lastBackAt: 90000 }), { act: 'hint' })
  assert.equal(homeFor('SISWA'), '/portal'); assert.equal(homeFor('GURU'), '/dashboard')
})
