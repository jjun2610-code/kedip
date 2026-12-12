import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Drive } from '../backup-run/drive.ts'
import { runBackup, selectForRotation, verify, gzip, TABLES, exportAll } from '../backup-run/backup.ts'
import { sha256Hex } from '../backup-run/drive.ts'
import { fakeDrive } from './fakes.mjs'

function world(opts = {}) {
  const fd = fakeDrive(opts.drive)
  const data = Object.fromEntries(TABLES.map((t) => [t, []]))
  data.kedip_students = Array.from({ length: 2500 }, (_, i) => ({ id: 's' + i, full_name: 'Siswa ' + i })) // melewati batas halaman 1000
  data.kedip_classes = [{ id: 'c1', name: '1A' }]
  const backups = new Map(); const files = new Map(); const folders = {}; const logs = []; let seq = 0
  const p = {
    async readTable(t, from, to) { if (opts.failRead === t) throw new Error('db down'); return data[t].slice(from, to + 1) },
    async running() { return [...backups.values()].some((b) => b.status === 'BERJALAN') },
    async startRow(kind, uid) { const id = 'b' + ++seq; backups.set(id, { id, kind, status: 'BERJALAN', started_at: opts.at ?? new Date().toISOString(), rotated_at: null, file_id: null, created_by: uid }); return id },
    async finishOk(id, v) {
      const b = backups.get(id)
      assert.ok(v.file_id && v.sha256, 'BERHASIL wajib punya file & hash')
      Object.assign(b, { status: 'BERHASIL', verified_at: 'now', ...v })
    },
    async finishFail(id, error) { Object.assign(backups.get(id), { status: 'GAGAL', error }) },
    async insertFile(r) { const row = { id: 'f' + ++seq, ...r }; files.set(row.id, row); return row },
    async getFolders() { return { ...folders } }, async saveFolder(k, v) { folders[k] = v },
    async listRotatable() { return [...backups.values()].filter((b) => b.kind === 'OTOMATIS' && b.status === 'BERHASIL' && !b.rotated_at).map((b) => ({ ...b, drive_file_id: files.get(b.file_id)?.drive_file_id ?? null })) },
    async markRotated(id, fid) { backups.get(id).rotated_at = 'now'; files.get(fid).deleted_at = 'now' },
    async log(a, d) { logs.push([a, d]) },
    drive: new Drive({ clientId: 'c', clientSecret: 's', refreshToken: 'RT-OK', fetch: fd.fetch }),
    now: () => new Date('2026-12-13T02:00:00Z'),
  }
  return { p, fd, backups, files, folders, logs, data }
}

test('backup berhasil: diverifikasi dari Drive, metadata lengkap, 2500+ baris terpaginasi', async () => {
  const w = world(); const r = await runBackup(w.p, 'MANUAL', 'admin-1')
  assert.equal(r.ok, true)
  const b = w.backups.get(r.backup_id)
  assert.equal(b.status, 'BERHASIL'); assert.equal(b.row_counts.kedip_students, 2500); assert.match(b.sha256, /^[0-9a-f]{64}$/)
  assert.equal(w.fd.calls.download, 1, 'harus mengunduh ulang dari Drive untuk verifikasi')
  assert.ok(w.folders.BACKUP_MANUAL && !w.folders.BACKUP_DATABASE, 'manual -> folder BACKUP_MANUAL')
  assert.equal(w.files.size, 1)
})
test('backup RUSAK di Drive: dinyatakan GAGAL, berkas dibuang, tidak ada baris file, TIDAK ada rotasi', async () => {
  const w = world({ drive: { corruptDownloads: true } })
  // backup lama yang valid harus tetap utuh
  w.backups.set('lama', { id: 'lama', kind: 'OTOMATIS', status: 'BERHASIL', started_at: '2026-01-01T00:00:00Z', rotated_at: null, file_id: 'fx' })
  const r = await runBackup(w.p, 'OTOMATIS', null)
  assert.equal(r.ok, false); assert.match(r.error, /Hash|dibaca|cocok/)
  assert.equal(w.backups.get(r.backup_id).status, 'GAGAL')
  assert.equal(w.files.size, 0); assert.equal(w.fd.calls.trash.length, 1)
  assert.equal(w.backups.get('lama').rotated_at, null)
  assert.ok(w.logs.some(([a]) => a === 'BACKUP_FAIL'))
})
test('galat baca database: GAGAL, tidak ada yang diunggah', async () => {
  const w = world({ failRead: 'kedip_attendance' }); const r = await runBackup(w.p, 'MANUAL', null)
  assert.equal(r.ok, false); assert.equal(w.fd.calls.upload, 0); assert.equal(w.backups.get(r.backup_id).status, 'GAGAL')
})
test('galat Drive saat unggah: GAGAL dengan pesan, bukan "berhasil"', async () => {
  const w = world({ drive: { failUpload: true } }); const r = await runBackup(w.p, 'MANUAL', null)
  assert.equal(r.ok, false); assert.match(r.error, /Drive 403/)
})
test('dua backup bersamaan: yang kedua ditolak', async () => {
  const w = world(); w.backups.set('x', { id: 'x', status: 'BERJALAN' })
  const r = await runBackup(w.p, 'MANUAL', null); assert.equal(r.ok, false); assert.equal(r.backup_id, undefined); assert.equal(w.fd.calls.upload, 0)
})
test('verify menolak: ukuran beda, hash beda, bukan gzip, format salah, jumlah baris beda', async () => {
  const w = world(); const snap = await exportAll(w.p); const bytes = await gzip(new TextEncoder().encode(JSON.stringify(snap))); const h = await sha256Hex(bytes)
  await verify(bytes, { size: bytes.length, sha256: h, counts: snap.counts }) // sah
  await assert.rejects(verify(bytes, { size: bytes.length + 1, sha256: h, counts: snap.counts }), /Ukuran/)
  await assert.rejects(verify(bytes, { size: bytes.length, sha256: 'a'.repeat(64), counts: snap.counts }), /Hash/)
  const junk = new TextEncoder().encode('bukan gzip'); await assert.rejects(verify(junk, { size: junk.length, sha256: await sha256Hex(junk), counts: snap.counts }), /dibaca/)
  const wrong = await gzip(new TextEncoder().encode(JSON.stringify({ ...snap, format: 99 }))); await assert.rejects(verify(wrong, { size: wrong.length, sha256: await sha256Hex(wrong), counts: snap.counts }), /Format/)
  await assert.rejects(verify(bytes, { size: bytes.length, sha256: h, counts: { ...snap.counts, kedip_students: 1 } }), /Jumlah baris/)
})
test('isi backup: semua tabel, dan tidak memuat tabel login_attempts', async () => {
  const w = world(); const s = await exportAll(w.p)
  assert.deepEqual(Object.keys(s.tables).sort(), [...TABLES].sort()); assert.ok(!('kedip_login_attempts' in s.tables)); assert.ok(!('kedip_backups' in s.tables))
})

