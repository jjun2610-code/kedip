import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cleanMask, cropRect, pickFace, refineAlpha, maskStats, maskLooksBad, savePasfoto, needsProcessing, OUT_W, OUT_H } from '../../../src/lib/pasfoto.js'

test('crop 3:4: rasio tepat, wajah di tengah horizontal dan ±45% dari atas', () => {
  const face = { x: 800, y: 500, w: 300, h: 380 }
  const r = cropRect(face, 2000, 2600)
  assert.ok(Math.abs(r.w / r.h - 0.75) < 1e-9)
  assert.ok(Math.abs(r.h - face.h * 2.25) < 1e-6)
  assert.ok(Math.abs((face.x + face.w / 2) - (r.x + r.w / 2)) < 1e-6)
  assert.ok(Math.abs(((face.y + face.h / 2) - r.y) / r.h - 0.44) < 1e-9)
  assert.ok(OUT_H / OUT_W === 4 / 3)
})
test('bingkai crop tidak pernah keluar dari foto (tanpa pita kosong di tepi), rasio tetap 3:4', () => {
  const face = { x: 200, y: 200, w: 260, h: 260 } // webcam 640x480: ruang bawah sempit
  const r = cropRect(face, 640, 480)
  assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 640 + 1e-6 && r.y + r.h <= 480 + 1e-6)
  assert.ok(Math.abs(r.w / r.h - 0.75) < 1e-9)
  for (const adj of [{ dx: 1 }, { dy: 1 }, { dx: -1, dy: -1 }, { zoom: 0.7 }]) { const q = cropRect(face, 640, 480, adj); assert.ok(q.x >= 0 && q.y >= 0 && q.x + q.w <= 640 + 1e-6 && q.y + q.h <= 480 + 1e-6, JSON.stringify(adj)) }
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
test('cleanMask: buang bercak terpisah, tutup lubang kecil, pertahankan komponen berisi titik wajah', () => {
  const w = 60, h = 60, m = new Uint8Array(w * h)
  for (let y = 10; y < 50; y++) for (let x = 15; x < 45; x++) m[y * w + x] = 1 // orang
  m[30 * w + 30] = 0; m[30 * w + 31] = 0 // lubang kecil
  for (let y = 2; y < 5; y++) for (let x = 2; x < 5; x++) m[y * w + x] = 1 // bercak terpisah
  const o = cleanMask(m, w, h, { x: 30, y: 25 })
  assert.equal(o[3 * w + 3], 0, 'bercak dibuang'); assert.equal(o[30 * w + 30], 1, 'lubang ditutup'); assert.equal(o[20 * w + 20], 1)
  assert.equal(cleanMask(m, w, h, null)[3 * w + 3], 0, 'tanpa titik wajah: komponen terbesar')
})
test('refineAlpha: inti wajah utuh, latar di samping kotak wajah tidak ikut, bercak & tepi dibersihkan', () => {
  const w = 100, h = 120, a = new Uint8ClampedArray(w * h)
  for (let y = 40; y < 120; y++) for (let x = 20; x < 80; x++) a[y * w + x] = 255 // badan+kepala
  for (let y = 5; y < 8; y++) for (let x = 5; x < 8; x++) a[y * w + x] = 255 // bercak latar
  const face = { x: 25, y: 30, w: 50, h: 50 }
  a[55 * w + 50] = 0 // lubang pada wajah
  const out = refineAlpha(a, w, h, face)
  assert.equal(out[6 * w + 6], 0, 'bercak terpisah hilang'); assert.equal(out[55 * w + 50], 255, 'inti wajah utuh')
  assert.equal(out[35 * w + 27], 0, 'sudut kotak wajah di luar orang tidak dipaksa')
  assert.equal(out[100 * w + 50], 255, 'badan tetap utuh')
  assert.ok(out[100 * w + 20] < 255, 'tepi dikikis/dihaluskan')
  // leher/rahang yang menyempit: latar di samping bawah inti wajah tidak boleh ikut terpaksa tampil
  const b = new Uint8ClampedArray(w * h); for (let y = 40; y < 120; y++) for (let x = 45; x < 55; x++) b[y * w + x] = 255
  const o2 = refineAlpha(b, w, h, face)
  assert.equal(o2[60 * w + 42], 0, 'latar di sisi rahang tidak dipaksa'); assert.equal(o2[52 * w + 50], 255, 'inti tetap utuh')
  assert.equal(refineAlpha(new Uint8ClampedArray(100), 10, 10, null).every((v) => v === 0), true)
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

test('refineAlpha: tepi "anak tangga" dihaluskan dan celah tipis di badan tertutup', () => {
  const w = 200, h = 240, a = new Uint8ClampedArray(w * h)
  // badan: tepi kiri berundak 6 px per 12 baris (mask resolusi rendah)
  for (let y = 40; y < h; y++) { const x0 = 40 + Math.floor((y - 40) / 12) * 6; for (let x = x0; x < 160; x++) a[y * w + x] = 255 }
  // celah latar tipis (3 px) dari atas badan sampai tepi bawah (seperti garis merah pada dasi)
  for (let y = 60; y < h; y++) for (let x = 100; x < 103; x++) a[y * w + x] = 0
  const o = refineAlpha(a, w, h, null)
  const edge = (y) => { for (let x = 0; x < w; x++) if (o[y * w + x] > 127) return x; return -1 }
  let maxJump = 0
  for (let y = 80; y < 200; y++) maxJump = Math.max(maxJump, Math.abs(edge(y + 1) - edge(y)))
  assert.ok(maxJump <= 3, 'lompatan tepi antar-baris harus kecil, dapat ' + maxJump)
  for (const y of [90, 110, 130, 150]) for (let x = 100; x < 103; x++) assert.ok(o[y * w + x] > 200, `celah tipis harus tertutup di (${x},${y})`)
})

test('needsProcessing: hanya siswa dengan foto asli yang belum diolah; PNG lama dianggap belum; terhapus/legacy dilewati', async () => {
  const r = (owner, kind, id, at, del) => ({ owner_id: owner, kind, id, created_at: at, deleted_at: del || null })
  const rows = [
    r('a', 'FOTO_SISWA_ASLI', 'a1', '2026-12-18T01:00:00Z'),                                   // belum diolah
    r('b', 'FOTO_SISWA_ASLI', 'b1', '2026-12-18T01:00:00Z'), r('b', 'FOTO_SISWA_PNG', 'b2', '2026-12-18T01:00:05Z'), // sudah
    r('c', 'FOTO_SISWA_ASLI', 'c2', '2026-12-18T05:00:00Z'), r('c', 'FOTO_SISWA_PNG', 'c1', '2026-12-18T01:00:05Z'), // foto diganti, PNG lama
    r('d', 'FOTO_SISWA_PNG', 'd1', '2026-12-18T01:00:00Z'),                                    // tanpa asli
    r('e', 'FOTO_SISWA_ASLI', 'e1', '2026-12-18T01:00:00Z', '2026-12-18T02:00:00Z'),           // asli sudah dihapus
    r('f', 'FOTO_SISWA', 'f1', '2026-12-18T01:00:00Z'),                                        // foto lama saja
  ]
  const out = needsProcessing(rows).sort((x, y) => x.studentId.localeCompare(y.studentId))
  assert.deepEqual(out, [{ studentId: 'a', asliId: 'a1' }, { studentId: 'c', asliId: 'c2' }])
})

test('savePasfoto: tanpa original (pengolahan massal) tidak mengunggah ulang foto asli', async () => {
  const kinds = []
  await savePasfoto('s1', { original: null, png: new Blob(['p']), red: new Blob(['r']) }, async (k) => { kinds.push(k); return { id: 'x', kind: k } })
  assert.deepEqual(kinds, ['FOTO_SISWA_PNG', 'FOTO_SISWA'])
})
