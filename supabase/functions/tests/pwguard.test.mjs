import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { derivePw, ipHash, clientIp, getPepper, waitText } from '../auth-login/pwguard.ts'

const P = 'a'.repeat(64)

test('derivePw = base64url(HMAC-SHA256(pepper, "pw:"+sandi)), 43 karakter, deterministik', async () => {
  const exp = createHmac('sha256', P).update('pw:Rahasia123').digest('base64url')
  assert.equal(await derivePw(P, 'Rahasia123'), exp)
  assert.equal(exp.length, 43)
  assert.notEqual(await derivePw(P, 'rahasia123'), exp)
  assert.notEqual(await derivePw('b'.repeat(64), 'Rahasia123'), exp)
})
test('derivePw menangani sandi panjang/unicode tanpa batas 72 byte bcrypt', async () => {
  const a = await derivePw(P, 'x'.repeat(150) + 'A'), b = await derivePw(P, 'x'.repeat(150) + 'B')
  assert.notEqual(a, b); assert.equal(a.length, 43)
  assert.equal((await derivePw(P, 'päss😀')).length, 43)
})
test('ipHash tidak memuat IP asli dan berbeda per IP', async () => {
  const h = await ipHash(P, '114.5.216.181')
  assert.equal(h.length, 32); assert.ok(!h.includes('114')); assert.notEqual(h, await ipHash(P, '114.5.216.182'))
})
const req = (h) => new Request('https://x', { headers: h })
test('clientIp: cf-connecting-ip diutamakan, x-forwarded-for buatan klien diabaikan', () => {
  assert.equal(clientIp(req({ 'cf-connecting-ip': '1.2.3.4', 'x-forwarded-for': '9.9.9.9', 'x-real-ip': '5.6.7.8' })), '1.2.3.4')
  assert.equal(clientIp(req({ 'x-real-ip': '5.6.7.8', 'x-forwarded-for': '9.9.9.9' })), '5.6.7.8')
  assert.equal(clientIp(req({ 'x-forwarded-for': '9.9.9.9' })), 'unknown')
  assert.equal(clientIp(req({ 'cf-connecting-ip': 'bukan ip; drop table' })), 'unknown')
  assert.equal(clientIp(req({ 'cf-connecting-ip': '2001:db8::1' })), '2001:db8::1')
})
test('getPepper: gagal-aman bila pepper tidak ada / terlalu pendek', async () => {
  const db = (v, e = null) => ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: v, error: e }) }) }) }) })
  await assert.rejects(getPepper(db(null)), /PEPPER/)
  await assert.rejects(getPepper(db({ value: 'pendek' })), /PEPPER/)
  assert.equal(await getPepper(db({ value: P })), P)
})
test('waitText', () => { assert.equal(waitText(45), '45 detik'); assert.equal(waitText(900), '15 menit') })
test('salinan pwguard.ts di semua fungsi identik', () => {
  const base = readFileSync(new URL('../auth-login/pwguard.ts', import.meta.url), 'utf8')
  for (const d of ['change-password', 'admin-users', 'backup-run', 'qr-login']) assert.equal(readFileSync(new URL(`../${d}/pwguard.ts`, import.meta.url), 'utf8'), base, d)
})
