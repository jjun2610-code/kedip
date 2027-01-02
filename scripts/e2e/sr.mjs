import { createRequire } from 'module'
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR ? process.env.PLAYWRIGHT_DIR + '/' : import.meta.url)('playwright')
const b = await chromium.launch(); const ctx = await b.newContext({ acceptDownloads: true }); const p = await ctx.newPage()
const errs=[]; p.on('pageerror', e => errs.push(e.message))
await p.goto('http://localhost:5199/login'); await p.waitForTimeout(1500)
const [d] = await Promise.all([p.waitForEvent('download'), p.evaluate(async () => {
  const { pdfStudentRecap } = await import('/src/lib/pdf.js')
  const st=['HADIR','TERLAMBAT','SAKIT','IZIN','ALFA']
  const rows=[4,5,6,7,8,11,12].map((d,i)=>({att_date:'2027-01-'+String(d).padStart(2,'0'),status:st[i%5],check_in:i<2?'2027-01-0'+d+'T00:10:00Z':null,note:i==2?'Demam':''}))
  await pdfStudentRecap({ student:{full_name:'Siti Zahra Kamila',nisn:'0123456789'}, className:'1A', month:'2027-01', rows, tz:'Asia/Jakarta' })
})])
await d.saveAs('sr.pdf'); console.log(errs); await b.close()
