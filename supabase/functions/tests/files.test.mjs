import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Drive } from '../drive-files/drive.ts'
import { uploadFile, getFile, deleteFile, sniff, authorize } from '../drive-files/logic.ts'
import { fakeDrive, JPEG, b64, uuid } from './fakes.mjs'

const CLS_A = uuid(901), CLS_B = uuid(902)
const S1 = uuid(11), S2 = uuid(12), T1 = uuid(21)
const actors = {
  admin: { id: uuid(1), role: 'ADMIN', active: true, must_change_password: false, permissions: [], student_id: null },
  waliA: { id: uuid(2), role: 'GURU', active: true, must_change_password: false, permissions: [], student_id: null },
  guruB: { id: uuid(3), role: 'GURU', active: true, must_change_password: false, permissions: [], student_id: null },
  tuIzin: { id: uuid(4), role: 'TU', active: true, must_change_password: false, permissions: ['siswa'], student_id: null },
  tuTanpa: { id: uuid(5), role: 'TU', active: true, must_change_password: false, permissions: [], student_id: null },
  siswa1: { id: uuid(6), role: 'SISWA', active: true, must_change_password: false, permissions: [], student_id: S1 },
  siswa2: { id: uuid(7), role: 'SISWA', active: true, must_change_password: false, permissions: [], student_id: S2 },
  adminWajibGanti: { id: uuid(8), role: 'ADMIN', active: true, must_change_password: true, permissions: [], student_id: null },
  adminNonaktif: { id: uuid(9), role: 'ADMIN', active: false, must_change_password: false, permissions: [], student_id: null },
}
function world(opts = {}) {
  const fd = fakeDrive(opts.drive)
  const files = new Map(); const folders = {}; const ptr = {}; const logs = []; let seq = 100
  const students = { [S1]: CLS_A, [S2]: CLS_B }
  const homeroom = { [CLS_A]: actors.waliA.id, [CLS_B]: actors.guruB.id }
  const p = {
    async getActor(t) { return actors[t] ?? null },
    async getStudentClass(id) { return { exists: id in students, class_id: students[id] ?? null } },
    async profileExists(id) { return id === T1 || Object.values(actors).some((a) => a.id === id) },
    async isHomeroom(u, c) { return homeroom[c] === u },
    async getFile(id) { return files.get(id) ?? null },
    async activeFile(kind, owner) { return [...files.values()].find((f) => f.kind === kind && f.owner_id === owner && !f.deleted_at) ?? null },
    async getFolders() { return { ...folders } },
    async saveFolder(k, id) { folders[k] = id },
    async insertFile(r) { if (opts.failInsert) throw new Error('db down'); const row = { id: uuid(++seq), deleted_at: null, ...r }; files.set(row.id, row); return row },
    async softDelete(id) { files.get(id).deleted_at = 'now' },
    async restore(id) { files.get(id).deleted_at = null },
    async setPointer(kind, owner, fid) { if (opts.failPointer) throw new Error('db down'); ptr[kind + owner] = fid },
    async log(e) { logs.push(e) },
    drive: new Drive({ clientId: 'c', clientSecret: 's', refreshToken: 'RT-OK', fetch: fd.fetch }),
  }
  return { p, fd, files, folders, ptr, logs }
}
const up = (p, who, kind, owner, bytes = JPEG(), extra = {}) => uploadFile(p, who, { kind, owner_id: owner, data_b64: b64(bytes), ...extra })

test('sniff mengenali isi, bukan klaim', () => {
  assert.equal(sniff(JPEG()), 'image/jpeg')
  assert.equal(sniff(new TextEncoder().encode('<script>alert(1)</script>')), null)
  assert.equal(sniff(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0])), 'image/png')
})

