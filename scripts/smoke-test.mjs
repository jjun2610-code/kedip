// Uji end-to-end login siswa NISN terhadap Supabase PRODUKSI. Hanya dijalankan dari GitHub Actions
// (workflow smoke-test.yml, environment "produksi", cabang main).
//
// Prinsip keselamatan:
//  - Semua data uji memakai identitas unik per run: nama siswa "UJI-OTOMATIS-<run>-<percobaan>" dan
//    NISN 999 + 7 digit yang diturunkan dari run ID (sehingga langkah pembersihan dapat menghitungnya ulang).
//  - Sebelum mengubah/menghapus akun atau siswa, kepemilikan DIVERIFIKASI (NISN + nama + hubungan akun-siswa).
//    Bila tidak pasti, tidak ada yang diubah/dihapus.
//  - Siswa uji tidak dimasukkan ke kelas mana pun. Tidak ada pemanggilan yang menulis perangkat RFID.
//  - Password admin hanya dari environment; tidak dicetak, tidak ditulis ke berkas.
//
// Mode:  (tanpa argumen) = uji penuh + pembersihan | --cleanup = hanya pembersihan | --selftest = uji logika lokal (tanpa jaringan)
import { readFileSync, writeFileSync, existsSync } from 'node:fs'

const ALLOWED_URL = 'https://hpdbzayvfccuqmolpwxu.supabase.co'
const STATE_FILE = '.smoke-state.json' // hanya berisi identitas uji (bukan rahasia)
const MODE = process.argv.includes('--selftest') ? 'selftest' : process.argv.includes('--cleanup') ? 'cleanup' : 'run'
const DEADLINE_MS = 5 * 60 * 1000
const started = Date.now()

// ---------- fungsi murni (diuji oleh --selftest) ----------
export function identity(runId, attempt) {
  const rid = String(runId ?? '').replace(/\D/g, '')
  const att = String(attempt ?? '1').replace(/\D/g, '') || '1'
  if (!rid) throw new Error('GITHUB_RUN_ID tidak tersedia')
  // 7 digit dari run ID + percobaan; deterministik, sehingga pembersihan menghitung hal yang sama
  const n = (BigInt(rid) * 10n + BigInt(att.slice(-1))) % 10000000n
  return { runId: rid, attempt: att, nisn: '999' + String(n).padStart(7, '0'), marker: `UJI-OTOMATIS-${rid}-${att}` }
}
export function ownsStudent(s, id) { return !!s && s.nisn === id.nisn && s.full_name === id.marker && (s.class_id ?? null) === null && /^[0-9a-f-]{36}$/.test(s.id || '') }
export function ownsProfile(p, s, id) { return !!p && p.role === 'SISWA' && p.username === id.nisn && p.full_name === id.marker && p.student_id === s.id && /^[0-9a-f-]{36}$/.test(p.id || '') }
export function redact(text, secret) {
  let t = String(text ?? '')
  if (secret) t = t.split(secret).join('***')
  return t.replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g, '***jwt***')
}

