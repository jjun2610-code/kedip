import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Drive, DriveAuthError, DriveError, checkId } from '../drive-files/drive.ts'
import { fakeDrive } from './fakes.mjs'

const mk = (fd, rt = 'RT-OK') => new Drive({ clientId: 'cid', clientSecret: 'SECRET-XYZ', refreshToken: rt, fetch: fd.fetch })

test('drive.ts identik di drive-files dan backup-run', () => {
  assert.equal(readFileSync(new URL('../drive-files/drive.ts', import.meta.url), 'utf8'), readFileSync(new URL('../backup-run/drive.ts', import.meta.url), 'utf8'))
})
test('token dipakai ulang (1 permintaan token untuk banyak operasi)', async () => {
  const fd = fakeDrive(); const d = mk(fd)
  const f = await d.ensureFolder('KEDIP', null); await d.ensureFolder('X', f); await d.ensureFolder('Y', f)
  assert.equal(fd.calls.token, 1)
})
test('token kedaluwarsa diperbarui', async () => {
  const fd = fakeDrive(); let t = 0; const d = new Drive({ clientId: 'c', clientSecret: 's', refreshToken: 'RT-OK', fetch: fd.fetch, now: () => t })
  await d.ensureFolder('A', null); t = 3600_000; await d.ensureFolder('A', null)
  assert.equal(fd.calls.token, 2)
})
test('refresh token tidak valid -> DriveAuthError tanpa membocorkan rahasia', async () => {
  const d = mk(fakeDrive(), 'RT-BAD')
  await assert.rejects(d.ensureFolder('A', null), (e) => e instanceof DriveAuthError && e.name === 'DriveAuthError' && !/SECRET-XYZ|RT-BAD/.test(e.message))
})
test('ensureFolder idempoten dan nama dengan tanda kutip aman', async () => {
  const fd = fakeDrive(); const d = mk(fd)
  const a = await d.ensureFolder("O'Brien \\ KEDIP", null); const b = await d.ensureFolder("O'Brien \\ KEDIP", null)
  assert.equal(a, b); assert.equal([...fd.files.values()].filter((f) => f.folder).length, 1)
})
test('upload multipart lalu unduh: isi identik (termasuk byte biner)', async () => {
  const fd = fakeDrive(); const d = mk(fd); const root = await d.ensureFolder('KEDIP', null)
  const bytes = new Uint8Array(1000); for (let i = 0; i < 1000; i++) bytes[i] = (i * 31) & 255
  const up = await d.upload('a.bin', 'application/octet-stream', bytes, root)
  assert.deepEqual(await d.download(up.id), bytes)
  assert.equal(fd.files.get(up.id).parents[0], root)
})
test('401 -> token diminta ulang sekali', async () => {
  const fd = fakeDrive(); const d = mk(fd); await d.ensureFolder('A', null); d.tok = 'BAD'
  await d.ensureFolder('A', null); assert.equal(fd.calls.token, 2)
})
test('ID Drive divalidasi (anti injeksi path)', async () => {
  assert.throws(() => checkId('../../x'), DriveError)
  await assert.rejects(mk(fakeDrive()).download('a/b?alt=x'), DriveError)
})
test('galat Drive tidak memuat token', async () => {
  const fd = fakeDrive({ failUpload: true }); const d = mk(fd); const r = await d.ensureFolder('K', null)
  await assert.rejects(d.upload('a', 'image/png', new Uint8Array(3), r), (e) => e instanceof DriveError && e.status === 403 && !/AT-/.test(e.message))
})