test('matriks hak akses unggah foto siswa (kelas A)', async () => {
  const expect = { admin: 200, waliA: 200, tuIzin: 200, guruB: 403, tuTanpa: 403, siswa1: 403, siswa2: 403, adminWajibGanti: 403, adminNonaktif: 403 }
  for (const [who, st] of Object.entries(expect)) {
    const w = world(); const r = await up(w.p, who, 'FOTO_SISWA', S1)
    assert.equal(r.status, st, `${who} -> ${r.status}`)
    if (st !== 200) assert.equal(w.fd.calls.upload, 0, `${who}: tidak boleh menyentuh Drive`)
  }
})
test('tanpa sesi valid -> 401; ID siswa sembarang/lintas kelas tidak berguna', async () => {
  const w = world()
  assert.equal((await up(w.p, 'hantu', 'FOTO_SISWA', S1)).status, 401)
  assert.equal((await up(w.p, 'waliA', 'FOTO_SISWA', S2)).status, 403) // siswa kelas B
  assert.equal((await up(w.p, 'waliA', 'FOTO_SISWA', uuid(999))).status, 403) // siswa tidak ada
  assert.equal((await up(w.p, 'waliA', 'FOTO_SISWA', "x' or 1=1")).status, 400)
})
test('foto guru: hanya Admin yang mengubah; guru hanya melihat miliknya', async () => {
  const w = world()
  assert.equal((await up(w.p, 'waliA', 'FOTO_GURU', actors.waliA.id)).status, 403)
  const r = await up(w.p, 'admin', 'FOTO_GURU', actors.waliA.id); assert.equal(r.status, 200)
  assert.equal((await getFile(w.p, 'waliA', r.body.file.id, null)).status, 200)
  assert.equal((await getFile(w.p, 'guruB', r.body.file.id, null)).status, 404)
})
test('logo sekolah: hanya Admin mengubah, semua pengguna aktif boleh melihat', async () => {
  const w = world()
  assert.equal((await up(w.p, 'waliA', 'LOGO', null)).status, 403)
  const r = await up(w.p, 'admin', 'LOGO', null); assert.equal(r.status, 200)
  assert.equal((await getFile(w.p, 'siswa1', r.body.file.id, null)).status, 200)
})
test('validasi: bukan gambar 415, terlalu besar 413, kosong/rusak 400, jenis asing 400', async () => {
  const w = world()
  assert.equal((await up(w.p, 'admin', 'FOTO_SISWA', S1, new TextEncoder().encode('MZ-bukan-gambar-ini'))).status, 415)
  assert.equal((await up(w.p, 'admin', 'FOTO_SISWA', S1, JPEG(300 * 1024 + 1))).status, 413)
  assert.equal((await up(w.p, 'admin', 'FOTO_SISWA', S1, JPEG(300 * 1024))).status, 200)
  assert.equal((await uploadFile(w.p, 'admin', { kind: 'FOTO_SISWA', owner_id: S1, data_b64: '***' })).status, 400)
  assert.equal((await up(w.p, 'admin', 'BACKUP', null)).status, 400)
  assert.equal((await up(w.p, 'admin', 'DOKUMEN', S1)).status, 400)
})
test('struktur folder dibuat sekali dan dipakai ulang', async () => {
  const w = world(); await up(w.p, 'admin', 'FOTO_SISWA', S1); await up(w.p, 'admin', 'FOTO_SISWA', S2)
  assert.deepEqual(Object.keys(w.folders).sort(), ['DATA_SISWA', 'ROOT'])
  assert.equal([...w.fd.files.values()].filter((f) => f.folder).length, 2)
})
test('mengganti foto siswa: yang lama dinonaktifkan tetapi TETAP ada di Drive (riwayat), penunjuk diperbarui', async () => {
  const w = world(); const a = await up(w.p, 'admin', 'FOTO_SISWA', S1); const b = await up(w.p, 'waliA', 'FOTO_SISWA', S1, JPEG(900))
  assert.equal(b.status, 200)
  assert.ok(w.files.get(a.body.file.id).deleted_at); assert.equal(w.files.get(b.body.file.id).deleted_at, null)
  assert.equal(w.ptr['FOTO_SISWA' + S1], b.body.file.id)
  assert.equal(w.fd.calls.trash.length, 0, 'foto siswa lama tidak boleh dihapus dari Drive')
  assert.equal((await getFile(w.p, 'admin', a.body.file.id, null)).status, 404)
})
const PNG = (n = 3000) => { const b = new Uint8Array(n); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); return b }
test('pasfoto: asli + merah + PNG transparan terhubung ke ID siswa yang sama dan tidak tertukar', async () => {
  const w = world()
  const asli = await up(w.p, 'waliA', 'FOTO_SISWA_ASLI', S1, JPEG(4000)); const png = await up(w.p, 'waliA', 'FOTO_SISWA_PNG', S1, PNG()); const red = await up(w.p, 'waliA', 'FOTO_SISWA', S1)
  for (const r of [asli, png, red]) assert.equal(r.status, 200)
  const rows = [...w.files.values()].filter((f) => f.owner_id === S1 && !f.deleted_at)
  assert.deepEqual(rows.map((f) => f.kind).sort(), ['FOTO_SISWA', 'FOTO_SISWA_ASLI', 'FOTO_SISWA_PNG'])
  assert.equal(w.ptr['FOTO_SISWA' + S1], red.body.file.id, 'penunjuk kartu = foto merah')
  // (port nyata index.ts hanya memperbarui kedip_students.photo_file_id untuk kind FOTO_SISWA)
  // siswa lain tidak tersentuh
  assert.equal([...w.files.values()].filter((f) => f.owner_id === S2).length, 0)
  // kelas lain tidak boleh menulis untuk siswa ini
  for (const k of ['FOTO_SISWA_ASLI', 'FOTO_SISWA_PNG', 'FOTO_SISWA']) assert.equal((await up(w.p, 'guruB', k, S1, k === 'FOTO_SISWA_PNG' ? PNG() : JPEG())).status, 403, k)
  // siswa hanya melihat miliknya
  assert.equal((await getFile(w.p, 'siswa1', png.body.file.id, null)).status, 200)
  assert.equal((await getFile(w.p, 'siswa2', png.body.file.id, null)).status, 404)
  // PNG transparan wajib PNG; berkas lain ditolak
  assert.equal((await up(w.p, 'admin', 'FOTO_SISWA_PNG', S1, JPEG())).status, 415)
  // mengganti asli/PNG tidak membuang yang lama dari Drive
  const before = w.fd.calls.trash.length; await up(w.p, 'admin', 'FOTO_SISWA_PNG', S1, PNG(3500)); assert.equal(w.fd.calls.trash.length, before)
})
test('KEGAGALAN database saat mengganti: foto lama pulih, unggahan baru dibuang', async () => {
  const w = world(); const a = await up(w.p, 'admin', 'FOTO_SISWA', S1)
  const w2 = { ...w }; w.p.insertFile = async () => { throw new Error('db down') }
  const b = await up(w.p, 'admin', 'FOTO_SISWA', S1, JPEG(900))
  assert.equal(b.status, 500)
  assert.equal(w.files.get(a.body.file.id).deleted_at, null, 'foto lama harus aktif lagi')
  assert.equal(w.fd.calls.trash.length, 1, 'unggahan baru dibuang dari Drive')
  assert.equal((await getFile(w.p, 'admin', a.body.file.id, null)).status, 200)
})
test('KEGAGALAN penunjuk: dibatalkan bersih', async () => {
  const w = world({ failPointer: true }); const r = await up(w.p, 'admin', 'FOTO_SISWA', S1)
  assert.equal(r.status, 500); assert.equal([...w.files.values()].filter((f) => !f.deleted_at).length, 0)
  assert.equal(w.fd.calls.trash.length, 1)
})
test('KEGAGALAN Drive saat unggah: tidak ada baris metadata', async () => {
  const w = world({ drive: { failUpload: true } })
  await assert.rejects(up(w.p, 'admin', 'FOTO_SISWA', S1)); assert.equal(w.files.size, 0)
})

