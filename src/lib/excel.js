// Impor/ekspor Excel & CSV (hanya untuk pertukaran data, bukan database).
import { downloadBlob } from './utils'

export async function writeXlsx(rows, columns, filename, sheet = 'Data') {
  const { default: writeExcelFile } = await import('write-excel-file')
  const header = columns.map((c) => ({ value: c.header, fontWeight: 'bold', backgroundColor: '#d1fae5' }))
  const body = rows.map((r) => columns.map((c) => {
    const v = typeof c.value === 'function' ? c.value(r) : r[c.value]
    return { value: v == null ? '' : typeof v === 'number' ? v : String(v), type: typeof v === 'number' ? Number : String }
  }))
  const blob = await writeExcelFile([header, ...body], { sheet, columns: columns.map((c) => ({ width: c.width || 16 })) })
  await downloadBlob(blob, filename)
}

export async function readSheet(file) {
  const name = file.name.toLowerCase()
  if (name.endsWith('.csv') || file.type === 'text/csv') {
    const text = (await file.text()).replace(/^﻿/, '')
    return parseCsv(text)
  }
  const { default: readXlsxFile } = await import('read-excel-file')
  const rows = await readXlsxFile(file)
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return rows.map((r) => r.map((c) => (c == null ? '' : c instanceof Date ? iso(c) : String(c).trim())))
}

const BLN = { januari: 1, februari: 2, maret: 3, april: 4, mei: 5, juni: 6, juli: 7, agustus: 8, september: 9, oktober: 10, november: 11, desember: 12 }
// Terima 2016-08-15, 15/08/2016, 15-08-2016, 15 Agustus 2016. Kembalikan 'YYYY-MM-DD', '' bila kosong, null bila tidak valid.
export function parseTanggal(v) {
  const t = String(v ?? '').trim().toLowerCase()
  if (!t) return ''
  let y, m, d, x
  if ((x = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t))) { y = +x[1]; m = +x[2]; d = +x[3] }
  else if ((x = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(t))) { d = +x[1]; m = +x[2]; y = +x[3] }
  else if ((x = /^(\d{1,2})\s+([a-z]+)\s+(\d{4})$/.exec(t)) && BLN[x[2]]) { d = +x[1]; m = BLN[x[2]]; y = +x[3] }
  else return null
  const dt = new Date(Date.UTC(y, m - 1, d))
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d || y < 1990 || dt > new Date()) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

export function parseCsv(text) {
  const first = text.split(/\r?\n/)[0] || ''
  const delim = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ','
  const rows = []; let cur = [], f = '', q = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { f += '"'; i++ } else q = false } else f += ch }
    else if (ch === '"') q = true
    else if (ch === delim) { cur.push(f.trim()); f = '' }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; cur.push(f.trim()); rows.push(cur); cur = []; f = '' }
    else f += ch
  }
  if (f.length || cur.length) { cur.push(f.trim()); rows.push(cur) }
  return rows.filter((r) => r.some((c) => c !== ''))
}

export const STUDENT_COLS = [
  { header: 'NISN', key: 'nisn', alias: ['nisn'] },
  { header: 'Nama Lengkap', key: 'full_name', alias: ['nama lengkap', 'nama'] },
  { header: 'Jenis Kelamin (L/P)', key: 'gender', alias: ['jenis kelamin (l/p)', 'jenis kelamin', 'jk', 'l/p'] },
  { header: 'Kelas', key: 'class_name', alias: ['kelas'] },
  { header: 'Alamat', key: 'address', alias: ['alamat'] },
  { header: 'WhatsApp Orang Tua', key: 'parent_wa', alias: ['whatsapp orang tua', 'whatsapp', 'wa', 'no wa', 'nomor wa'] },
  { header: 'UID RFID', key: 'rfid_uid', alias: ['uid rfid', 'rfid', 'uid'] },
  { header: 'Tempat Lahir', key: 'birth_place', alias: ['tempat lahir', 'tempat_lahir'] },
  { header: 'Tanggal Lahir', key: 'birth_date', alias: ['tanggal lahir', 'tgl lahir', 'tanggal_lahir'] },
]

