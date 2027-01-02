import { createRequire } from 'module'
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR ? process.env.PLAYWRIGHT_DIR + '/' : import.meta.url)('playwright')
const b = await chromium.launch()
for (const [w,h] of [[360,640],[390,844],[320,568]]) {
  const p = await (await b.newContext({ viewport:{width:w,height:h}, deviceScaleFactor:2 })).newPage()
  await p.goto('http://localhost:5199/login'); await p.waitForTimeout(1500)
  const m = await p.evaluate(() => { const s=document.querySelector('div.overflow-y-auto'); return { sh:s.scrollHeight, ch:s.clientHeight } })
  console.log(w,h,JSON.stringify(m)); await p.screenshot({ path:`lg_${w}.png` })
}
await b.close()