test('ambil foto: matriks akses, 404 seragam, ETag/304, header aman', async () => {
  const w = world(); const r = await up(w.p, 'admin', 'FOTO_SISWA', S1); const id = r.body.file.id
  const ok = { admin: 200, waliA: 200, guruB: 200, tuTanpa: 200, tuIzin: 200, siswa1: 200 }
  for (const [who, st] of Object.entries(ok)) assert.equal((await getFile(w.p, who, id, null)).status, st, who)
  for (const who of ['siswa2', 'adminWajibGanti', 'adminNonaktif']) assert.equal((await getFile(w.p, who, id, null)).status, 404, who)
  assert.equal((await getFile(w.p, 'hantu', id, null)).status, 401)
  assert.equal((await getFile(w.p, 'admin', uuid(777), null)).status, 404)
  const g = await getFile(w.p, 'waliA', id, null)
  assert.match(g.headers['Cache-Control'], /^private/); assert.equal(g.headers['X-Content-Type-Options'], 'nosniff'); assert.equal(g.headers['Content-Type'], 'image/jpeg')
  assert.equal(g.bytes.length, 2000)
  const before = w.fd.calls.download
  const nm = await getFile(w.p, 'waliA', id, g.headers.ETag); assert.equal(nm.status, 304); assert.equal(w.fd.calls.download, before, '304 tidak boleh mengunduh dari Drive')
  const bad = await getFile(w.p, 'siswa2', id, g.headers.ETag); assert.equal(bad.status, 404, 'ETag tidak boleh menembus hak akses')
})
test('hapus foto: hanya yang berhak; guru kelas lain tidak bisa', async () => {
  const w = world(); const r = await up(w.p, 'admin', 'FOTO_SISWA', S1); const id = r.body.file.id
  assert.equal((await deleteFile(w.p, 'guruB', id)).status, 404); assert.equal(w.files.get(id).deleted_at, null)
  assert.equal((await deleteFile(w.p, 'siswa1', id)).status, 404)
  assert.equal((await deleteFile(w.p, 'waliA', id)).status, 200)
  assert.ok(w.files.get(id).deleted_at); assert.equal(w.ptr['FOTO_SISWA' + S1], null); assert.equal(w.fd.calls.trash.length, 1)
  assert.equal((await deleteFile(w.p, 'waliA', id)).status, 404)
})
test('log aktivitas tidak memuat isi file maupun ID Drive', async () => {
  const w = world(); await up(w.p, 'admin', 'FOTO_SISWA', S1)
  const s = JSON.stringify(w.logs); assert.ok(w.logs.length === 1); assert.ok(!/FILE0|FOLD0|AT-/.test(s))
})
test('authorize: peran tak dikenal ditolak', async () => {
  const w = world(); assert.equal(await authorize(w.p, { ...actors.admin, role: 'X' }, 'read', 'FOTO_SISWA', S1), false)
})
