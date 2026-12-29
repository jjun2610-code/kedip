// Penggambar kartu pelajar (ID-1, 85,6 x 53,98 mm) langsung ke canvas.
// Satu sumber untuk pratinjau, JPG, PDF, dan cetak, sehingga hasilnya identik dan presisi (semua koordinat dalam milimeter).
import JsBarcode from 'jsbarcode'

export const CARD_W = 85.6
export const CARD_H = 53.98
export const IKRAR = ['Beriman dan bertakwa kepada Tuhan Yang Maha Esa.', 'Menghormati dan mencintai orang tua dan guru.', 'Belajar dengan baik dan sungguh-sungguh.', 'Rukun dengan teman.', 'Mencintai tanah air Indonesia.']
export const JANJI = 'Kami berjanji untuk melaksanakan ikrar ini dengan sungguh-sungguh dalam kehidupan sehari-hari.'

const C = { navy: '#0a2f6b', navy2: '#0d4aa0', mid: '#1f78d1', sky: '#8ec5f2', gold: '#e0b13a', ink: '#0b1f44' }
const FONT = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif'
const BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']

export function fmtTanggal(iso) {
  if (!iso) return ''
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso))
  if (!m) return ''
  return `${Number(m[3])} ${BULAN[Number(m[2]) - 1]} ${m[1]}`
}

export function loadImg(src) {
  return new Promise((res) => {
    if (!src) return res(null)
    const i = new Image()
    i.onload = () => res(i)
    i.onerror = () => res(null)
    i.src = src
  })
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath()
}
function font(ctx, size, weight = 'normal', style = 'normal') { ctx.font = `${style} ${weight} ${size}px ${FONT}` }
// teks diperkecil sampai muat; kembalikan ukuran akhir
function fit(ctx, text, maxW, size, min, weight = 'normal', style = 'normal') {
  let s = size
  for (; s > min; s -= 0.1) { font(ctx, s, weight, style); if (ctx.measureText(text).width <= maxW) break }
  font(ctx, s, weight, style); return s
}
function wrap(ctx, text, maxW) {
  const words = String(text).split(/\s+/), lines = []; let cur = ''
  for (const w of words) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width > maxW && cur) { lines.push(cur); cur = w } else cur = t }
  if (cur) lines.push(cur); return lines
}
function cover(ctx, img, x, y, w, h) {
  const k = Math.max(w / img.width, h / img.height), dw = img.width * k, dh = img.height * k
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh); ctx.restore()
}
function contain(ctx, img, x, y, w, h) {
  const k = Math.min(w / img.width, h / img.height), dw = img.width * k, dh = img.height * k
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh)
}