if (MODE === 'selftest') {
  const bad = []
  const t = (n, c) => { console.log(`${c ? 'LULUS' : 'GAGAL'}  ${n}`); if (!c) bad.push(n) }
  const a = identity('12345678901', '1'), a2 = identity('12345678901', '1'), b = identity('12345678902', '1'), c = identity('12345678901', '2')
  t('NISN uji 10 digit, berawalan 999', /^999[0-9]{7}$/.test(a.nisn))
  t('Identitas deterministik untuk run yang sama', a.nisn === a2.nisn && a.marker === a2.marker)
  t('Run ID/percobaan berbeda menghasilkan NISN berbeda', a.nisn !== b.nisn && a.nisn !== c.nisn)
  t('Penanda memuat run ID dan percobaan', a.marker === 'UJI-OTOMATIS-12345678901-1')
  const s = { id: '11111111-1111-1111-1111-111111111111', nisn: a.nisn, full_name: a.marker, class_id: null }
  const p = { id: '22222222-2222-2222-2222-222222222222', role: 'SISWA', username: a.nisn, full_name: a.marker, student_id: s.id }
  t('Siswa uji dikenali sebagai milik uji', ownsStudent(s, a))
  t('Siswa asli (nama berbeda) TIDAK dikenali', !ownsStudent({ ...s, full_name: 'Agus' }, a))
  t('Siswa dengan NISN sama tetapi dalam kelas TIDAK dikenali', !ownsStudent({ ...s, class_id: '33333333-3333-3333-3333-333333333333' }, a))
  t('Siswa run lain TIDAK dikenali', !ownsStudent(s, b))
  t('Akun uji dikenali', ownsProfile(p, s, a))
  t('Akun asli dengan NISN sama (nama asli) TIDAK dikenali', !ownsProfile({ ...p, full_name: 'Agus' }, s, a))
  t('Akun yang tertaut siswa lain TIDAK dikenali', !ownsProfile({ ...p, student_id: '44444444-4444-4444-4444-444444444444' }, s, a))
  t('Akun ADMIN TIDAK dikenali', !ownsProfile({ ...p, role: 'ADMIN' }, s, a))
  t('Redaksi menyembunyikan password dan JWT', redact('pw=Rahasia123 tok=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.abc', 'Rahasia123') === 'pw=*** tok=***jwt***')
  console.log(`\n${bad.length ? 'ADA YANG GAGAL' : 'Semua pemeriksaan logika lulus'}`)
  process.exit(bad.length ? 1 : 0)
}

// ---------- penjagaan lingkungan ----------
const fail = (msg, code = 2) => { console.error('DIBATALKAN: ' + msg); process.exit(code) }
const env = Object.fromEntries(readFileSync('.env.production', 'utf8').split('\n').filter((l) => l.includes('=')).map((l) => [l.split('=')[0], l.slice(l.indexOf('=') + 1).trim()]))
const URL = env.VITE_SUPABASE_URL, ANON = env.VITE_SUPABASE_ANON_KEY
if (URL !== ALLOWED_URL) fail('URL Supabase bukan proyek KEDIP yang diizinkan')
if (process.env.GITHUB_ACTIONS !== 'true') fail('hanya boleh dijalankan dari GitHub Actions')
if (process.env.GITHUB_REF !== 'refs/heads/main') fail('hanya boleh dijalankan dari cabang main')
if (process.env.GITHUB_EVENT_NAME !== 'workflow_dispatch') fail('hanya boleh dijalankan manual (workflow_dispatch)')
const ADMIN_PW = process.env.KEDIP_ADMIN_PASSWORD
if (!ADMIN_PW) fail('KEDIP_ADMIN_PASSWORD kosong')
const ID = identity(process.env.GITHUB_RUN_ID, process.env.GITHUB_RUN_ATTEMPT)
const strong = 'Biru' + String(Math.floor(Math.random() * 9e5 + 1e5)) + 'x'

