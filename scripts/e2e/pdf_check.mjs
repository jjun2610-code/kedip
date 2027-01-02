import { createRequire } from 'module'
const { chromium } = createRequire(process.env.PLAYWRIGHT_DIR ? process.env.PLAYWRIGHT_DIR + '/' : import.meta.url)('playwright')
const b = await chromium.launch(); const ctx = await b.newContext({ acceptDownloads: true }); const p = await ctx.newPage()
const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })
await p.goto('http://localhost:5199/login'); await p.waitForTimeout(1500)
const names = ['Agung Wira Yuda','ALGI DAVA MAULIDO','ALVI SALSABILA','ANI WAHEEDA','Anniha Yola Amelni','AURA NUR ATIKA','BOBY JULIYAN','DEA MARSHA','DELVY ARIANI','DESMITA SARI','DITA RESTI ERYANTI','FAIRUZ KHALILA ERFANI','FARA FARHANA','IVALDO AGUSTIAN AFRIANTO','KHAIRA LUTVIA','M. Ali Sabit','Marisa Saila','MUHAMMAD DEVIN F','MUHAMMAD FAQIH AL KHUSRI','Muhammad Junaidi','MUHAMMAD PASHA','NILA HANIFA','NUR ALYA ADHANI','NUR ASRINA SEHRI','NUR IZATI SUFIAH','NUR SAHIRA','Radja Chandra Pertama','Rasya Faradinata','Sheta Hadyy','SUCI ALYA TAMARA','Tuti Novianti','YESSI KURNIASARI','ZAYN MUSTHOFA']
const download = async (fn, name) => { const [d] = await Promise.all([p.waitForEvent('download'), fn()]); await d.saveAs(name) }
await download(() => p.evaluate(async (names) => {
  const { pdfBook } = await import('/src/lib/pdf.js')
  const students = names.map((n, i) => ({ id: 's' + i, full_name: n, gender: i % 2 ? 'P' : 'L' }))
  const records = []; const st = ['HADIR','HADIR','HADIR','TERLAMBAT','SAKIT','IZIN','ALFA']
  students.forEach((s, i) => { for (let d = 1; d <= 29; d++) { const date = '2027-01-' + String(d).padStart(2, '0'); records.push({ student_id: s.id, att_date: date, status: st[(i * 7 + d * 3) % st.length] }) } })
  await pdfBook({ settings: { school_days: [1,2,3,4,5], academic_year: '2026/2027', semester: 1, principal_name: 'MARZUL, M.Pd.', principal_nip: '197206121997021001' }, className: 'IV-A', year: 2027, month: 1, students, records, holidays: new Set(['2027-01-01','2027-01-13','2027-01-14']), teacher: { full_name: 'Junedi, S.Pd.', nip: '198501012010011001' } })
}, names), 'book.pdf')
await download(() => p.evaluate(async (names) => {
  const { pdfRecap } = await import('/src/lib/pdf.js')
  const rows = names.map((n, i) => ({ full_name: n, nisn: '01' + (10000000 + i), gender: i % 2 ? 'P' : 'L', class_name: 'IV-A', hadir: 15 + (i % 4), terlambat: i % 3, sakit: i % 2, izin: i % 3 === 0 ? 1 : 0, alfa: i % 5 === 0 ? 1 : 0 }))
  await pdfRecap({ settings: { school_days: [1,2,3,4,5], academic_year: '2026/2027', semester: 1, principal_name: 'MARZUL, M.Pd.', principal_nip: '197206121997021001' }, title: 'REKAP PRESENSI SISWA', periodLabel: '1 Januari 2027 s.d. 31 Januari 2027', className: 'IV-A', rows, schoolDays: 21, teacher: { full_name: 'Junedi, S.Pd.', nip: '198501012010011001' } })
}, names), 'recap.pdf')
console.log('errs', JSON.stringify(errs)); await b.close()
