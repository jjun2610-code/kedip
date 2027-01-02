import { createRequire } from 'module'
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR ? process.env.PLAYWRIGHT_DIR + '/' : import.meta.url)('playwright')
const BASE = 'http://localhost:5199'
const SB = 'https://hpdbzayvfccuqmolpwxu.supabase.co'
const ROLE = process.env.ROLE || 'ADMIN'
const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: 390, height: 900 } })
await ctx.addInitScript(() => { localStorage.setItem('kedip-auth', JSON.stringify({ access_token: 'x.y.z', refresh_token: 'r', token_type: 'bearer', expires_in: 99999, expires_at: Math.floor(Date.now()/1000) + 99999, user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'a@kedip.local', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01' } })) })
const p = await ctx.newPage(); const errs = []
p.on('pageerror', e => errs.push('PAGEERR ' + e.message))
const json = (r, body, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) })
const S = (id, n, c, st = 'AKTIF') => ({ id, full_name: n, status: st, kedip_classes: { name: c } })
const studs = [S('s1','Ani','1A'), S('s2','Budi','1A'), S('s3','Citra','1A'), S('s4','Dodi','1A')]
const att = [
 { id: 'a1', student_id: 's1', status: 'HADIR', check_in: '2027-01-01T00:10:00Z', method: 'RFID', kedip_students: { full_name: 'Ani', status: 'AKTIF', kedip_classes: { name: '1A' } } },
 { id: 'a2', student_id: 's2', status: 'TERLAMBAT', check_in: '2027-01-01T00:50:00Z', method: 'QR', kedip_students: { full_name: 'Budi', status: 'AKTIF', kedip_classes: { name: '1A' } } },
]
const urls = []
await p.route(SB + '/**', async r => {
  const req = r.request(), u = new URL(req.url()), path = u.pathname
  if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
  const one = /vnd\.pgrst\.object/.test(req.headers()['accept'] || '')
  if (path.endsWith('/auth/v1/user')) return json(r, { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'a@kedip.local' })
  if (path.endsWith('/rest/v1/kedip_profiles')) return json(r, { id: 'u1', username: 'x', full_name: ROLE === 'GURU' ? 'Bu Guru' : 'Admin', role: ROLE, active: true, must_change_password: false, permissions: [] })
  if (path.endsWith('/rest/v1/kedip_settings')) return json(r, { id: 1, school_name: 'SDN Tanjung Baru', timezone: 'Asia/Jakarta', school_days: [1,2,3,4,5], attendance_mode: 'GABUNGAN', start_time: '06:30', late_tolerance_min: 30, qr_login_enabled: true })
  if (path.endsWith('/rpc/kedip_dashboard')) return json(r, { students: 4, teachers: ROLE === 'GURU' ? null : 3, recorded: 2, counts: { HADIR: 1, TERLAMBAT: 1 }, holiday: null, is_school_day: true, trend: [], by_class: [{ id: 'c1', name: '1A', total: 4, hadir: 1, terlambat: 1, sakit: 0, izin: 0, alfa: 0, cabut: 0 }] })
  if (path.endsWith('/rest/v1/kedip_attendance')) { urls.push(u.search); const st = /status=in\.\(([^)]*)\)/.exec(decodeURIComponent(u.search)); if (/select=id%2Cstudent_id/.test(u.search)) return json(r, att.map(a => ({ id: a.id, student_id: a.student_id }))); const want = st ? st[1].split(',') : []; return json(r, att.filter(a => !want.length || want.includes(a.status))) }
  if (path.endsWith('/rest/v1/kedip_students')) return json(r, studs)
  return json(r, one ? {} : [])
})
await p.goto(BASE + '/dashboard'); await p.waitForTimeout(2500)
const out = { role: ROLE }
const tiles = await p.locator('button.card').count(); out.tileKlik = tiles
out.tileStatik = await p.locator('div.card:has-text("Jumlah guru")').count()
await p.getByRole('button', { name: /^Hadir:/ }).click(); await p.waitForTimeout(800)
out.hadir = (await p.locator('[role=dialog]').innerText()).replace(/\n+/g, ' | ')
await p.keyboard.press('Escape')
await p.getByRole('button', { name: /^Terlambat:/ }).click(); await p.waitForTimeout(800)
out.terlambat = (await p.locator('[role=dialog]').innerText()).replace(/\n+/g, ' | ')
await p.keyboard.press('Escape')
await p.getByRole('button', { name: /^Belum tercatat:/ }).click(); await p.waitForTimeout(800)
out.belum = (await p.locator('[role=dialog]').innerText()).replace(/\n+/g, ' | ')
await p.getByRole('button', { name: 'Buka Presensi' }).click(); await p.waitForTimeout(800); out.setelahBuka = new URL(p.url()).pathname
await p.goto(BASE + '/dashboard'); await p.waitForTimeout(1500)
await p.getByRole('button', { name: /^Jumlah siswa:/ }).click(); await p.waitForTimeout(800); out.siswa = new URL(p.url()).pathname
await p.goto(BASE + '/dashboard'); await p.waitForTimeout(1500)
await p.getByRole('button', { name: /^Jumlah kelas:/ }).click(); await p.waitForTimeout(800); out.kelas = new URL(p.url()).pathname
out.errs = errs
console.log(JSON.stringify(out, null, 1)); await b.close()
