import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cropRect, pickFace, refineAlpha, maskStats, maskLooksBad, savePasfoto, OUT_W, OUT_H } from '../../../src/lib/pasfoto.js'

test('crop 3:4: rasio tepat, wajah di tengah horizontal dan ±45% dari atas', () => {
  const face = { x: 800, y: 500, w: 300, h: 380 }
  const r = cropRect(face, 2000, 2600)
  assert.ok(Math.abs(r.w / r.h - 0.75) < 1e-9)
  assert.ok(Math.abs(r.h - face.h * 2.7) < 1e-6)
  assert.ok(Math.abs((face.x + face.w / 2) - (r.x + r.w / 2)) < 1e-6)
  assert.ok(Math.abs(((face.y + face.h / 2) - r.y) / r.h - 0.45) < 1e-9)
  assert.ok(OUT_H / OUT_W === 4 / 3)
})
test('zoom & geser menggeser/memperkecil bingkai; tanpa wajah dipotong di tengah (cover)', () => {
  const face = { x: 800, y: 500, w: 300, h: 380 }
  const a = cropRect(face, 2000, 2600), b = cropRect(face, 2000, 2600, { zoom: 2 })
  assert.ok(Math.abs(b.h - a.h / 2) < 1e-6)
  assert.ok(cropRect(face, 2000, 2600, { dx: 1 }).x > a.x)
  const c = cropRect(null, 1600, 1200)
  assert.ok(Math.abs(c.w / c.h - 0.75) < 1e-9 && c.h <= 1200 && Math.abs(c.x + c.w / 2 - 800) < 1e-6)
})
test('pilih wajah terbesar dan hitung jumlah', () => {
  const p = pickFace([{ box: [0, 0, 50, 50] }, { box: [10, 10, 200, 260], score: 0.9 }, { box: [5, 5, 0, 0] }])
  assert.equal(p.count, 2); assert.deepEqual([p.face.w, p.face.h], [200, 260])
  assert.deepEqual(pickFace([]), { face: null, count: 0 })
})
test('refineAlpha: wajah dipaksa utuh, latar lemah dibuang, tepi dihaluskan', () => {
  const w = 100, h = 100, a = new Uint8ClampedArray(w * h).fill(20) // semua latar lemah
  for (let i = 0; i < 100; i++) a[50 * w + i] = 128 // satu baris setengah
  const out = refineAlpha(a, w, h, { x: 30, y: 30, w: 40, h: 50 })
  assert.equal(out[0], 0); assert.equal(out[55 * w + 50], 255, 'pusat wajah utuh') // lubang pada wajah tertutup
  assert.equal(out[31 * w + 31], 0, 'sudut kotak wajah (latar) TIDAK dipaksa ikut')
  assert.equal(out[55 * w + 31], 0, 'sisi kotak wajah (latar di samping kepala) TIDAK dipaksa ikut')
  assert.ok(out[50 * w + 5] > 100 && out[50 * w + 5] < 160, 'nilai tengah tetap lunak')
  assert.equal(refineAlpha(new Uint8ClampedArray([255, 0, 255, 0]), 2, 2, null).join(), '255,0,255,0')
})
test('maskLooksBad menandai mask kosong/penuh', () => {
  const n = 100 * 100
  assert.ok(maskLooksBad(new Uint8ClampedArray(n), 100, 100)); assert.ok(maskLooksBad(new Uint8ClampedArray(n).fill(255), 100, 100))
  const ok = new Uint8ClampedArray(n); for (let i = 0; i < n / 2; i++) ok[i] = 255
  assert.ok(!maskLooksBad(ok, 100, 100)); assert.ok(maskStats(ok, 100, 100).fgFraction > 0.4)
})
test('savePasfoto: urutan asli -> PNG -> merah, selalu ID siswa yang diberikan, kind sesuai', async () => {
  const calls = []
  const upload = async (kind, owner, blob) => { calls.push([kind, owner, blob.tag]); return { id: 'f-' + kind, kind } }
  const pack = { original: { tag: 'o' }, png: { tag: 'p' }, red: { tag: 'r' } }
  const done = await savePasfoto('S-123', pack, upload)
  assert.deepEqual(calls, [['FOTO_SISWA_ASLI', 'S-123', 'o'], ['FOTO_SISWA_PNG', 'S-123', 'p'], ['FOTO_SISWA', 'S-123', 'r']])
  assert.deepEqual(done, ['FOTO_SISWA_ASLI', 'FOTO_SISWA_PNG', 'FOTO_SISWA'])
  // mode crop: tanpa PNG
  calls.length = 0; await savePasfoto('S-9', { ...pack, png: null }, upload); assert.deepEqual(calls.map((c) => c[0]), ['FOTO_SISWA_ASLI', 'FOTO_SISWA'])
})
test('savePasfoto: kegagalan menghentikan alur, foto utama (kartu) TIDAK berubah bila gagal sebelum merah', async () => {
  const calls = []
  const upload = async (kind, owner) => { calls.push(kind); if (kind === 'FOTO_SISWA_PNG') throw new Error('Drive down'); return { id: 'x', kind } }
  await assert.rejects(() => savePasfoto('S-1', { original: {}, png: {}, red: {} }, upload), (e) => { assert.deepEqual(e.saved, ['FOTO_SISWA_ASLI']); return true })
  assert.ok(!calls.includes('FOTO_SISWA'), 'merah tidak diunggah setelah kegagalan')
  await assert.rejects(() => savePasfoto('', { original: {}, red: {} }, upload), /ID siswa kosong/)
  await assert.rejects(() => savePasfoto('S-2', { original: {}, red: {} }, async () => ({ id: 'x', kind: 'FOTO_GURU' })), /tidak sesuai/)
})
