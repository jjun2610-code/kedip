import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeQr } from '../qr-login/qr.ts'

const ID = '0123456789abcdef01'
test('bentuk yang dikenali', () => {
  for (const s of [ID, 'KEDIP:' + ID, 'kedip:' + ID.toUpperCase(), 'https://kedip-sdntb.vercel.app/q#' + ID, 'https://kedip-presensi.vercel.app/q#' + ID, ' http://x.y/q#' + ID + ' ']) assert.equal(normalizeQr(s), ID, s)
})
test('bentuk yang ditolak', () => {
  for (const s of [null, undefined, 5, '', 'KEDIP:', ID.slice(1), ID + 'a', 'zz' + ID.slice(2), 'https://x.y/q?' + ID, 'https://x.y/p#' + ID, 'KEDIP:' + 'a'.repeat(300), "'; drop table x;--"]) assert.equal(normalizeQr(s), null, String(s))
})