// Kotak isi sebenarnya dari gambar (tanpa tepi transparan / putih polos), agar logo, cap, dan tanda tangan terisi penuh.
const bboxCache = new WeakMap()
export function contentBox(img) {
  if (!img) return null
  if (bboxCache.has(img)) return bboxCache.get(img)
  let box = { x: 0, y: 0, w: img.width, h: img.height }
  try {
    const W = img.width, H = img.height
    const c = document.createElement('canvas'); c.width = W; c.height = H
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0)
    const d = g.getImageData(0, 0, W, H).data
    let x0 = W, y0 = H, x1 = -1, y1 = -1
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4
      if (d[i + 3] > 24 && !(d[i] > 244 && d[i + 1] > 244 && d[i + 2] > 244)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
    }
    if (x1 >= x0 && y1 >= y0 && (x1 - x0) > W * 0.1 && (y1 - y0) > H * 0.1) box = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 }
  } catch { /* gambar tidak dapat dibaca: pakai seluruh gambar */ }
  bboxCache.set(img, box); return box
}
// seperti contain(), tetapi memakai kotak isi sebenarnya
function containTrim(ctx, img, x, y, w, h, alignX = 'center') {
  const b = contentBox(img), k = Math.min(w / b.w, h / b.h), dw = b.w * k, dh = b.h * k
  const dx = alignX === 'left' ? x : alignX === 'right' ? x + w - dw : x + (w - dw) / 2
  ctx.drawImage(img, b.x, b.y, b.w, b.h, dx, y + (h - dh) / 2, dw, dh)
}
// Logo berlatar putih (JPG): putih yang tersambung ke tepi gambar dijadikan transparan, sehingga bentuk logo asli terlihat
// (tidak dipotong lingkaran, tanpa kotak putih). Logo PNG yang tepinya sudah transparan dikembalikan apa adanya.
export function cleanLogo(img) {
  if (!img) return img
  try {
    const sc = Math.min(1, 640 / Math.max(img.width, img.height)), W = Math.max(1, Math.round(img.width * sc)), H = Math.max(1, Math.round(img.height * sc))
    const c = document.createElement('canvas'); c.width = W; c.height = H
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0, W, H)
    const im = g.getImageData(0, 0, W, H), d = im.data
    const white = (n) => { const i = n * 4; return d[i + 3] > 200 && d[i] > 238 && d[i + 1] > 238 && d[i + 2] > 238 }
    const seen = new Uint8Array(W * H), st = []
    const push = (x, y) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const n = y * W + x; if (seen[n] || !white(n)) return; seen[n] = 1; st.push(n) }
    for (let x = 0; x < W; x++) { push(x, 0); push(x, H - 1) }
    for (let y = 0; y < H; y++) { push(0, y); push(W - 1, y) }
    if (!st.length) return img
    while (st.length) { const n = st.pop(), x = n % W, y = (n - x) / W; d[n * 4 + 3] = 0; push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1) }
    g.putImageData(im, 0, 0)
    return c
  } catch { return img }
}

function frontBg(ctx) {
  const g = ctx.createLinearGradient(0, 0, CARD_W, CARD_H); g.addColorStop(0, '#ffffff'); g.addColorStop(0.55, '#eaf4ff'); g.addColorStop(1, '#cfe5fa')
  ctx.fillStyle = g; ctx.fillRect(0, 0, CARD_W, CARD_H)
  ctx.fillStyle = 'rgba(120,180,235,.22)'; ctx.beginPath(); ctx.moveTo(0, 38); ctx.bezierCurveTo(24, 30, 50, 46, CARD_W, 33); ctx.lineTo(CARD_W, CARD_H); ctx.lineTo(0, CARD_H); ctx.fill()
}
function header(ctx, hh) {
  const g = ctx.createLinearGradient(0, 0, CARD_W, 0); g.addColorStop(0, C.navy); g.addColorStop(1, C.navy2)
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(CARD_W, 0); ctx.lineTo(CARD_W, hh - 3); ctx.bezierCurveTo(60, hh + 1.5, 30, hh - 2.5, 0, hh); ctx.closePath(); ctx.fill()
  ctx.fillStyle = 'rgba(70,150,230,.55)'; ctx.beginPath(); ctx.moveTo(34, 0); ctx.bezierCurveTo(48, 6, 62, 3, 72, hh - 4.5); ctx.lineTo(CARD_W, hh - 3); ctx.lineTo(CARD_W, 0); ctx.closePath(); ctx.fill()
  ctx.strokeStyle = C.gold; ctx.lineWidth = 0.45; ctx.beginPath(); ctx.moveTo(56, hh + 0.4); ctx.bezierCurveTo(68, hh - 3, 76, hh - 6, CARD_W, hh - 9); ctx.stroke()
}

