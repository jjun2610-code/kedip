import { createRequire } from 'module'
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR ? process.env.PLAYWRIGHT_DIR + '/' : import.meta.url)('playwright')
const BASE = 'http://localhost:5199'
const SB = 'https://hpdbzayvfccuqmolpwxu.supabase.co'
const ROLE = 'ADMIN'
const b = await chromium.launch()
const ctx = await b.newContext({ viewport: { width: 390, height: 900 } })
await ctx.addInitScript(() => { localStorage.setItem('kedip-auth', JSON.stringify({ access_token: 'x.y.z', refresh_token: 'r', token_type: 'bearer', expires_in: 99999, expires_at: Math.floor(Date.now()/1000) + 99999, user: { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'a@kedip.local', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01' } })) })
const p = await ctx.newPage(); const errs = []
p.on('pageerror', e => errs.push('PAGEERR ' + e.message))
const json = (r, body, status = 200) => r.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) })

let store = [{ att_date: '2027-08-17', name: 'HUT RI' }]
const posts = [], dels = []
await p.route(SB + '/**', async r => {
  const req = r.request(), u = new URL(req.url()), path = u.pathname
  if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
  const one = /vnd\.pgrst\.object/.test(req.headers()['accept'] || '')
  if (path.endsWith('/auth/v1/user')) return json(r, { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'a@kedip.local' })
  if (path.endsWith('/rest/v1/kedip_profiles')) return json(r, { id: 'u1', username: 'x', full_name: 'Admin', role: 'ADMIN', active: true, must_change_password: false, permissions: [] })
  if (path.endsWith('/rest/v1/kedip_settings')) return json(r, { id: 1, school_name: 'SDN', timezone: 'Asia/Jakarta', school_days: [1,2,3,4,5], attendance_mode: 'GABUNGAN', start_time: '06:30', late_tolerance_min: 30 })
  if (path.endsWith('/rest/v1/kedip_holidays')) {
    if (req.method() === 'POST') { const b = JSON.parse(req.postData()); posts.push(b); store = store.concat(b); return json(r, [], 201) }
    if (req.method() === 'DELETE') { dels.push(u.search); store = store.filter(x => x.name !== 'Libur Semester Ganjil'); return json(r, [], 204) }
    return json(r, [...store].sort((a, b) => a.att_date < b.att_date ? 1 : -1))
  }
  return json(r, one ? {} : [])
})
p.on('dialog', d => d.accept())
await p.goto(BASE + '/pengaturan'); await p.waitForTimeout(2000)
await p.getByRole('button', { name: /Hari Libur|Libur/ }).first().click(); await p.waitForTimeout(500)
const dates = p.locator('input[type=date]')
const nm = p.locator('input[placeholder^=Keterangan]')
const out = {}
await dates.nth(0).fill('2027-03-11'); await nm.fill('Tanggal merah A'); await p.getByRole('button', { name: /Tambah/ }).click(); await p.waitForTimeout(700)
out.kolom1Saja = posts[0]?.map(x => x.att_date)
await dates.nth(1).fill('2027-03-12'); await nm.fill('Tanggal merah B'); await p.getByRole('button', { name: /Tambah/ }).click(); await p.waitForTimeout(700)
out.kolom2Saja = posts[1]?.map(x => x.att_date)
await dates.nth(0).fill('2027-10-03'); await dates.nth(1).fill('2027-10-01'); await nm.fill('Terbalik'); await p.getByRole('button', { name: /Tambah/ }).click(); await p.waitForTimeout(700)
out.terbalik = posts[2]?.map(x => x.att_date)
await nm.fill('Tanpa tanggal'); await p.getByRole('button', { name: /Tambah/ }).click(); await p.waitForTimeout(500)
out.tanpaTanggalPost = posts.length
out.daftar = (await p.locator('div.card').last().innerText()).replace(/\n+/g, ' | ')
out.errs = errs
console.log(JSON.stringify(out, null, 1)); await b.close()
