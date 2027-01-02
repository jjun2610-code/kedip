import { fmtDate, monthName, STATUS, downloadBlob } from './utils'
import { getKop, kopLines, kopLogoUrl } from './kop'

// Muat gambar (URL apa pun) lalu ubah ke PNG lewat canvas: aman untuk JPG/WebP dan ukuran aslinya ikut terbaca.
async function loadLogo(url) {
  if (!url) return null
  try {
    const blob = await (await fetch(url)).blob()
    const obj = URL.createObjectURL(blob)
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = obj })
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0)
    URL.revokeObjectURL(obj)
    return { url: c.toDataURL('image/png'), w: c.width, h: c.height }
  } catch { return null }
}

async function lib() {
  const [{ jsPDF }, at] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  return { jsPDF, autoTable: at.default || at.autoTable }
}

const BEIGE = [252, 228, 214]
const INK = [20, 20, 20]

// Kop surat: logo di kiri, teks di tengah, garis tebal dan tipis. Mengembalikan posisi y berikutnya.
export function drawKop(doc, st, logo) {
  const k = getKop(st)
  const W = doc.internal.pageSize.getWidth()
  const L = 12, R = W - 12
  const lines = kopLines(k)
  let y = 9
  const top = y
  doc.setTextColor(...INK)
  lines.forEach(([t, bold, size]) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size)
    y += size * 0.3528 * 1.18
    doc.text(String(t), W / 2, y, { align: 'center' })
    y += 0.6
  })
  if (logo && k.show_logo !== false) {
    const h = Math.min(30, Math.max(20, y - top - 2)), w = h * (logo.w / logo.h)
    try { doc.addImage(logo.url, 'PNG', L + 1, top + Math.max(0, (y - top - h) / 2), w, h) } catch { /* logo tidak dapat digambar */ }
  }
  y += 1.6
  doc.setLineWidth(1).line(L, y, R, y)
  doc.setLineWidth(0.25).line(L, y + 1.3, R, y + 1.3)
  doc.setLineWidth(0.2)
  return y + 5
}

function signatures(doc, st, teacher, y, place = '') {
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight()
  if (y + 38 > H - 8) { doc.addPage(); y = 20 }
  doc.setFontSize(9).setFont('helvetica', 'normal').setTextColor(...INK)
  doc.text(`${place ? place + ', ' : ''}${fmtDate(new Date().toISOString().slice(0, 10), false)}`, W - 24, y, { align: 'right' })
  y += 5
  doc.text('Mengetahui,', 50, y, { align: 'center' })
  doc.text('Wali Kelas', W - 50, y, { align: 'center' })
  doc.text('Kepala Sekolah', 50, y + 4, { align: 'center' })
  const sy = y + 26
  doc.setFont('helvetica', 'bold')
  doc.text(st.principal_name || '(................................)', 50, sy, { align: 'center' })
  doc.text(teacher?.full_name || '(................................)', W - 50, sy, { align: 'center' })
  doc.setFont('helvetica', 'normal')
  doc.text(`NIP. ${st.principal_nip || '-'}`, 50, sy + 4, { align: 'center' })
  doc.text(`NIP. ${teacher?.nip || '-'}`, W - 50, sy + 4, { align: 'center' })
}

const semLabel = (st) => (st.semester === 1 ? 'Ganjil' : 'Genap')

export async function pdfRecap({ settings: st, title, periodLabel, className, rows, schoolDays, teacher }) {
  const { jsPDF, autoTable } = await lib()
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const logo = await loadLogo(kopLogoUrl(st))
  let y = drawKop(doc, st, logo)
  doc.setFont('helvetica', 'bold').setFontSize(12).text(title || 'REKAP PRESENSI SISWA', doc.internal.pageSize.getWidth() / 2, y + 1, { align: 'center' })
  doc.setFont('helvetica', 'normal').setFontSize(9)
  y += 7
  ;[`Kelas : ${className || 'Semua kelas'}`, `Periode : ${periodLabel}`, `Tahun ajaran : ${st.academic_year} - Semester ${semLabel(st)}     Hari efektif : ${schoolDays}`].forEach((l) => { doc.text(l, 12, y); y += 4.6 })
  autoTable(doc, {
    startY: y + 1,
    head: [['No', 'Nama', 'NISN', 'L/P', 'Kelas', 'H', 'T', 'S', 'I', 'A', '% Hadir']],
    body: rows.map((r, i) => [i + 1, r.full_name, r.nisn || '-', r.gender, r.class_name || '-', r.hadir, r.terlambat, r.sakit, r.izin, r.alfa, schoolDays ? Math.round(((r.hadir + r.terlambat) / schoolDays) * 100) + '%' : '-']),
    theme: 'grid', margin: { left: 12, right: 12 },
    styles: { fontSize: 8, cellPadding: 1.2, lineColor: [80, 80, 80], lineWidth: 0.15, textColor: INK, halign: 'center' },
    headStyles: { fillColor: BEIGE, textColor: INK, fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 9 }, 1: { halign: 'left' }, 3: { cellWidth: 9 } },
  })
  signatures(doc, st, teacher, doc.lastAutoTable.finalY + 8)
  await downloadBlob(doc.output('blob'), `rekap-presensi-${(className || 'semua').replace(/\W+/g, '')}.pdf`)
}

