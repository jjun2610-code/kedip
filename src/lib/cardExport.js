// Ekspor kartu: JPG, PDF kartu (ID-1, 1 halaman per sisi), PDF lembar A4 bolak-balik (belakang dicerminkan per kolom).
import { CARD_W, CARD_H, loadAssets, renderStudent, toBlob } from './cardRender'

export const SHEET = { cols: 2, rows: 4, gx: 6, gy: 5, pageW: 210, pageH: 297 }
SHEET.perPage = SHEET.cols * SHEET.rows
SHEET.x0 = (SHEET.pageW - (SHEET.cols * CARD_W + (SHEET.cols - 1) * SHEET.gx)) / 2
SHEET.y0 = (SHEET.pageH - (SHEET.rows * CARD_H + (SHEET.rows - 1) * SHEET.gy)) / 2

// posisi kartu ke-i pada lembar; sisi belakang memakai kolom yang dicerminkan agar tepat di balik sisi depan
export function slot(i, side) {
  const col = i % SHEET.cols, row = Math.floor(i / SHEET.cols)
  const c = side === 'back' ? SHEET.cols - 1 - col : col
  return { x: SHEET.x0 + c * (CARD_W + SHEET.gx), y: SHEET.y0 + row * (CARD_H + SHEET.gy) }
}

export function safeName(s) { return String(s || 'kartu').replace(/[^A-Za-z0-9 ._-]/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'kartu' }
export function download(blob, name) {
  const u = URL.createObjectURL(blob), a = document.createElement('a')
  a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000)
}

// Render berurutan (hemat memori); cb menerima {front, back} canvas lalu dibuang
export async function eachCard(students, settings, urls, cb, onProgress, k = 11.81) {
  const shared = await loadAssets(settings, urls)
  for (let i = 0; i < students.length; i++) {
    const r = await renderStudent(students[i], shared, k)
    await cb(r, i)
    onProgress?.(i + 1, students.length)
  }
}

const jpeg = (cv) => cv.toDataURL('image/jpeg', 0.92)

export async function pdfCards(students, settings, urls, onProgress) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [CARD_W, CARD_H], compress: true })
  await eachCard(students, settings, urls, ({ front, back }, i) => {
    if (i > 0) doc.addPage([CARD_W, CARD_H], 'landscape')
    doc.addImage(jpeg(front), 'JPEG', 0, 0, CARD_W, CARD_H, undefined, 'FAST')
    doc.addPage([CARD_W, CARD_H], 'landscape')
    doc.addImage(jpeg(back), 'JPEG', 0, 0, CARD_W, CARD_H, undefined, 'FAST')
  }, onProgress)
  return doc.output('blob')
}

function marks(doc, x, y) {
  doc.setDrawColor(150); doc.setLineWidth(0.1)
  const o = 0.8, l = 1.6
  for (const [cx, cy, dx, dy] of [[x, y, -1, -1], [x + CARD_W, y, 1, -1], [x, y + CARD_H, -1, 1], [x + CARD_W, y + CARD_H, 1, 1]]) {
    doc.line(cx + dx * o, cy, cx + dx * (o + l), cy); doc.line(cx, cy + dy * o, cx, cy + dy * (o + l))
  }
}

export async function pdfSheets(students, settings, urls, onProgress) {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
  const pages = Math.ceil(students.length / SHEET.perPage)
  const fronts = [], backs = []
  // halaman: [depan sheet 1][belakang sheet 1][depan sheet 2]...
  let first = true
  for (let p = 0; p < pages; p++) {
    const chunk = students.slice(p * SHEET.perPage, (p + 1) * SHEET.perPage)
    fronts.length = 0; backs.length = 0
    await eachCard(chunk, settings, urls, ({ front, back }) => { fronts.push(jpeg(front)); backs.push(jpeg(back)) }, (n) => onProgress?.(p * SHEET.perPage + n, students.length))
    for (const side of ['front', 'back']) {
      if (!first) doc.addPage('a4', 'portrait'); first = false
      chunk.forEach((_, i) => {
        const { x, y } = slot(i, side)
        doc.addImage(side === 'front' ? fronts[i] : backs[i], 'JPEG', x, y, CARD_W, CARD_H, undefined, 'FAST'); marks(doc, x, y)
      })
      doc.setFontSize(6); doc.setTextColor(150)
      doc.text(side === 'front' ? 'DEPAN - cetak dua sisi, balik di sisi panjang' : 'BELAKANG (dicerminkan agar tepat di balik sisi depan)', SHEET.pageW / 2, 8, { align: 'center' })
    }
  }
  return doc.output('blob')
}

// Cetak langsung: hasilkan URL JPG per sisi untuk lembar cetak
export async function sheetImages(students, settings, urls, onProgress) {
  const out = []
  await eachCard(students, settings, urls, async ({ front, back }, i) => {
    out.push({ front: URL.createObjectURL(await toBlob(front, 0.9)), back: URL.createObjectURL(await toBlob(back, 0.9)) })
  }, onProgress)
  return out
}
