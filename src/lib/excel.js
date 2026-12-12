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
  downloadBlob(blob, filename)
}

export async function readSheet(file) {
  const name = file.name.toLowerCase()
  if (name.endsWith('.csv') || file.type === 'text/csv') {
    const text = (await file.text()).replace(/^﻿/, '')
    return parseCsv(text)
  }
  const { default: readXlsxFile } = await import('read-excel-file')
  const rows = await readXlsxFile(file)
  return rows.map((r) => r.map((c) => (c == null ? '' : String(c).trim())))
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

export async function downloadStudentTemplate() {
  await writeXlsx(
    [
      { a: '1234567890', b: 'Contoh Siswa Satu', c: 'L', d: '1A', e: 'Jl. Contoh No. 1', f: '081234567890', g: '' },
      { a: '1234567891', b: 'Contoh Siswa Dua', c: 'P', d: '1A', e: 'Jl. Contoh No. 2', f: '081234567891', g: '04A1B2C3' },
    ],
    [
      { header: 'NISN', value: 'a' }, { header: 'Nama Lengkap', value: 'b', width: 26 }, { header: 'Jenis Kelamin (L/P)', value: 'c' },
      { header: 'Kelas', value: 'd' }, { header: 'Alamat', value: 'e', width: 28 }, { header: 'WhatsApp Orang Tua', value: 'f', width: 20 }, { header: 'UID RFID', value: 'g' },
    ],
    'template-impor-siswa-kedip.xlsx', 'Siswa'
  )
}