export async function renderFront(d, a, k = 11.81) {
  const cv = document.createElement('canvas'); cv.width = Math.round(CARD_W * k); cv.height = Math.round(CARD_H * k)
  const ctx = cv.getContext('2d'); ctx.scale(k, k); ctx.textBaseline = 'alphabetic'
  frontBg(ctx); header(ctx, 12.8)
  // judul sekolah
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'
  const nm = String(a.schoolName || 'SD NEGERI TANJUNG BARU').toUpperCase()
  fit(ctx, nm, 62, 4.7, 2.8, '800'); ctx.fillText(nm, 3.2, 6.2)
  const addr = a.address || ''
  if (addr) { fit(ctx, addr, 62, 2.4, 1.6); ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fillText(addr, 3.2, 9.9) }
  // logo
  const lx = 73.6, ly = 1.3, ls = 11
  // logo digambar dengan bentuk aslinya (tidak dipotong lingkaran, tanpa alas putih), seluruhnya terlihat
  if (a.logo) containTrim(ctx, cleanLogo(a.logo), lx + 0.1, 0.6, 10.8, 10.8) // sedikit lebih ke atas agar tidak menempel ke QR
  // foto (bingkai putih)
  ctx.save(); ctx.shadowColor = 'rgba(10,47,107,.35)'; ctx.shadowBlur = 1.2; ctx.shadowOffsetY = 0.4; ctx.fillStyle = '#fff'; ctx.fillRect(3.2, 10.6, 19.2, 25.6); ctx.restore()
  if (a.photo) cover(ctx, a.photo, 4, 11.4, 17.6, 24)
  else { ctx.fillStyle = '#dbe8f5'; ctx.fillRect(4, 11.4, 17.6, 24); ctx.fillStyle = '#7a93b0'; ctx.textAlign = 'center'; font(ctx, 3, 'bold'); ctx.fillText('FOTO', 12.8, 24); ctx.textAlign = 'left' }
  // identitas
  ctx.fillStyle = C.navy
  const name = String(d.full_name || '').trim()
  const maxN = 38
  font(ctx, 5, '800')
  let size = 5, lines = [name]
  if (ctx.measureText(name).width > maxN) {
    size = 4.1; font(ctx, size, '800'); lines = wrap(ctx, name, maxN)
    while (lines.length > 2 && size > 2.2) { size -= 0.2; font(ctx, size, '800'); lines = wrap(ctx, name, maxN) } // nama tidak pernah dipotong
  }
  let y = lines.length === 1 ? 18 : 16.2
  lines.forEach((l) => { fit(ctx, l, maxN, size, 2.4, '800'); ctx.fillText(l, 25.6, y); y += size * 1.05 })
  y += lines.length === 1 ? 2.3 : 1.4
  ctx.fillStyle = C.ink
  const row = (t, sz, w) => { fit(ctx, t, 32.4, sz, 1.6, w); ctx.fillText(t, 25.6, y) }
  row(`NISN : ${d.nisn || '-'}`, 3.0, '800'); y += 3.6
  row(`Tempat Lahir : ${d.birth_place || '-'}`, 2.45, '600'); y += 3.1
  row(`Tanggal Lahir : ${fmtTanggal(d.birth_date) || '-'}`, 2.45, '600')
  // QR
  ctx.fillStyle = '#fff'; ctx.fillRect(65, 13.2, 18.2, 18.2)
  if (a.qr) ctx.drawImage(a.qr, 65.6, 13.8, 17, 17)
  // barcode
  if (d.nisn) {
    const bc = document.createElement('canvas')
    try { JsBarcode(bc, String(d.nisn), { format: 'CODE128', displayValue: false, margin: 0, height: 60, width: 2 }) } catch { bc.width = 0 }
    if (bc.width > 0) {
      ctx.fillStyle = '#fff'; ctx.fillRect(3.2, 37.4, 30, 6.4)
      ctx.drawImage(bc, 4.2, 38.2, 28, 4.2)
      ctx.fillStyle = C.ink; font(ctx, 2.4, "700"); ctx.textAlign = "center"; ctx.fillText(String(d.nisn), 18.2, 46); ctx.textAlign = "left"
    }
  }
  // pengesahan: label, stempel, tanda tangan, nama, NIP
  ctx.fillStyle = C.ink; font(ctx, 2.15, '600'); ctx.fillText('Mengetahui,', 58.4, 34.2); ctx.fillText('Kepala Sekolah', 58.4, 36.5)
  ctx.save(); ctx.globalCompositeOperation = 'multiply'
  // cap menempel: tepi kanannya menutup sedikit awal tanda tangan dan awal nama (multiply, teks tetap terbaca), tidak menutupi semuanya
  if (a.stamp) { ctx.globalAlpha = 0.9; containTrim(ctx, a.stamp, 50.2, 35.4, 12, 12, 'right') }
  ctx.globalAlpha = 1
  if (a.signature) containTrim(ctx, a.signature, 59.6, 37, 20, 6.4, 'left')
  ctx.restore()
  const pn = a.principalName || ''
  if (pn) { ctx.fillStyle = C.ink; fit(ctx, pn, 25.4, 2.8, 1.7, '800'); ctx.fillText(pn, 58.4, 45.6) }
  if (a.principalNip) { ctx.fillStyle = C.ink; const t = `NIP. ${a.principalNip}`; fit(ctx, t, 25.4, 2.2, 1.4, '600'); ctx.fillText(t, 58.4, 48.1) }
  // pita bawah
  const gb = ctx.createLinearGradient(0, 0, 50, 0); gb.addColorStop(0, C.navy); gb.addColorStop(1, C.navy2)
  ctx.fillStyle = gb; ctx.beginPath(); ctx.moveTo(0, 47.2); ctx.lineTo(40, 47.2); ctx.lineTo(44.5, CARD_H); ctx.lineTo(0, CARD_H); ctx.closePath(); ctx.fill()
  ctx.strokeStyle = C.gold; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(66, CARD_H); ctx.bezierCurveTo(74, 52, 80, 51.4, CARD_W, 49.2); ctx.stroke()
  // ikon kalender
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.3; rr(ctx, 3.3, 48.7, 3.2, 3.0, 0.4); ctx.stroke(); ctx.fillStyle = '#fff'; ctx.fillRect(3.3, 48.7, 3.2, 0.8)
  ctx.fillStyle = '#fff'; font(ctx, 2.3, '700')
  const tgl = fmtTanggal(a.issueDate)
  ctx.fillText(tgl ? `Diterbitkan : ${tgl}` : 'Diterbitkan : -', 7.6, 50.9)
  // keterangan (tanpa masa berlaku/tanggal kedaluwarsa)
  ctx.fillStyle = 'rgba(255,255,255,.9)'; font(ctx, 1.65, '600')
  { const t = 'Identitas siswa selama menempuh pendidikan'; fit(ctx, t, 31, 1.65, 1.2, '600'); ctx.fillText(t, 7.6, 53.1) }
  return cv
}