// Pembersihan: hanya objek yang kepemilikannya TERBUKTI milik run ini.
let cleaning = false
const log = (...a) => console.log(redact(a.join(' '), ADMIN_PW))
const results = []
const check = (name, ok, extra = '') => { results.push({ name, ok }); log(`${ok ? 'LULUS' : 'GAGAL'}  ${name}${extra ? '  [' + String(extra).slice(0, 140) + ']' : ''}`) }
const guardTime = () => { if (!cleaning && Date.now() - started > DEADLINE_MS) throw new Error('batas waktu 5 menit terlampaui') }
const sig = () => AbortSignal.timeout(20000)
const fn = async (name, body, token) => {
  guardTime()
  const r = await fetch(`${URL}/functions/v1/${name}`, { method: 'POST', signal: sig(), headers: { 'Content-Type': 'application/json', apikey: ANON, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })
  return { status: r.status, j: await r.json().catch(() => ({})) }
}
const rest = async (path, token, opts = {}) => {
  guardTime()
  const r = await fetch(`${URL}/rest/v1/${path}`, { ...opts, signal: sig(), headers: { apikey: ANON, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'return=representation', ...(opts.headers || {}) } })
  return { status: r.status, j: await r.json().catch(() => null) }
}
const enc = encodeURIComponent
const saveState = (extra) => { const st = { ...ID, ...(existsSync(STATE_FILE) ? JSON.parse(readFileSync(STATE_FILE, 'utf8')) : {}), ...extra }; writeFileSync(STATE_FILE, JSON.stringify(st)) }

async function adminLogin() {
  const a = await fn('auth-login', { username: 'admin', password: ADMIN_PW })
  return a.status === 200 && a.j.session?.access_token ? a.j.session.access_token : null
}

async function cleanup(adminTok) {
  if (cleaning) return 0
  cleaning = true
  let problems = 0
  try {
    const sr = await rest(`kedip_students?select=id,nisn,full_name,class_id&nisn=eq.${enc(ID.nisn)}`, adminTok)
    const students = Array.isArray(sr.j) ? sr.j : []
    const pr = await rest(`kedip_profiles?select=id,role,username,full_name,student_id&username=eq.${enc(ID.nisn)}`, adminTok)
    const profiles = Array.isArray(pr.j) ? pr.j : []
    if (sr.status >= 400 || pr.status >= 400) { log('PERINGATAN: pembacaan data pembersihan gagal; tidak ada yang dihapus'); return 1 }
    const mine = students.filter((s) => ownsStudent(s, ID))
    const foreign = students.filter((s) => !ownsStudent(s, ID))
    if (foreign.length) { log(`PERINGATAN: ${foreign.length} siswa ber-NISN uji tidak terbukti milik run ini; TIDAK dihapus`); problems++ }
    for (const p of profiles) {
      const s = mine.find((x) => x.id === p.student_id)
      if (s && ownsProfile(p, s, ID)) {
        const d = await fn('admin-users', { action: 'delete', id: p.id }, adminTok)
        log(`Akun uji ${d.status === 200 ? 'dihapus' : 'GAGAL dihapus (' + d.status + ')'}`); if (d.status !== 200) problems++
      } else if (p.full_name === ID.marker && p.role === 'SISWA' && !p.student_id) {
        // akun yatim milik run ini (siswa sudah terhapus): penanda nama + NISN + peran SISWA tanpa siswa
        const d = await fn('admin-users', { action: 'delete', id: p.id }, adminTok)
        log(`Akun uji yatim ${d.status === 200 ? 'dihapus' : 'GAGAL dihapus (' + d.status + ')'}`); if (d.status !== 200) problems++
      } else { log('PERINGATAN: akun ber-username uji tidak terbukti milik run ini; TIDAK dihapus'); problems++ }
    }
    for (const s of mine) {
      const d = await rest(`kedip_students?id=eq.${enc(s.id)}&nisn=eq.${enc(ID.nisn)}&full_name=eq.${enc(ID.marker)}&class_id=is.null`, adminTok, { method: 'DELETE' })
      log(`Siswa uji ${d.status < 300 ? 'dihapus' : 'GAGAL dihapus (' + d.status + ')'}`); if (d.status >= 300) problems++
    }
    // Pastikan benar-benar bersih
    const s2 = await rest(`kedip_students?select=id&nisn=eq.${enc(ID.nisn)}&full_name=eq.${enc(ID.marker)}`, adminTok)
    const p2 = await rest(`kedip_profiles?select=id&username=eq.${enc(ID.nisn)}&full_name=eq.${enc(ID.marker)}`, adminTok)
    const left = (s2.j?.length || 0) + (p2.j?.length || 0)
    log(left === 0 ? 'Pembersihan terverifikasi: tidak ada sisa data uji run ini' : `PERINGATAN: masih ada ${left} data uji run ini`)
    if (left) problems++
    // Informasi saja: sisa data uji dari run lain (tidak dihapus)
    const old = await rest(`kedip_students?select=id&nisn=like.999*&full_name=like.UJI-OTOMATIS-*&full_name=neq.${enc(ID.marker)}`, adminTok)
    if (old.j?.length) log(`INFO: ada ${old.j.length} data uji dari run lain; tidak disentuh (periksa manual)`)
  } catch (e) { log('PERINGATAN: pembersihan terganggu: ' + e.message); problems++ }
  return problems
}

// ---------- mode cleanup (langkah workflow if: always()) ----------
if (MODE === 'cleanup') {
  if (!existsSync(STATE_FILE)) { log('Tidak ada status uji: tidak ada yang dibersihkan'); process.exit(0) }
  const st = JSON.parse(readFileSync(STATE_FILE, 'utf8'))
  if (st.nisn !== ID.nisn || st.marker !== ID.marker) fail('status uji bukan milik run ini')
  if (!st.mutated) { log('Uji belum membuat data apa pun: tidak ada yang dibersihkan'); process.exit(0) }
  const tok = await adminLogin()
  if (!tok) fail('login admin untuk pembersihan gagal; periksa data uji manual (NISN ' + ID.nisn + ')', 1)
  const pr = await cleanup(tok)
  process.exit(pr ? 1 : 0)
}

// ---------- mode uji penuh ----------
let adminTok, studentId, profileId
const onSignal = async (sig) => { log(`Sinyal ${sig}: membersihkan`); if (adminTok) await cleanup(adminTok); process.exit(130) }
process.on('SIGINT', () => onSignal('SIGINT'))
process.on('SIGTERM', () => onSignal('SIGTERM'))
saveState({ mutated: false })
try {
  adminTok = await adminLogin()
  check('Admin login via auth-login', !!adminTok)
  if (!adminTok) throw new Error('login admin gagal; berhenti (hanya satu percobaan)')

  // Pastikan NISN uji tidak bentrok dengan data apa pun sebelum membuat sesuatu
  const sCol = await rest(`kedip_students?select=id&nisn=eq.${enc(ID.nisn)}`, adminTok)
  const pCol = await rest(`kedip_profiles?select=id&username=eq.${enc(ID.nisn)}`, adminTok)
  if (sCol.status !== 200 || pCol.status !== 200) throw new Error('pemeriksaan bentrok gagal; berhenti')
  if (sCol.j.length || pCol.j.length) throw new Error('NISN uji sudah dipakai data lain; berhenti tanpa menyentuh apa pun')
  check('NISN uji tidak bentrok dengan data yang ada', true)

  saveState({ mutated: true }) // mulai saat ini pembersihan harus berjalan
  const ins = await rest('kedip_students', adminTok, { method: 'POST', body: JSON.stringify({ nisn: ID.nisn, full_name: ID.marker, gender: 'L' }) })
  const created = ins.j?.[0]
  if (ins.status >= 300 || !ownsStudent(created, ID)) throw new Error(`penambahan siswa uji gagal/tidak sesuai (status ${ins.status}); berhenti`)
  studentId = created.id
  check('Admin menambah siswa uji (tanpa kelas)', true)

  const b = await fn('admin-users', { action: 'bulk_student_accounts', student_ids: [studentId] }, adminTok)
  check('Akun siswa dibuat otomatis (NISN)', b.status === 200 && b.j.created === 1, JSON.stringify(b.j))
  const b2 = await fn('admin-users', { action: 'bulk_student_accounts', student_ids: [studentId] }, adminTok)
  check('Pembuatan akun ganda tidak membuat akun kedua', b2.j.created === 0)

  const prof = await rest(`kedip_profiles?select=id,role,username,full_name,student_id,must_change_password&username=eq.${enc(ID.nisn)}`, adminTok)
  const p = prof.j?.[0]
  if (!p || prof.j.length !== 1 || !ownsProfile(p, created, ID)) throw new Error('akun uji tidak terbukti milik run ini; berhenti tanpa mengubahnya')
  profileId = p.id
  check('Akun uji terverifikasi milik run ini', true)
  check('Profil siswa: wajib ganti password = true', p.must_change_password === true)

  const l1 = await fn('auth-login', { username: ID.nisn, password: ID.nisn })
  check('Siswa login dengan NISN/NISN', l1.status === 200 && l1.j.must_change_password === true)
  const t1 = l1.j.session?.access_token
  const s1 = await rest('kedip_students?select=id', t1)
  check('Sebelum ganti password: tidak bisa membaca data siswa', Array.isArray(s1.j) && s1.j.length === 0, `baris ${s1.j?.length}`)
  const noop = await fn('admin-users', { action: 'noop' }, t1) // probe tanpa efek: ditolak sebelum aksi diproses
  check('Siswa tidak bisa memanggil admin-users', noop.status === 403, `status ${noop.status}`)
  const weak = await fn('change-password', { current_password: ID.nisn, new_password: ID.nisn }, t1)
  check('Password baru = NISN ditolak', weak.status === 400, weak.j.error)
  const weak2 = await fn('change-password', { current_password: ID.nisn, new_password: 'abcdefgh' }, t1)
  check('Password tanpa angka ditolak', weak2.status === 400, weak2.j.error)
  const wrongCur = await fn('change-password', { current_password: 'salah123', new_password: strong }, t1)
  check('Password lama salah ditolak', wrongCur.status === 400, wrongCur.j.error)
  const ok = await fn('change-password', { current_password: ID.nisn, new_password: strong }, t1)
  check('Ganti password berhasil', ok.status === 200 && ok.j.ok === true, ok.j.error)
  const old = await fn('auth-login', { username: ID.nisn, password: ID.nisn })
  check('Password lama (NISN) tidak berlaku lagi', old.status === 401)

  const l2 = await fn('auth-login', { username: ID.nisn, password: strong })
  check('Login dengan password baru; tidak wajib ganti lagi', l2.status === 200 && l2.j.must_change_password === false)
  const t2 = l2.j.session?.access_token
  const own = await rest('kedip_students?select=id,nisn', t2)
  check('Siswa hanya melihat 1 siswa (dirinya)', own.j?.length === 1 && own.j[0].nisn === ID.nisn, `baris ${own.j?.length}`)
  const upd = await rest(`kedip_students?id=eq.${studentId}`, t2, { method: 'PATCH', body: JSON.stringify({ gender: 'P' }) })
  check('Siswa tidak bisa mengubah data siswa', Array.isArray(upd.j) ? upd.j.length === 0 : upd.status >= 400)
  const self = await rest(`kedip_profiles?id=eq.${profileId}`, t2, { method: 'PATCH', body: JSON.stringify({ role: 'ADMIN' }) })
  check('Siswa tidak bisa menaikkan perannya', Array.isArray(self.j) ? self.j.length === 0 : self.status >= 400)
  const prof2 = await rest('kedip_profiles?select=id', t2)
  check('Siswa hanya melihat profilnya sendiri', prof2.j?.length === 1)
  // Pemeriksaan baca-saja (tidak ada penulisan perangkat RFID)
  const devs = await rest('kedip_devices?select=id', t2)
  check('Siswa tidak bisa membaca daftar perangkat RFID', Array.isArray(devs.j) ? devs.j.length === 0 : devs.status >= 400)
  const usage = await rest('rpc/kedip_db_usage', t2, { method: 'POST', body: '{}' })
  check('Siswa tidak bisa memanggil fungsi khusus Admin (baca-saja)', usage.status >= 400)

  let last
  for (let i = 0; i < 5; i++) last = await fn('auth-login', { username: ID.nisn, password: 'salah' + i })
  check('5 kali salah mengunci akun', last.status === 429, `status ${last.status}`)
  const locked = await fn('auth-login', { username: ID.nisn, password: strong })
  check('Saat terkunci, password benar pun ditolak', locked.status === 429)

  const rs = await fn('admin-users', { action: 'reset_student_password', id: profileId }, adminTok)
  check('Admin reset akun siswa', rs.status === 200 && rs.j.ok, rs.j.error)
  const l3 = await fn('auth-login', { username: ID.nisn, password: ID.nisn })
  check('Setelah reset: kunci terbuka, login NISN, wajib ganti password', l3.status === 200 && l3.j.must_change_password === true, `status ${l3.status}`)
  const dis = await fn('admin-users', { action: 'set_active', id: profileId, active: false }, adminTok)
  check('Admin menonaktifkan akun', dis.status === 200)
  const l4 = await fn('auth-login', { username: ID.nisn, password: ID.nisn })
  check('Akun nonaktif tidak bisa login', l4.status === 403, `status ${l4.status}`)
  const stale = await rest('kedip_students?select=id', l3.j.session?.access_token)
  check('Token lama akun nonaktif tidak membaca data', Array.isArray(stale.j) ? stale.j.length === 0 : stale.status >= 400)
} catch (e) {
  log('Pengujian terhenti: ' + e.message)
  results.push({ name: 'terhenti', ok: false })
} finally {
  if (adminTok) { const pr = await cleanup(adminTok); if (pr) results.push({ name: 'pembersihan bermasalah', ok: false }) }
}
const bad = results.filter((r) => !r.ok).length
log(`\n${results.length - bad}/${results.length} lulus`)
process.exit(bad ? 1 : 0)