export function mapStudentRows(matrix) {
  if (!matrix.length) return { rows: [], missing: ['NISN', 'Nama Lengkap', 'Jenis Kelamin', 'Kelas'] }
  const head = matrix[0].map((h) => String(h).trim().toLowerCase())
  const idx = {}
  STUDENT_COLS.forEach((c) => { idx[c.key] = head.findIndex((h) => c.alias.includes(h)) })
  const missing = ['full_name', 'gender'].filter((k) => idx[k] < 0).map((k) => STUDENT_COLS.find((c) => c.key === k).header)
  const rows = matrix.slice(1).map((r, i) => {
    const o = { _line: i + 2 }
    STUDENT_COLS.forEach((c) => { o[c.key] = idx[c.key] >= 0 ? String(r[idx[c.key]] ?? '').trim() : '' })
    return o
  }).filter((o) => STUDENT_COLS.some((c) => o[c.key]))
  return { rows, missing }
}

const TPL_COLS = [
  { header: 'NISN', value: 'a' }, { header: 'Nama Lengkap', value: 'b', width: 26 }, { header: 'Jenis Kelamin (L/P)', value: 'c' },
  { header: 'Kelas', value: 'd' }, { header: 'Tempat Lahir', value: 'h', width: 18 }, { header: 'Tanggal Lahir', value: 'i', width: 16 },
  { header: 'Alamat', value: 'e', width: 28 }, { header: 'WhatsApp Orang Tua', value: 'f', width: 20 }, { header: 'UID RFID', value: 'g' },
]
const TPL_ROWS = [
  { a: '1234567890', b: 'CONTOH Siswa Satu (hapus baris ini)', c: 'L', d: '1A', h: 'Subang', i: '15/08/2016', e: 'Jl. Contoh No. 1', f: '081234567890', g: '' },
  { a: '1234567891', b: 'CONTOH Siswa Dua (hapus baris ini)', c: 'P', d: '1A', h: 'Subang', i: '20/03/2017', e: 'Jl. Contoh No. 2', f: '081234567891', g: '04A1B2C3' },
]
const TPL_HELP = [
  ['PETUNJUK PENGISIAN TEMPLATE IMPOR SISWA'],
  [''],
  ['1. Isi data pada lembar "Siswa". HAPUS dua baris CONTOH sebelum mengimpor.'],
  ['2. Kolom wajib: Nama Lengkap dan Jenis Kelamin. Lainnya boleh kosong.'],
  ['3. NISN: 10 digit angka (akun login siswa dibuat dari NISN). Isi sebagai TEKS agar angka 0 di depan tidak hilang.'],
  ['4. Jenis Kelamin: L atau P.'],
  ['5. Kelas: tulis persis seperti nama kelas di KEDIP (contoh: 1A). Kelas harus sudah dibuat.'],
  ['6. Tanggal Lahir: format 15/08/2016 (hari/bulan/tahun) atau 2016-08-15.'],
  ['7. WhatsApp Orang Tua: contoh 081234567890.'],
  ['8. UID RFID: heksadesimal (contoh 04A1B2C3), kosongkan bila belum ada kartu.'],
  ['9. Maksimal 1000 baris per impor. Berkas boleh disimpan sebagai .xlsx atau .csv.'],
]
export async function downloadStudentTemplate() {
  const { default: writeExcelFile } = await import('write-excel-file')
  const head = TPL_COLS.map((c) => ({ value: c.header, fontWeight: 'bold', backgroundColor: '#d1fae5' }))
  const body = TPL_ROWS.map((r) => TPL_COLS.map((c) => ({ value: r[c.value] ?? '', type: String })))
  const help = TPL_HELP.map((r, i) => [{ value: r[0], type: String, ...(i === 0 ? { fontWeight: 'bold' } : {}) }])
  const blob = await writeExcelFile([[head, ...body], help], {
    sheets: ['Siswa', 'Petunjuk'],
    columns: [TPL_COLS.map((c) => ({ width: c.width || 16 })), [{ width: 110 }]],
  })
  await downloadBlob(blob, 'template-impor-siswa-kedip.xlsx')
}
// Cadangan bila aplikasi spreadsheet di HP tidak dapat membuka .xlsx: CSV (titik koma, UTF-8 + BOM agar terbaca Excel)
export async function downloadStudentTemplateCsv() {
  const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const lines = [TPL_COLS.map((c) => q(c.header)).join(';'), ...TPL_ROWS.map((r) => TPL_COLS.map((c) => q(r[c.value])).join(';'))]
  await downloadBlob(new Blob(['\uFEFF' + lines.join('\r\n') + '\r\n'], { type: 'text/csv;charset=utf-8' }), 'template-impor-siswa-kedip.csv')
}
