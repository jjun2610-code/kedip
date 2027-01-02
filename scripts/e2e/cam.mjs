import { createRequire } from 'module'
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR ? process.env.PLAYWRIGHT_DIR + '/' : import.meta.url)('playwright')
const b = await chromium.launch({ args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream'] })
const ctx = await b.newContext({ permissions:['camera'] }); const p = await ctx.newPage()
const errs=[]; p.on('pageerror', e=>errs.push(e.message))
await p.goto('http://localhost:5199/login'); await p.waitForTimeout(1500)
const r = await p.evaluate(async () => {
  const real = navigator.mediaDevices.enumerateDevices.bind(navigator.mediaDevices)
  const list = await real()
  const cam = list.find(d=>d.kind==='videoinput')
  navigator.mediaDevices.enumerateDevices = async () => [cam, { kind:'videoinput', deviceId:'palsu123', label:'USB Webcam Tambahan', groupId:'x' }]
  const React = (await import('/node_modules/.vite/deps/react.js')).default
  const rd = await import('/node_modules/.vite/deps/react-dom_client.js'); const createRoot = rd.createRoot || rd.default.createRoot
  const { default: CC } = await import('/src/components/CameraCapture.jsx')
  const el = document.createElement('div'); document.body.appendChild(el)
  createRoot(el).render(React.createElement(CC, { onCapture(){}, onClose(){}, onError(e){ window.__err = String(e) } }))
  await new Promise(r=>setTimeout(r,2000))
  const sel = document.querySelector('[data-testid=kamera-pilih]')
  const opts = sel ? [...sel.options].map(o=>o.textContent) : null
  return { opts }
})
console.log(JSON.stringify(r))
await p.selectOption('[data-testid=kamera-pilih]', 'palsu123'); await p.waitForTimeout(2000)
console.log('err', await p.evaluate(()=>window.__err||null), 'ready', await p.evaluate(()=>!document.querySelector('[data-testid=kamera-ambil]').disabled), 'saved', await p.evaluate(()=>localStorage.getItem('kedip_cam_foto')), JSON.stringify(errs))
await b.close()
