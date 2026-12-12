// Uji end-to-end login siswa NISN terhadap Supabase produksi. Dijalankan dari GitHub Actions.
// Membuat 1 siswa uji (NISN awalan 999), menguji alur, lalu menghapusnya. Tidak menyentuh data lain.
import { readFileSync } from 'node:fs'
const env = Object.fromEntries(readFileSync('.env.production', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).trim()]))
const URL = env.VITE_SUPABASE_URL, ANON = env.VITE_SUPABASE_ANON_KEY
const ADMIN_PW = process.env.KEDIP_ADMIN_PASSWORD
if (!ADMIN_PW) { console.error('KEDIP_ADMIN_PASSWORD kosong'); process.exit(2) }
const results = []
const check = (name, ok, extra = '') => { results.push({ name, ok }); console.log(`${ok ? 'LULUS' : 'GAGAL'}  ${name}${extra ? '  [' + extra + ']' : ''}`) }
const fn = async (name, body, token) => {
  const r = await fetch(`${URL}/functions/v1/${name}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: ANON, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })
  return { status: r.status, j: await r.json().catch(() => ({})) }
}
const rest = async (path, token, opts = {}) => {
  const r = await fetch(`${URL}/rest/v1/${path}`, { ...opts, headers: { apikey: ANON, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(opts.headers || {}) } })
  return { status: r.status, j: await r.json().catch(() => null) }
}
const nisn = '999' + String(Math.floor(Math.random() * 1e7)).padStart(7, '0')
const strong = 'Biru' + Math.floor(Math.random() * 9e5 + 1e5) + 'x'
let adminTok, studentId, profileId
try {
  const a = await fn('auth-login', { username: 'admin', password: ADMIN_PW })
  check('Admin login via auth-login', a.status === 200 && a.j.session, `status ${a.status}`)
  adminTok = a.j.session?.access_token
  if (!adminTok) throw new Error('admin login gagal; hentikan')
  const cls = await rest('kedip_classes?select=id&limit=1', adminTok)
  const ins = await rest('kedip_students', adminTok, { method: 'POST', body: JSON.stringify({ nisn, full_name: 'UJI OTOMATIS', gender: 'L', class_id: cls.j?.[0]?.id ?? null }) })
  studentId = ins.j?.[0]?.id
  check('Admin menambah siswa uji', !!studentId, `status ${ins.status}`)
  const b = await fn('admin-users', { action: 'bulk_student_accounts', student_ids: [studentId] }, adminTok)
  check('Akun siswa dibuat otomatis (NISN)', b.status === 200 && b.j.created === 1, JSON.stringify(b.j))
  const b2 = await fn('admin-users', { action: 'bulk_student_accounts', student_ids: [studentId] }, adminTok)
  check('Pembuatan akun ganda tidak membuat akun kedua', b2.j.created === 0)
  const prof = await rest(`kedip_profiles?select=id,must_change_password,active&username=eq.${nisn}`, adminTok)
  profileId = prof.j?.[0]?.id
  check('Profil siswa: wajib ganti password = true', prof.j?.[0]?.must_change_password === true)

  const l1 = await fn('auth-login', { username: nisn, password: nisn })
  check('Siswa login dengan NISN/NISN', l1.status === 200 && l1.j.must_change_password === true)
  const t1 = l1.j.session?.access_token
  const s1 = await rest('kedip_students?select=id', t1)
  check('Sebelum ganti password: tidak bisa membaca data siswa', Array.isArray(s1.j) && s1.j.length === 0, `baris ${s1.j?.length}`)
  const adminFn = await fn('admin-users', { action: 'create', username: 'x', role: 'ADMIN', password: 'abcdefgh1', full_name: 'x' }, t1)
  check('Siswa tidak bisa memanggil admin-users', adminFn.status === 403, `status ${adminFn.status}`)
  const weak = await fn('change-password', { current_password: nisn, new_password: nisn }, t1)
  check('Password baru = NISN ditolak', weak.status === 400, weak.j.error)
  const weak2 = await fn('change-password', { current_password: nisn, new_password: 'abcdefgh' }, t1)
  check('Password tanpa angka ditolak', weak2.status === 400, weak2.j.error)
  const wrongCur = await fn('change-password', { current_password: 'salah123', new_password: strong }, t1)
  check('Password lama salah ditolak', wrongCur.status === 400, wrongCur.j.error)
  const ok = await fn('change-password', { current_password: nisn, new_password: strong }, t1)
  check('Ganti password berhasil', ok.status === 200 && ok.j.ok === true, ok.j.error)
  const old = await fn('auth-login', { username: nisn, password: nisn })
  check('Password lama (NISN) tidak berlaku lagi', old.status === 401)

  const l2 = await fn('auth-login', { username: nisn, password: strong })
  check('Login dengan password baru; tidak wajib ganti lagi', l2.status === 200 && l2.j.must_change_password === false)
  const t2 = l2.j.session?.access_token
  const own = await rest('kedip_students?select=id,nisn', t2)
  check('Siswa hanya melihat 1 siswa (dirinya)', own.j?.length === 1 && own.j[0].nisn === nisn, `baris ${own.j?.length}`)
  const upd = await rest(`kedip_students?id=eq.${studentId}`, t2, { method: 'PATCH', body: JSON.stringify({ full_name: 'DIUBAH' }) })
  check('Siswa tidak bisa mengubah data siswa', Array.isArray(upd.j) ? upd.j.length === 0 : upd.status >= 400)
  const self = await rest(`kedip_profiles?id=eq.${profileId}`, t2, { method: 'PATCH', body: JSON.stringify({ role: 'ADMIN' }) })
  check('Siswa tidak bisa menaikkan perannya', Array.isArray(self.j) ? self.j.length === 0 : self.status >= 400)
  const prof2 = await rest('kedip_profiles?select=id', t2)
  check('Siswa hanya melihat profilnya sendiri', prof2.j?.length === 1)
  const dev = await rest('rpc/kedip_create_device', t2, { method: 'POST', body: JSON.stringify({ p_name: 'x' }) })
  check('Siswa tidak bisa membuat perangkat RFID', dev.status >= 400)

  let last
  for (let i = 0; i < 5; i++) last = await fn('auth-login', { username: nisn, password: 'salah' + i })
  check('5 kali salah mengunci akun', last.status === 429, `status ${last.status}`)
  const locked = await fn('auth-login', { username: nisn, password: strong })
  check('Saat terkunci, password benar pun ditolak', locked.status === 429)

  const rs = await fn('admin-users', { action: 'reset_student_password', id: profileId }, adminTok)
  check('Admin reset akun siswa', rs.status === 200 && rs.j.ok, rs.j.error)
  const l3 = await fn('auth-login', { username: nisn, password: nisn })
  check('Setelah reset: kunci terbuka, login NISN, wajib ganti password', l3.status === 200 && l3.j.must_change_password === true, `status ${l3.status}`)
  const dis = await fn('admin-users', { action: 'set_active', id: profileId, active: false }, adminTok)
  check('Admin menonaktifkan akun', dis.status === 200)
  const l4 = await fn('auth-login', { username: nisn, password: nisn })
  check('Akun nonaktif tidak bisa login', l4.status === 403, `status ${l4.status}`)
  const stale = await rest('kedip_students?select=id', l3.j.session?.access_token)
  check('Token lama akun nonaktif tidak membaca data', Array.isArray(stale.j) ? stale.j.length === 0 : stale.status >= 400)
} catch (e) {
  console.error('Pengujian terhenti:', e.message)
  results.push({ name: 'terhenti', ok: false })
} finally {
  if (adminTok && profileId) await fn('admin-users', { action: 'delete', id: profileId }, adminTok)
  if (adminTok && studentId) await rest(`kedip_students?id=eq.${studentId}`, adminTok, { method: 'DELETE' })
  console.log('Pembersihan data uji selesai')
}
const bad = results.filter((r) => !r.ok).length
console.log(`\n${results.length - bad}/${results.length} lulus`)
process.exit(bad ? 1 : 0)
