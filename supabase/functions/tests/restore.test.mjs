import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Drive } from '../backup-run/drive.ts'
import { runBackup, TABLES } from '../backup-run/backup.ts'
import { restoreFlow, CONFIRM } from '../backup-run/restore.ts'
import { fakeDrive, uuid } from './fakes.mjs'

function world(opts = {}) {
  const fd = fakeDrive(opts.drive)
  const data = Object.fromEntries(TABLES.map((t) => [t, []]))
  data.kedip_students = [{ id: 's1' }]
  const backups = new Map(), files = new Map(), folders = {}, logs = [], rpc = []; let seq = 0
  const p = {
    async readTable(t, from, to) { return data[t].slice(from, to + 1) },
    async running() { return [...backups.values()].some((b) => b.status === 'BERJALAN') },
    async startRow(kind, uid) { const id = uuid(++seq); backups.set(id, { id, kind, status: 'BERJALAN', started_at: 'x', rotated_at: null, file_id: null }); return id },
    async finishOk(id, v) { Object.assign(backups.get(id), { status: 'BERHASIL', verified_at: 'now', ...v }) },
    async finishFail(id, error) { Object.assign(backups.get(id), { status: 'GAGAL', error }) },
    async insertFile(r) { const row = { id: uuid(100 + ++seq), ...r }; files.set(row.id, row); return row },
    async getFolders() { return { ...folders } }, async saveFolder(k, v) { folders[k] = v },
    async listRotatable() { return [] }, async markRotated() {},
    async log(a, d) { logs.push([a, d]) },
    drive: new Drive({ clientId: 'c', clientSecret: 's', refreshToken: 'RT-OK', fetch: fd.fetch }),
    now: () => new Date('2026-12-13T02:00:00Z'),
    async getBackup(id) { const b = backups.get(id); if (!b) return null; return { ...b, drive_file_id: files.get(b.file_id)?.drive_file_id ?? null } },
    async checkPassword(pw) { return pw === 'benar' },
    async restoreRpc(snap, apply) { rpc.push({ apply, students: snap.tables.kedip_students.length }); if (opts.rpcFail && apply) throw new Error('FK gagal'); return { applied: apply } },
  }
  return { p, fd, backups, files, logs, rpc }
}
async function seed(w) { const r = await runBackup(w.p, 'MANUAL', 'a'); assert.ok(r.ok); return r.backup_id }

test('preview: membaca & memverifikasi backup, tidak mengubah apa pun', async () => {
  const w = world(); const id = await seed(w); const n = w.backups.size
  const r = await restoreFlow(w.p, { backup_id: id, mode: 'preview' }, 'a')
  assert.equal(r.ok, true); assert.deepEqual(w.rpc, [{ apply: false, students: 1 }]); assert.equal(w.backups.size, n)
})
test('apply: tanpa konfirmasi / kata sandi salah -> ditolak, tidak ada backup & tidak ada pemulihan', async () => {
  const w = world(); const id = await seed(w)
  let r = await restoreFlow(w.p, { backup_id: id, mode: 'apply', password: 'benar', confirm: 'ya' }, 'a'); assert.equal(r.status, 400)
  r = await restoreFlow(w.p, { backup_id: id, mode: 'apply', password: 'salah', confirm: CONFIRM }, 'a'); assert.equal(r.status, 403)
  r = await restoreFlow(w.p, { backup_id: id, mode: 'apply', confirm: CONFIRM }, 'a'); assert.equal(r.status, 403)
  assert.equal(w.rpc.length, 0); assert.equal(w.backups.size, 1)
  assert.ok(w.logs.some(([a]) => a === 'RESTORE_DENIED'))
})
test('apply sukses: backup PRA_RESTORE dibuat & terverifikasi SEBELUM pemulihan, lalu dicatat', async () => {
  const w = world(); const id = await seed(w)
  const r = await restoreFlow(w.p, { backup_id: id, mode: 'apply', password: 'benar', confirm: CONFIRM }, 'a')
  assert.equal(r.ok, true)
  const pre = w.backups.get(r.pre_restore_backup_id)
  assert.equal(pre.kind, 'PRA_RESTORE'); assert.equal(pre.status, 'BERHASIL'); assert.ok(pre.verified_at)
  assert.equal(w.rpc.at(-1).apply, true); assert.ok(w.logs.some(([a]) => a === 'RESTORE_OK'))
})
test('backup pengaman gagal -> pemulihan DIBATALKAN, RPC tidak dipanggil', async () => {
  const w = world(); const id = await seed(w)
  // sumber backup tetap bisa diunduh, tetapi unggahan (backup pengaman) gagal
  const bad = { ...w.p, drive: { ...w.p.drive, ensureFolder: w.p.drive.ensureFolder.bind(w.p.drive), upload: async () => { throw new Error('Drive penuh') }, download: async (i) => new Drive({ clientId: 'c', clientSecret: 's', refreshToken: 'RT-OK', fetch: w.fd.fetch }).download(i), trash: async () => {} } }
  const r = await restoreFlow(bad, { backup_id: id, mode: 'apply', password: 'benar', confirm: CONFIRM }, 'a')
  assert.equal(r.ok, false); assert.equal(r.status, 409); assert.match(r.error, /data tidak diubah/)
  assert.equal(w.rpc.length, 0); assert.ok(w.logs.some(([a]) => a === 'RESTORE_ABORT'))
})
test('RPC gagal: dilaporkan jujur, id backup pengaman diberikan, dicatat RESTORE_FAIL', async () => {
  const w = world({ rpcFail: true }); const id = await seed(w)
  const r = await restoreFlow(w.p, { backup_id: id, mode: 'apply', password: 'benar', confirm: CONFIRM }, 'a')
  assert.equal(r.ok, false); assert.match(r.error, /dibatalkan otomatis/); assert.ok(r.pre_restore_backup_id)
  assert.ok(w.logs.some(([a]) => a === 'RESTORE_FAIL'))
})
test('backup rusak di Drive / belum terverifikasi / id ngawur -> ditolak sebelum menyentuh data', async () => {
  const w = world(); const id = await seed(w)
  w.backups.get(id).verified_at = null
  let r = await restoreFlow(w.p, { backup_id: id, mode: 'preview' }, 'a'); assert.equal(r.status, 422)
  w.backups.get(id).verified_at = 'now'; 
  r = await restoreFlow(w.p, { backup_id: 'bukan-uuid', mode: 'preview' }, 'a'); assert.equal(r.status, 400)
  r = await restoreFlow(w.p, { backup_id: uuid(999), mode: 'preview' }, 'a'); assert.equal(r.status, 422)
  // simulasikan baris BERHASIL dengan hash salah
  const id2 = await seed(w)
  w.backups.get(id2).sha256 = '0'.repeat(64)
  r = await restoreFlow(w.p, { backup_id: id2, mode: 'apply', password: 'benar', confirm: CONFIRM }, 'a')
  assert.equal(r.ok, false); assert.match(r.error, /Hash/); assert.equal(w.rpc.length, 0);
})
