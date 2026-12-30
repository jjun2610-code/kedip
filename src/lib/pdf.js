import { fmtDate, monthName, STATUS, downloadBlob } from './utils'

async function toDataUrl(url) {
  if (!url) return null
  try {
    const b = await (await fetch(url)).blob()
    return await new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b) })
  } catch { return null }
}

async function lib() {
  const [{ jsPDF }, at] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  return { jsPDF, autoTable: at.default || at.autoTable }
}

function header(doc, st, logo, title, lines) {
  const W = doc.internal.pageSize.getWidth()
  let x = 14
  if (logo) { try { doc.addImage(logo, 'PNG', 14, 8, 18, 18); x = 36 } catch { /* logo tidak didukung */ } }
  doc.setFont('helvetica', 'bold').setFontSize(14).text((st.school_name || '').toUpperCase(), W / 2, 13, { align: 'center' })
  doc.setFont('helvetica', 'normal').setFontSize(9).text(st.school_address || '', W / 2, 18, { align: 'center' })
  doc.setLineWidth(0.6).line(14, 28, W - 14, 28)
  doc.setFont('helvetica', 'bold').setFontSize(12).text(title, W / 2, 35, { align: 'center' })
  doc.setFont('helvetica', 'normal').setFontSize(9)
  let y = 41
  lines.forEach((l) => { doc.text(l, 14, y); y += 5 })
  void x
  return y + 1
}

function signatures(doc, st, teacher, y, place = '') {
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight()
  if (y + 38 > H - 8) { doc.addPage(); y = 20 }
  doc.setFontSize(9).setFont('helvetica', 'normal')
  doc.text(`${place ? place + ', ' : ''}${fmtDate(new Date().toISOString().slice(0, 10), false)}`, W - 20, y, { align: 'right' })
  y += 5
  doc.text('Mengetahui,', 30, y)
  doc.text('Wali Kelas', W - 60, y, { align: 'center' })
  doc.text('Kepala Sekolah', 50, y + 4, { align: 'center' })
  const sy = y + 26
  doc.setFont('helvetica', 'bold')
  doc.text(st.principal_name || '(................................)', 50, sy, { align: 'center' })
  doc.text(teacher?.full_name || '(................................)', W - 60, sy, { align: 'center' })
  doc.setFont('helvetica', 'normal')
  doc.text(`NIP. ${st.principal_nip || '-'}`, 50, sy + 4, { align: 'center' })
  doc.text(`NIP. ${teacher?.nip || '-'}`, W - 60, sy + 4, { align: 'center' })
}

export async function pdfRecap({ settings: st, logoUrl, title, periodLabel, className, rows, schoolDays, teacher }) {
  const { jsPDF, autoTable } = await lib()
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const logo = await toDataUrl(logoUrl)
  const y = header(doc, st, logo, title, [`Kelas: ${className || 'Semua kelas'}`, `Periode: ${periodLabel}`, `Tahun ajaran ${st.academic_year} - Semester ${st.semester === 1 ? 'Ganjil' : 'Genap'}   |   Hari efektif: ${schoolDays}`])
  autoTable(doc, {
    startY: y,
    head: [['No', 'Nama', 'NISN', 'L/P', 'Kelas', 'H', 'T', 'S', 'I', 'A', 'C', '% Hadir']],
    body: rows.map((r, i) => [i + 1, r.full_name, r.nisn || '-', r.gender, r.class_name || '-', r.hadir, r.terlambat, r.sakit, r.izin, r.alfa, r.cabut, schoolDays ? Math.round(((r.hadir + r.terlambat) / schoolDays) * 100) + '%' : '-']),
    styles: { fontSize: 8, cellPadding: 1.4 }, headStyles: { fillColor: [4, 120, 87] }, theme: 'grid',
    columnStyles: { 0: { cellWidth: 10 }, 3: { cellWidth: 10 } }, margin: { left: 14, right: 14 },
  })
  signatures(doc, st, teacher, doc.lastAutoTable.finalY + 8)
  await downloadBlob(doc.output('blob'), `rekap-presensi-${(className || 'semua').replace(/\W+/g, '')}.pdf`)
}

// Buku presensi bulanan (matriks tanggal)
export async function pdfBook({ settings: st, logoUrl, className, year, month, students, records, holidays, teacher }) {
  const { jsPDF, autoTable } = await lib()
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const logo = await toDataUrl(logoUrl)
  const nDays = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const pad = (n) => String(n).padStart(2, '0')
  const dates = Array.from({ length: nDays }, (_, i) => `${year}-${pad(month)}-${pad(i + 1)}`)
  const isOff = (d) => !st.school_days.includes(((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1) || holidays.has(d)
  const map = new Map(records.map((r) => [`${r.student_id}|${r.att_date}`, r.status]))
  const y = header(doc, st, logo, 'BUKU PRESENSI SISWA', [`Kelas: ${className}`, `Bulan: ${monthName(month)} ${year}`, `Tahun ajaran ${st.academic_year} - Semester ${st.semester === 1 ? 'Ganjil' : 'Genap'}`])
  const body = students.map((s, i) => {
    const cnt = { HADIR: 0, TERLAMBAT: 0, SAKIT: 0, IZIN: 0, ALFA: 0, CABUT: 0 }
    const cells = dates.map((d) => { const v = map.get(`${s.id}|${d}`); if (v) cnt[v]++; return v ? STATUS[v].short : '' })
    return [i + 1, s.full_name, s.gender, ...cells, cnt.HADIR + cnt.TERLAMBAT, cnt.SAKIT, cnt.IZIN, cnt.ALFA, cnt.CABUT]
  })
  autoTable(doc, {
    startY: y,
    head: [['No', 'Nama', 'L/P', ...dates.map((d) => String(Number(d.slice(8)))), 'Hdr', 'S', 'I', 'A', 'C']],
    body, theme: 'grid', styles: { fontSize: 6.5, cellPadding: 0.8, halign: 'center', lineWidth: 0.1 },
    headStyles: { fillColor: [4, 120, 87], fontSize: 6.5 }, margin: { left: 8, right: 8 },
    columnStyles: { 0: { cellWidth: 6 }, 1: { halign: 'left', cellWidth: 44 }, 2: { cellWidth: 6 } },
    didParseCell: (h) => { if (h.section === 'body' && h.column.index >= 3 && h.column.index < 3 + nDays && isOff(dates[h.column.index - 3])) h.cell.styles.fillColor = [226, 232, 240] },
  })
  doc.setFontSize(7).text('Keterangan: H=Hadir, T=Terlambat, S=Sakit, I=Izin, A=Alfa, C=Cabut. Kolom abu-abu = bukan hari sekolah/libur. Hdr = Hadir + Terlambat.', 8, doc.lastAutoTable.finalY + 4)
  signatures(doc, st, teacher, doc.lastAutoTable.finalY + 10)
  await downloadBlob(doc.output('blob'), `buku-presensi-${className.replace(/\W+/g, '')}-${year}-${pad(month)}.pdf`)
}

export async function pdfCredentials(rows, st) {
  const { jsPDF, autoTable } = await lib()
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  doc.setFontSize(13).text(`Akun Siswa KEDIP - ${st.school_name}`, 14, 16)
  autoTable(doc, { startY: 22, head: [['Nama', 'Username', 'Password']], body: rows.map((r) => [r.nama, r.username, r.password]), styles: { fontSize: 10 } })
  await downloadBlob(doc.output('blob'), 'akun-siswa-kedip.pdf')
}
