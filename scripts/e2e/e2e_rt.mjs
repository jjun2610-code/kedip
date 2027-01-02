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

let rows = [{ id: 'a1', status: 'HADIR', check_in: '2027-01-02T00:10:00Z', method: 'RFID', kedip_students: { full_name: 'Ani' } }]
let counts = { HADIR: 1 }
let wsMsgs = [], serverWs = null, joinRef = null, joinTopic = null
await p.routeWebSocket(/realtime\/v1\/websocket/, ws => {
  serverWs = ws
  ws.onMessage(m => {
    const [jr, ref, topic, event, payload] = JSON.parse(m); wsMsgs.push(event + ' ' + topic)
    if (event === 'phx_join') {
      joinTopic = topic
      const pc = payload?.config?.postgres_changes || []
      ws.send(JSON.stringify([jr, ref, topic, 'phx_reply', { status: 'ok', response: { postgres_changes: pc.map((c, i) => ({ id: 100 + i, ...c })) } }]))
    }
    if (event === 'heartbeat') ws.send(JSON.stringify([null, ref, 'phoenix', 'phx_reply', { status: 'ok', response: {} }]))
  })
})
const SBF = SB
await p.route(SB + '/rest/v1/**', async r => {
  const req = r.request(), u = new URL(req.url()), path = u.pathname
  if (req.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
  const one = /vnd\.pgrst\.object/.test(req.headers()['accept'] || '')
  if (path.endsWith('/rest/v1/kedip_profiles')) return json(r, { id: 'u1', username: 'x', full_name: 'Admin', role: 'ADMIN', active: true, must_change_password: false, permissions: [] })
  if (path.endsWith('/rest/v1/kedip_settings')) return json(r, { id: 1, school_name: 'SDN', timezone: 'Asia/Jakarta', school_days: [1,2,3,4,5], attendance_mode: 'GABUNGAN', start_time: '06:30', late_tolerance_min: 30 })
  if (path.endsWith('/rpc/kedip_dashboard')) return json(r, { students: 4, teachers: 3, recorded: Object.values(counts).reduce((a, b) => a + b, 0), counts, holiday: null, is_school_day: true, trend: [], by_class: [] })
  if (path.endsWith('/rest/v1/kedip_attendance')) return json(r, rows)
  return json(r, one ? {} : [])
})
await p.route(SB + '/auth/**', r => json(r, { id: 'u1', aud: 'authenticated', role: 'authenticated', email: 'a@kedip.local' }))
await p.goto(BASE + '/dashboard'); await p.waitForTimeout(3000)
const out = {}
const box = () => p.locator('div.card:has-text("Aktivitas terbaru")').innerText().then(t => t.replace(/\n+/g, ' | '))
out.awal = await box()
out.indikator1 = await p.getByTestId('live').innerText()
out.subscribe = wsMsgs.filter(x => x.startsWith('phx_join'))
// ESP32 mengirim presensi baru -> server mendorong perubahan
rows = [{ id: 'a2', status: 'TERLAMBAT', check_in: '2027-01-02T00:50:00Z', method: 'RFID', kedip_students: { full_name: 'Budi' } }, ...rows]; counts = { HADIR: 1, TERLAMBAT: 1 }
serverWs.send(JSON.stringify([null, null, joinTopic, 'postgres_changes', { ids: [100], data: { schema: 'public', table: 'kedip_attendance', commit_timestamp: '2027-01-02T00:50:00Z', type: 'INSERT', record: { id: 'a2', att_date: '2027-01-02' }, columns: [], errors: null } }]))
await p.waitForTimeout(1200)
out.setelahPush = await box()
out.kartuTerlambat = await p.getByRole('button', { name: /^Terlambat:/ }).getAttribute('aria-label')
out.errs = errs
console.log(JSON.stringify(out, null, 1)); await b.close()
