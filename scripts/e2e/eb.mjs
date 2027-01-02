import { createRequire } from 'module'
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR ? process.env.PLAYWRIGHT_DIR + '/' : import.meta.url)('playwright')
const b = await chromium.launch(); const p = await (await b.newContext()).newPage()
const errs=[]; p.on('pageerror', e=>errs.push(e.message))
// 1) lazy route di build produksi
await p.goto('http://localhost:5198/q#abc'); await p.waitForTimeout(2500)
console.log('lazy /q ->', (await p.locator('body').innerText()).slice(0,80).replace(/\n/g,' '))
await p.goto('http://localhost:5198/login'); await p.waitForTimeout(1500)
console.log('login ok', await p.locator('text=Masuk').first().isVisible())
// 2) ErrorBoundary
await p.goto('http://localhost:5199/login'); await p.waitForTimeout(1500)
const r = await p.evaluate(async () => {
  const React = (await import('/node_modules/.vite/deps/react.js')).default
  const rd = await import('/node_modules/.vite/deps/react-dom_client.js'); const createRoot = rd.createRoot || rd.default.createRoot
  const { default: EB } = await import('/src/components/ErrorBoundary.jsx')
  const Bad = () => { throw new Error('uji galat') }
  const el = document.createElement('div'); document.body.appendChild(el)
  createRoot(el).render(React.createElement(EB, null, React.createElement(Bad)))
  await new Promise(r => setTimeout(r, 500))
  return el.innerText.replace(/\n/g,' | ')
})
console.log('EB ->', r); console.log('pageerrors', JSON.stringify(errs.filter(e=>!/uji galat/.test(e)))); await b.close()
