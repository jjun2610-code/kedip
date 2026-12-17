import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { authEmail, isEmailIdentity, newUsernameError, normalizeIdentity, validIdentity } from '../admin-users/identity.ts'

test('normalisasi: huruf besar/kecil bebas, spasi tepi dibuang, akhiran @kedip.local dilepas', () => {
  assert.equal(normalizeIdentity('  Budi.Santoso@Gmail.COM '), 'budi.santoso@gmail.com')
  assert.equal(normalizeIdentity('Admin@kedip.local'), 'admin')
  assert.equal(normalizeIdentity(null), '')
})
test('email Gmail valid; format salah ditolak', () => {
  for (const ok of ['budi@gmail.com', 'budi.s+kelas1@gmail.com', 'a_b-c@sub.belajar.id', 'guru123@gmail.com']) assert.ok(isEmailIdentity(ok), ok)
  for (const bad of ['', 'budi', 'budi@', '@gmail.com', 'budi@gmail', 'bu di@gmail.com', 'budi@@gmail.com', 'budi@gmail..com', 'budi@-gmail.com', 'a'.repeat(65) + '@gmail.com', 'x@' + 'a'.repeat(100) + '.com', 'budi@gmail.com;x', "b'udi@gmail.com"]) assert.ok(!isEmailIdentity(bad), bad)
})
test('akun baru: staf wajib email; siswa tetap NISN/legacy; akun lama tetap bisa login', () => {
  assert.equal(newUsernameError('GURU', 'budi@gmail.com'), null)
  assert.match(newUsernameError('GURU', 'budi.guru'), /email/)
  assert.match(newUsernameError('ADMIN', 'admin'), /email/)
  assert.equal(newUsernameError('SISWA', '0123456789'), null)
  assert.ok(newUsernameError('SISWA', 'budi@gmail.com'))
  assert.ok(validIdentity('admin') && validIdentity('0123456789') && validIdentity('budi@gmail.com') && !validIdentity('A B'))
})
test('alamat Supabase Auth: email asli bila sudah email, selain itu alamat internal (akun lama tidak berubah)', () => {
  assert.equal(authEmail('budi@gmail.com'), 'budi@gmail.com')
  assert.equal(authEmail('admin'), 'admin@kedip.local')
  assert.equal(authEmail('0123456789'), '0123456789@kedip.local')
})
test('salinan identity.ts di admin-users dan auth-login identik', () => {
  assert.equal(readFileSync(new URL('../admin-users/identity.ts', import.meta.url), 'utf8'), readFileSync(new URL('../auth-login/identity.ts', import.meta.url), 'utf8'))
})
