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


const patches = []
await p.route(SB + '/**', async r => {
  const req = r.request(), u = new URL(req.url()), path = u.pathname
  if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
  const one = /vnd\.pgrst\.object/.test(req.headers()['accept'] || '')
  if (path.endsWith('/auth/v1/user')) return json(r, { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'a@kedip.local' })
  if (path.endsWith('/rest/v1/kedip_profiles')) return json(r, { id: 'u1', username: 'x', full_name: 'Admin', role: 'ADMIN', active: true, must_change_password: false, permissions: [] })
  if (path.endsWith('/rest/v1/kedip_settings')) {
    if (req.method() === 'PATCH') { patches.push(JSON.parse(req.postData())); return json(r, [], 204) }
    return json(r, { id: 1, school_name: 'SDN Tanjung Baru', school_address: 'x', principal_name: '', principal_nip: '', academic_year: '2026/2027', semester: 1, timezone: 'Asia/Jakarta', school_days: [1,2,3,4,5], attendance_mode: 'GABUNGAN', start_time: '07:00', late_tolerance_min: 0 })
  }
  return json(r, one ? {} : [])
})
await p.goto(BASE + '/pengaturan'); await p.waitForTimeout(2500)
const out = {}
out.ada = await p.getByText('Kop surat laporan').count()
out.pratinjau = (await p.locator('[aria-label="Pratinjau kop surat"]').innerText()).replace(/\n+/g, ' | ')
const inp = p.locator('input.input[maxlength="120"]').nth(3)
await inp.fill('SD NEGERI TANJUNG BARU 2')
out.pratinjauBerubah = (await p.locator('[aria-label="Pratinjau kop surat"]').innerText()).includes('TANJUNG BARU 2')
await p.locator('div.card:has-text("Kop surat laporan")').scrollIntoViewIfNeeded()
await p.locator('[aria-label="Pratinjau kop surat"]').screenshot({ path: 'kop_prev.png' })
await p.getByRole('button', { name: /Simpan kop surat/ }).click(); await p.waitForTimeout(800)
out.simpan = patches.find(x => x.kop)?.kop
out.errs = errs.filter(e => !/ERR_TUNNEL|Failed to load resource/.test(e))
console.log(JSON.stringify(out, null, 1)); await b.close()