const mkList = (n, kind = 'OTOMATIS', stepH = 24) => Array.from({ length: n }, (_, i) => ({
  id: 'b' + i, kind, status: 'BERHASIL', rotated_at: null, file_id: 'f' + i,
  started_at: new Date(Date.parse('2026-12-13T02:00:00Z') - i * stepH * 3600_000).toISOString(),
}))
test('rotasi: 400 backup harian -> yang disimpan terbatas, terbaru selalu aman', () => {
  const list = mkList(400); const del = new Set(selectForRotation(list))
  assert.ok(!del.has('b0'))
  for (let i = 0; i < 14; i++) assert.ok(!del.has('b' + i), 'harian ke-' + i)
  const kept = list.length - del.size
  assert.ok(kept >= 14 && kept <= 14 + 8 + 12, 'disimpan: ' + kept)
  assert.ok(del.size > 300)
})
test('rotasi: kurang dari batas -> tidak ada yang dihapus', () => assert.deepEqual(selectForRotation(mkList(10)), []))
test('rotasi: MANUAL, PRA_RESTORE, GAGAL, dan yang sudah dirotasi tidak pernah dipilih', () => {
  const l = [...mkList(60, 'MANUAL'), ...mkList(60, 'PRA_RESTORE').map((b) => ({ ...b, id: 'p' + b.id })), ...mkList(60).map((b) => ({ ...b, id: 'g' + b.id, status: 'GAGAL' })), ...mkList(60).map((b) => ({ ...b, id: 'r' + b.id, rotated_at: 'x' }))]
  assert.deepEqual(selectForRotation(l), [])
})
test('rotasi dalam runBackup: backup lama lewat batas dibuang dari Drive SETELAH yang baru valid', async () => {
  const w = world(); const order = []
  const origTrash = w.p.drive.trash.bind(w.p.drive); w.p.drive.trash = async (id) => { order.push('trash'); return origTrash(id) }
  const origDl = w.p.drive.download.bind(w.p.drive); w.p.drive.download = async (id) => { order.push('verify'); return origDl(id) }
  // 30 backup lama di bawah satu hari kalender berbeda
  for (let i = 1; i <= 30; i++) {
    const up = await w.p.drive.upload('old' + i, 'application/gzip', new Uint8Array([1, 2, 3]), await w.p.drive.ensureFolder('X', null))
    const f = await w.p.insertFile({ drive_file_id: up.id }); w.backups.set('old' + i, { id: 'old' + i, kind: 'OTOMATIS', status: 'BERHASIL', rotated_at: null, file_id: f.id, started_at: new Date(Date.parse('2026-12-13T02:00:00Z') - i * 86400_000).toISOString() })
  }
  const r = await runBackup(w.p, 'OTOMATIS', null)
  assert.equal(r.ok, true); assert.ok(r.rotated >= 1, 'rotasi: ' + r.rotated)
  assert.ok(order.indexOf('verify') < order.indexOf('trash'), 'verifikasi harus lebih dulu dari penghapusan')
  assert.equal(w.backups.get('old1').rotated_at, null, 'hari-hari terbaru dipertahankan')
})

test('kegagalan pencatatan log TIDAK membatalkan backup yang sudah valid', async () => {
  const w = world(); w.p.log = async () => { throw new Error('log down') }
  const r = await runBackup(w.p, 'MANUAL', null)
  assert.equal(r.ok, true); assert.equal(w.backups.get(r.backup_id).status, 'BERHASIL'); assert.equal(w.fd.calls.trash.length, 0, 'berkas valid tidak boleh dibuang')
})