function wavyFlag(ctx, x, y, w, h) {
  const wv = (yy, dir) => { ctx.bezierCurveTo(x + w * 0.66, yy + dir * 1.4, x + w * 0.33, yy - dir * 1.4, x, yy) }
  ctx.fillStyle = '#d71920'; ctx.beginPath(); ctx.moveTo(x, y); ctx.bezierCurveTo(x + w * 0.33, y - 1.4, x + w * 0.66, y + 1.4, x + w, y); ctx.lineTo(x + w, y + h / 2); wv(y + h / 2, 1); ctx.closePath(); ctx.fill()
  ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(x, y + h / 2); ctx.bezierCurveTo(x + w * 0.33, y + h / 2 - 1.4, x + w * 0.66, y + h / 2 + 1.4, x + w, y + h / 2); ctx.lineTo(x + w, y + h); ctx.bezierCurveTo(x + w * 0.66, y + h + 1.4, x + w * 0.33, y + h - 1.4, x, y + h); ctx.closePath()
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.25)'; ctx.shadowBlur = 0.6; ctx.fill(); ctx.restore()
}

export async function renderBack(a, k = 11.81) {
  const cv = document.createElement('canvas'); cv.width = Math.round(CARD_W * k); cv.height = Math.round(CARD_H * k)
  const ctx = cv.getContext('2d'); ctx.scale(k, k); ctx.textBaseline = 'alphabetic'
  frontBg(ctx)
  // siluet sekolah samar (ornamen pendidikan)
  ctx.fillStyle = 'rgba(31,120,209,.13)'
  ctx.fillRect(66, 36, 15, 10); ctx.beginPath(); ctx.moveTo(64.5, 36.2); ctx.lineTo(73.5, 31); ctx.lineTo(82.5, 36.2); ctx.closePath(); ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,.7)'; for (let i = 0; i < 4; i++) ctx.fillRect(67.6 + i * 3.4, 38, 1.8, 2.4)
  // header
  header(ctx, 12.3)
  wavyFlag(ctx, 66.5, 1.2, 17.5, 8.4)
  ctx.fillStyle = '#fff'; ctx.textAlign = 'left'
  fit(ctx, 'IKRAR PELAJAR INDONESIA', 60, 4.9, 3, '800'); ctx.fillText('IKRAR PELAJAR INDONESIA', 4.2, 6.3)
  font(ctx, 2.55, '600', 'italic'); ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.fillText('Kami Pelajar Indonesia, berikrar untuk:', 4.2, 10.2)
  // lima ikrar (satu ukuran huruf untuk semua baris: ukuran terkecil yang diperlukan agar semuanya muat)
  const ikrarSize = Math.min(...IKRAR.map((t) => fit(ctx, t, 71.5, 3.35, 2.2, '700')))
  IKRAR.forEach((t, i) => {
    const cy = 18.6 + i * 5.55
    ctx.fillStyle = C.navy; ctx.beginPath(); ctx.arc(7.6, cy, 2.05, 0, Math.PI * 2); ctx.fill()
    ctx.lineWidth = 0.3; ctx.strokeStyle = C.gold; ctx.stroke()
    ctx.fillStyle = '#fff'; font(ctx, 2.7, '800'); ctx.textAlign = 'center'; ctx.fillText(String(i + 1), 7.6, cy + 0.95); ctx.textAlign = 'left'
    ctx.fillStyle = C.navy; font(ctx, ikrarSize, '700'); ctx.fillText(t, 11.6, cy + 1.15)
  })
  // pita janji
  const gb = ctx.createLinearGradient(0, 0, CARD_W, 0); gb.addColorStop(0, C.navy); gb.addColorStop(1, C.navy2)
  ctx.fillStyle = gb; ctx.beginPath(); ctx.moveTo(0, 46.2); ctx.bezierCurveTo(30, 44.6, 58, 47.4, CARD_W, 45); ctx.lineTo(CARD_W, CARD_H); ctx.lineTo(0, CARD_H); ctx.closePath(); ctx.fill()
  ctx.strokeStyle = C.gold; ctx.lineWidth = 0.4; ctx.beginPath(); ctx.moveTo(0, 46.2); ctx.bezierCurveTo(30, 44.6, 58, 47.4, CARD_W, 45); ctx.stroke()
  // buku terbuka
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.35; ctx.beginPath(); ctx.moveTo(4.2, 50.6); ctx.quadraticCurveTo(6.4, 49.4, 8.6, 50.6); ctx.lineTo(8.6, 53); ctx.quadraticCurveTo(6.4, 51.8, 4.2, 53); ctx.closePath(); ctx.moveTo(6.4, 49.9); ctx.lineTo(6.4, 52.4); ctx.stroke()
  ctx.fillStyle = '#fff'; font(ctx, 2.4, '600', 'italic'); ctx.textAlign = 'left'
  const lines = wrap(ctx, JANJI, 70)
  lines.slice(0, 2).forEach((l, i) => ctx.fillText(l, 11.4, 49.7 + i * 3.1))
  return cv
}

// Aset bersama (dimuat sekali untuk seluruh kartu)
export async function loadAssets(settings, urls) {
  const [logo, signature, stamp] = await Promise.all([loadImg(urls.logo), loadImg(urls.signature), loadImg(urls.stamp)])
  return { schoolName: settings?.school_name, address: settings?.school_address, principalName: settings?.principal_name, principalNip: settings?.principal_nip, issueDate: settings?.card_issue_date, logo, signature, stamp }
}
export async function renderStudent(student, shared, k) {
  const [photo, qr] = await Promise.all([loadImg(student.photo), loadImg(student.qr)])
  const a = { ...shared, photo, qr }
  return { front: await renderFront(student, a, k), back: await renderBack(a, k) }
}
export const toBlob = (cv, q = 0.92) => new Promise((r) => cv.toBlob(r, 'image/jpeg', q))