// Absensi siswa bulanan (potret A4): kolom = hari sekolah pada bulan itu, ringkasan S / I / A, kolom keterangan.
export async function pdfBook({ settings: st, className, year, month, students, records, holidays, teacher }) {
  const { jsPDF, autoTable } = await lib()
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const W = doc.internal.pageSize.getWidth()
  const logo = await loadLogo(kopLogoUrl(st))
  const nDays = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const pad = (n) => String(n).padStart(2, '0')
  const all = Array.from({ length: nDays }, (_, i) => `${year}-${pad(month)}-${pad(i + 1)}`)
  const isWeekend = (d) => !st.school_days.includes(((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1)
  // Kolom = semua tanggal dalam bulan (1 sampai akhir bulan). Akhir pekan/bukan hari sekolah dan hari libur ditandai merah.
  const cols = all
  const n = cols.length
  const isHol = cols.map((d) => holidays.has(d) || isWeekend(d))
  const map = new Map(records.map((r) => [`${r.student_id}|${r.att_date}`, r.status]))

  let y = drawKop(doc, st, logo)
  doc.setFont('helvetica', 'bold').setFontSize(12).text('ABSENSI SISWA', W / 2, y + 1, { align: 'center' })
  y += 8
  doc.setFont('helvetica', 'normal').setFontSize(9)
  const info = (label, val, x, yy) => { doc.text(label, x, yy); doc.text(`: ${val}`, x + 28, yy) }
  info('Kelas', className, 12, y); info('Bulan', `${monthName(month)} ${year}`, 120, y)
  info('Wali Kelas', teacher?.full_name || '-', 12, y + 4.6); info('Tahun Ajaran', `${st.academic_year} (${semLabel(st)})`, 120, y + 4.6)
  y += 8

  // Warna mengikuti aplikasi: hadir hijau, terlambat kuning tua, sakit hijau-biru, izin ungu, alfa merah.
  const CLR = { HADIR: [22, 163, 74], TERLAMBAT: [180, 110, 0], SAKIT: [13, 148, 136], IZIN: [124, 58, 237], ALFA: [220, 38, 38] }
  const HOL = [252, 165, 165]
  // Terlambat dihitung dan ditandai sebagai hadir (centang).
  const blankCells = () => cols.map((_, i) => ({ content: '', styles: isHol[i] ? { fillColor: HOL } : {} }))
  const body = students.map((s, i) => {
    const cnt = { HADIR: 0, SAKIT: 0, IZIN: 0, ALFA: 0 }
    const cells = cols.map((d, ci) => {
      const v = map.get(`${s.id}|${d}`)
      if (isHol[ci]) return { content: '', styles: { fillColor: HOL } }
      const k = v === 'TERLAMBAT' ? 'HADIR' : v
      if (k && cnt[k] !== undefined) cnt[k]++
      if (!v) return ''
      if (k === 'HADIR') return { content: '', _st: 'HADIR' }
      return { content: STATUS[v].short, styles: { textColor: CLR[v], fontStyle: 'bold' } }
    })
    return [i + 1, s.full_name, ...cells, cnt.HADIR, cnt.SAKIT, cnt.IZIN, cnt.ALFA, '']
  })
  body.push(['', '', ...blankCells(), '', '', '', '', ''], ['', '', ...blankCells(), '', '', '', '', ''])

  const dayW = Math.min(6.2, 99 / n)
  const nameW = 190 - 7 - 20 - 13 - dayW * n
  const colStyles = { 0: { cellWidth: 7 }, 1: { halign: 'left', cellWidth: Math.max(nameW, 30), overflow: 'ellipsize' } }
  for (let i = 0; i < n; i++) colStyles[2 + i] = { cellWidth: dayW }
  for (let k = 0; k < 4; k++) colStyles[2 + n + k] = { cellWidth: 5 }
  colStyles[6 + n] = { cellWidth: 13 }

  autoTable(doc, {
    startY: y, theme: 'grid', margin: { left: 10, right: 10 },
    head: [
      [{ content: 'NO', rowSpan: 2 }, { content: 'NAMA SISWA', rowSpan: 2 }, { content: `${monthName(month)} ${year}`, colSpan: n }, { content: 'Jumlah Absensi', colSpan: 4 }, { content: 'Ket', rowSpan: 2 }],
      [...cols.map((d, i) => ({ content: String(Number(d.slice(8))), styles: isHol[i] ? { fillColor: [220, 38, 38], textColor: [255, 255, 255], fontSize: 5.2 } : { fontSize: 5.2 } })), 'H', 'S', 'I', 'A'],
    ],
    body,
    styles: { fontSize: 6.3, cellPadding: { top: 0.7, bottom: 0.7, left: 0.15, right: 0.15 }, halign: 'center', valign: 'middle', lineColor: [70, 70, 70], lineWidth: 0.15, textColor: INK, minCellHeight: 4.2 },
    headStyles: { fillColor: BEIGE, textColor: INK, fontStyle: 'bold', fontSize: 6.8 },
    columnStyles: colStyles,
    didDrawCell: (d) => {
      if (d.section !== 'body' || d.cell.raw?._st !== 'HADIR') return
      const { x, y: cy, width, height } = d.cell
      const cx = x + width / 2, cm = cy + height / 2
      doc.setDrawColor(...CLR.HADIR).setLineWidth(0.3)
      doc.line(cx - 1, cm, cx - 0.3, cm + 1); doc.line(cx - 0.3, cm + 1, cx + 1.2, cm - 1)
      doc.setDrawColor(0, 0, 0)
    },
  })
  const endY = doc.lastAutoTable.finalY
  doc.setFontSize(7).setTextColor(...INK).text('Keterangan: (centang) = Hadir (termasuk terlambat), S = Sakit, I = Izin, A = Alfa. Kolom merah = hari libur / bukan hari sekolah (Sabtu, Minggu).', 10, endY + 4)
  signatures(doc, st, teacher, endY + 10)
  await downloadBlob(doc.output('blob'), `absensi-${className.replace(/\W+/g, '')}-${year}-${pad(month)}.pdf`)
}

// Rekap presensi pribadi siswa: sengaja tanpa kop dan logo sekolah.
export async function pdfStudentRecap({ student, className, month, rows, tz }) {
  const { jsPDF, autoTable } = await lib()
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const [y, m] = month.split('-').map(Number)
  doc.setFont('helvetica', 'bold').setFontSize(14).text('REKAP PRESENSI SISWA', 105, 18, { align: 'center' })
  doc.setFont('helvetica', 'normal').setFontSize(10)
  const info = (l, v, yy) => { doc.text(l, 14, yy); doc.text(`: ${v}`, 40, yy) }
  info('Nama', student.full_name, 28); info('NISN', student.nisn || '-', 34); info('Kelas', className || '-', 40); info('Periode', `${monthName(m)} ${y}`, 46)
  const cnt = { HADIR: 0, TERLAMBAT: 0, SAKIT: 0, IZIN: 0, ALFA: 0 }
  rows.forEach((r) => { if (cnt[r.status] !== undefined) cnt[r.status]++ })
  const sorted = [...rows].sort((a, b) => a.att_date.localeCompare(b.att_date))
  autoTable(doc, {
    startY: 52, theme: 'grid', margin: { left: 14, right: 14 },
    head: [['No', 'Tanggal', 'Jam', 'Status', 'Keterangan']],
    body: sorted.length ? sorted.map((r, i) => [i + 1, fmtDate(r.att_date), r.check_in ? new Intl.DateTimeFormat('id-ID', { timeZone: tz || 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(r.check_in)) : '-', STATUS[r.status]?.label || r.status, r.note || '']) : [[{ content: 'Belum ada catatan presensi pada bulan ini.', colSpan: 5 }]],
    styles: { fontSize: 9, cellPadding: 1.8, lineColor: [150, 150, 150], lineWidth: 0.15, textColor: [20, 20, 20] },
    headStyles: { fillColor: [235, 235, 235], textColor: [20, 20, 20], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 10, halign: 'center' }, 2: { cellWidth: 16, halign: 'center' }, 3: { cellWidth: 26 } },
  })
  let yy = doc.lastAutoTable.finalY + 8
  if (yy > 270) { doc.addPage(); yy = 20 }
  doc.setFont('helvetica', 'bold').text('Ringkasan', 14, yy)
  doc.setFont('helvetica', 'normal')
  doc.text(Object.keys(cnt).map((k) => `${STATUS[k].label}: ${cnt[k]}`).join('   '), 14, yy + 6)
  await downloadBlob(doc.output('blob'), `rekap-presensi-${String(student.nisn || student.full_name).replace(/\W+/g, '')}-${y}-${String(m).padStart(2, '0')}.pdf`)
}

export async function pdfCredentials(rows, st) {
  const { jsPDF, autoTable } = await lib()
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  doc.setFontSize(13).text(`Akun Siswa KEDIP - ${st.school_name}`, 14, 16)
  autoTable(doc, { startY: 22, head: [['Nama', 'Username', 'Password']], body: rows.map((r) => [r.nama, r.username, r.password]), styles: { fontSize: 10 } })
  await downloadBlob(doc.output('blob'), 'akun-siswa-kedip.pdf')
}
