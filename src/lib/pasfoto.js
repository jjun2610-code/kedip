// Pengolahan pasfoto otomatis di peramban (gratis, tanpa server): deteksi wajah -> crop 3:4 -> hapus background
// -> hasil latar merah #FF0000 + PNG transparan. Wajah TIDAK diubah bentuknya: model hanya menghasilkan mask
// (alpha) dan piksel RGB asli dipertahankan apa adanya. Model dihosting sendiri di /models/human (tanpa CDN).
// Mesin (TensorFlow.js via @vladmandic/human) dimuat malas hanya saat fitur dipakai.

export const OUT_W = 720
export const OUT_H = 960
export const ORIG_MAX = 1600
export const RED = '#FF0000'
const MODEL_BASE = '/models/human/'
const SIZE_RED_MAX = 280 * 1024 // PHOTO_MAX server = 300 KB
const SIZE_BIG_MAX = 1900 * 1024 // ASSET_MAX server = 2 MB

// ---------- Geometri (murni, dapat diuji) ----------

// Komposisi pasfoto 3:4: tinggi bingkai = 2,25x tinggi kotak wajah (kepala ~58% tinggi foto, bahu terlihat),
// titik tengah wajah di 44% dari atas.
// adj: { zoom (>=1 memperbesar), dx, dy (-1..1 geser) }. Bila wajah tidak ada: potong tengah ("cover").
export function cropRect(face, imgW, imgH, adj = {}) {
  const zoom = Math.max(0.5, adj.zoom || 1), dx = adj.dx || 0, dy = adj.dy || 0
  let H, W, left, top
  if (face && face.w > 0 && face.h > 0) {
    H = (face.h * 2.25) / zoom; W = H * 0.75
    left = face.x + face.w / 2 - W / 2 + dx * W * 0.25
    top = face.y + face.h / 2 - 0.44 * H + dy * H * 0.25
  } else {
    H = Math.min(imgH, imgW / 0.75) / zoom; W = H * 0.75
    left = (imgW - W) / 2 + dx * W * 0.25; top = (imgH - H) / 2 + dy * H * 0.25
  }
  // Bingkai tidak boleh keluar dari foto (tidak ada pita merah/abu di tepi): perkecil bila terlalu besar, lalu geser masuk.
  const k = Math.min(1, imgH / H, imgW / W)
  if (k < 1) { const cx = left + W / 2, cy = top + H / 2; W *= k; H *= k; left = cx - W / 2; top = cy - H / 2 }
  left = Math.min(Math.max(0, left), imgW - W); top = Math.min(Math.max(0, top), imgH - H)
  return { x: left, y: top, w: W, h: H }
}

// Pilih wajah terbesar (siswa di depan kamera); lainnya diabaikan dan dilaporkan.
export function pickFace(faces) {
  const ok = (faces || []).filter((f) => f?.box && f.box[2] > 0 && f.box[3] > 0)
  if (!ok.length) return { face: null, count: 0 }
  const best = ok.reduce((a, b) => (b.box[2] * b.box[3] > a.box[2] * a.box[3] ? b : a))
  const [x, y, w, h] = best.box
  return { face: { x, y, w, h, score: best.score ?? best.boxScore ?? null }, count: ok.length }
}

// Bersihkan mask biner: buang bercak terpisah (hanya komponen yang memuat inti wajah/terbesar dipertahankan) dan
// tutup lubang kecil di dalam badan. Mengembalikan Uint8Array 0/1.
export function cleanMask(m, w, h, seed /* {x,y} titik di dalam orang, atau null */) {
  const n = w * h, lab = new Int32Array(n), sizes = [0]
  let L = 0
  const stack = new Int32Array(n)
  for (let i = 0; i < n; i++) {
    if (!m[i] || lab[i]) continue
    L++; let sp = 0, cnt = 0; stack[sp++] = i; lab[i] = L
    while (sp) {
      const c = stack[--sp]; cnt++
      const x = c % w, y = (c / w) | 0
      if (x > 0 && m[c - 1] && !lab[c - 1]) { lab[c - 1] = L; stack[sp++] = c - 1 }
      if (x < w - 1 && m[c + 1] && !lab[c + 1]) { lab[c + 1] = L; stack[sp++] = c + 1 }
      if (y > 0 && m[c - w] && !lab[c - w]) { lab[c - w] = L; stack[sp++] = c - w }
      if (y < h - 1 && m[c + w] && !lab[c + w]) { lab[c + w] = L; stack[sp++] = c + w }
    }
    sizes.push(cnt)
  }
  let keep = 0
  if (seed) { const sx = Math.min(w - 1, Math.max(0, Math.round(seed.x))), sy = Math.min(h - 1, Math.max(0, Math.round(seed.y))); keep = lab[sy * w + sx] }
  if (!keep) { let best = 0; for (let k = 1; k <= L; k++) if (sizes[k] > best) { best = sizes[k]; keep = k } }
  const out = new Uint8Array(n)
  for (let i = 0; i < n; i++) out[i] = lab[i] === keep ? 1 : 0
  // lubang: latar (0) yang tidak tersambung ke tepi gambar dan kecil -> isi
  const seen = new Uint8Array(n), maxHole = Math.round(n * 0.015)
  for (let i = 0; i < n; i++) {
    if (out[i] || seen[i]) continue
    let sp = 0, cnt = 0, touches = false; const cells = []; stack[sp++] = i; seen[i] = 1
    while (sp) {
      const c = stack[--sp]; cnt++; if (cnt <= maxHole + 1) cells.push(c)
      const x = c % w, y = (c / w) | 0
      if (x === 0 || y === 0 || x === w - 1 || y === h - 1) touches = true
      if (x > 0 && !out[c - 1] && !seen[c - 1]) { seen[c - 1] = 1; stack[sp++] = c - 1 }
      if (x < w - 1 && !out[c + 1] && !seen[c + 1]) { seen[c + 1] = 1; stack[sp++] = c + 1 }
      if (y > 0 && !out[c - w] && !seen[c - w]) { seen[c - w] = 1; stack[sp++] = c - w }
      if (y < h - 1 && !out[c + w] && !seen[c + w]) { seen[c + w] = 1; stack[sp++] = c + w }
    }
    if (!touches && cnt <= maxHole) for (const c of cells) out[c] = 1
  }
  return out
}

// erosi persegi (r piksel) lalu pengaburan 3x3 pada mask biner -> tepi bersih 1-2 px tanpa sisa warna latar.
function erodeBlur(m, w, h, r) {
  const e = new Uint8Array(m.length)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let ok = 1
    for (let dy = -r; dy <= r && ok; dy++) for (let dx = -r; dx <= r; dx++) {
      const yy = y + dy, xx = x + dx
      if (yy < 0 || xx < 0 || yy >= h || xx >= w) continue // tepi gambar dianggap sama (badan memotong bingkai)
      if (!m[yy * w + xx]) { ok = 0; break }
    }
    e[y * w + x] = ok
  }
  const o = new Float32Array(m.length)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let sum = 0, c = 0
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy < 0 || xx < 0 || yy >= h || xx >= w) continue; sum += e[yy * w + xx]; c++ }
    o[y * w + x] = sum / c
  }
  return o
}

// Penghalus: kotak buram terpisah (rata-rata) r piksel, dua kali ~ Gauss. Meratakan "anak tangga" pada tepi mask beresolusi rendah.
function boxBlur(src, w, h, r) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length), k = 2 * r + 1
  for (let y = 0; y < h; y++) {
    const o = y * w; let sum = 0
    for (let x = -r; x <= r; x++) sum += src[o + Math.min(w - 1, Math.max(0, x))]
    for (let x = 0; x < w; x++) {
      tmp[o + x] = sum / k
      sum += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0
    for (let y = -r; y <= r; y++) sum += tmp[Math.min(h - 1, Math.max(0, y)) * w + x]
    for (let y = 0; y < h; y++) {
      out[y * w + x] = sum / k
      sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x]
    }
  }
  return out
}
// Penutupan morfologi (dilasi lalu erosi, kotak r): menutup celah/garis latar sempit (<= 2r piksel) di dalam badan.
function morphClose(m, w, h, r) {
  const pass = (src, horiz, wantMax) => {
    const out = new Uint8Array(src.length)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = wantMax ? 0 : 1
      for (let d = -r; d <= r; d++) {
        const xx = horiz ? x + d : x, yy = horiz ? y : y + d
        const a = (xx < 0 || yy < 0 || xx >= w || yy >= h) ? (wantMax ? 0 : 1) : src[yy * w + xx] // luar bingkai: netral
        if (wantMax ? a : !a) { v = wantMax ? 1 : 0; break }
      }
      out[y * w + x] = v
    }
    return out
  }
  return pass(pass(pass(pass(m, true, true), false, true), true, false), false, false)
}

// alpha 0..255 (Uint8ClampedArray w*h) -> alpha bersih: smoothstep, buang bercak/lubang, kikis tepi, dan
// PASTIKAN inti wajah tetap utuh (hanya elips kecil, bukan seluruh kotak deteksi).
export function refineAlpha(alpha, w, h, face /* di koordinat kanvas hasil crop, atau null */) {
  const n = alpha.length, soft = new Float32Array(n), bin = new Uint8Array(n)
  const a0 = new Float32Array(n); for (let i = 0; i < n; i++) a0[i] = alpha[i] / 255
  const sm = boxBlur(boxBlur(a0, w, h, 4), w, h, 4) // haluskan tepi bergerigi sebelum dibulatkan
  for (let i = 0; i < n; i++) {
    const a = sm[i]
    const t = Math.min(1, Math.max(0, (a - 0.3) / 0.5)) // di bawah 0,30 -> 0 ; di atas 0,80 -> 1
    soft[i] = t * t * (3 - 2 * t); bin[i] = soft[i] >= 0.5 ? 1 : 0
  }
  const cx = face ? face.x + face.w / 2 : 0, cy = face ? face.y + face.h * 0.44 : 0, rx = face ? face.w * 0.16 : 0, ry = face ? face.h * 0.17 : 0
  const inCore = (x, y) => { const dx = (x - cx) / rx, dy = (y - cy) / ry; return dx * dx + dy * dy <= 1 }
  if (face) for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(h - 1, Math.ceil(cy + ry)); y++) for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(w - 1, Math.ceil(cx + rx)); x++) if (inCore(x, y)) bin[y * w + x] = 1
  const clean = cleanMask(morphClose(bin, w, h, 3), w, h, face ? { x: cx, y: cy } : null)
  const edge = erodeBlur(clean, w, h, 1)
  const out = new Uint8ClampedArray(n)
  for (let i = 0; i < n; i++) out[i] = Math.round(soft[i] * edge[i] * 255)
  if (face) for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(h - 1, Math.ceil(cy + ry)); y++) for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(w - 1, Math.ceil(cx + rx)); x++) if (inCore(x, y)) out[y * w + x] = 255
  return out
}

// Penilaian kualitas mask agar hasil buruk diberi peringatan (bukan disimpan diam-diam).
export function maskStats(alpha, w, h, face) {
  let fg = 0
  for (let i = 0; i < alpha.length; i++) if (alpha[i] > 127) fg++
  const frac = fg / alpha.length
  let border = 0, bn = 0
  for (let x = 0; x < w; x++) { border += alpha[x] > 127 ? 1 : 0; bn++ }
  for (let x = 0; x < w; x++) { border += alpha[(h - 1) * w + x] > 127 ? 1 : 0; bn++ }
  void face
  return { fgFraction: frac, topBorderFg: border / bn }
}

// ---------- Mesin model ----------

let enginePromise = null
export function loadEngine() {
  if (!enginePromise) {
    enginePromise = (async () => {
      const { Human } = await import('@vladmandic/human')
      const h = new Human({
        backend: 'webgl', modelBasePath: MODEL_BASE, debug: false, async: false, cacheSensitivity: 0, filter: { enabled: false },
        face: { enabled: true, detector: { modelPath: 'blazeface.json', rotation: false, maxDetected: 5, minConfidence: 0.4 }, mesh: { enabled: false }, iris: { enabled: false }, description: { enabled: false }, emotion: { enabled: false }, antispoof: { enabled: false }, liveness: { enabled: false } },
        body: { enabled: false }, hand: { enabled: false }, object: { enabled: false }, gesture: { enabled: false },
        segmentation: { enabled: false, modelPath: 'rvm.json', ratio: 0.5, mode: 'default' },
      })
      await h.load()
      return h
    })().catch((e) => { enginePromise = null; throw e })
  }
  return enginePromise
}

const mkCanvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c }
const toBlob = (c, type, q) => new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Gagal membuat gambar'))), type, q))
async function jpegUnder(c, max, q0 = 0.92) {
  let q = q0, b = await toBlob(c, 'image/jpeg', q)
  while (b.size > max && q > 0.5) { q -= 0.06; b = await toBlob(c, 'image/jpeg', q) }
  return b
}
async function pngUnder(c, max) {
  let cur = c, b = await toBlob(cur, 'image/png')
  for (let s = 0.9; b.size > max && s > 0.4; s -= 0.1) {
    const n = mkCanvas(Math.round(c.width * s), Math.round(c.height * s)); n.getContext('2d').drawImage(c, 0, 0, n.width, n.height)
    cur = n; b = await toBlob(cur, 'image/png')
  }
  return b
}

async function segmentAlpha(human, canvas, modelPath, passes) {
  const n = OUT_W * OUT_H
  let last = null
  human.config.segmentation.modelPath = modelPath
  try {
    for (let i = 0; i < passes; i++) {
      const t = await human.segmentation(canvas, { segmentation: { enabled: true, modelPath } })
      if (!t) throw new Error('mask kosong')
      const d = await t.data(); const ch = t.shape[t.shape.length - 1]; t.dispose?.()
      if (d.length !== n * ch) throw new Error('ukuran mask tidak cocok')
      const a = new Uint8ClampedArray(n)
      for (let j = 0; j < n; j++) a[j] = ch === 4 ? d[j * 4 + 3] : Math.round(d[j * ch] * 255) // RGBA 0..255 atau satu kanal 0..1
      last = a
    }
  } finally { human.config.segmentation.enabled = false }
  return last
}
export const maskLooksBad = (a, w, h) => { const st = maskStats(a, w, h); return st.fgFraction < 0.08 || st.fgFraction > 0.97 }

// ---------- Alur utama ----------

// Tahap 1: baca foto (orientasi EXIF dihormati), simpan versi asli (maks 1600 px) dan deteksi wajah.
export async function analyze(file) {
  const bmp = await createImageBitmap(file)
  const sc = Math.min(1, ORIG_MAX / Math.max(bmp.width, bmp.height))
  const src = mkCanvas(Math.round(bmp.width * sc), Math.round(bmp.height * sc))
  src.getContext('2d').drawImage(bmp, 0, 0, src.width, src.height)
  bmp.close?.()
  const original = await jpegUnder(src, SIZE_BIG_MAX, 0.9)
  let face = null, count = 0, engineError = null
  try {
    const human = await loadEngine()
    const r = await human.detect(src, { segmentation: { enabled: false } })
    const p = pickFace(r.face); face = p.face; count = p.count
  } catch (e) { engineError = e }
  return { src, original, face, faceCount: count, engineError }
}

// Simpan-cepat (sesi pemotretan): TANPA deteksi wajah/segmentasi/crop. Hanya menyiapkan foto asli (maks 1600 px) dan
// foto kartu (maks 960 px, <= 280 KB) apa adanya. Pengolahan latar merah/PNG dilakukan belakangan lewat Edit Siswa.
export async function quickPack(file) {
  const bmp = await createImageBitmap(file)
  const sc = Math.min(1, ORIG_MAX / Math.max(bmp.width, bmp.height))
  const src = mkCanvas(Math.round(bmp.width * sc), Math.round(bmp.height * sc))
  src.getContext('2d').drawImage(bmp, 0, 0, src.width, src.height)
  bmp.close?.()
  const original = await jpegUnder(src, SIZE_BIG_MAX, 0.9)
  const sc2 = Math.min(1, 960 / Math.max(src.width, src.height))
  const card = mkCanvas(Math.round(src.width * sc2), Math.round(src.height * sc2))
  const g = card.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, card.width, card.height)
  const red = await jpegUnder(card, SIZE_RED_MAX, 0.9) // berkas utama (penunjuk kartu); belum latar merah sampai diolah
  return { original, red, png: null, mode: 'quick', warnings: [], faceFound: null }
}

// Tahap 2: crop 3:4 + hapus background. adj dapat diubah pengguna (zoom/geser) lalu dirender ulang.
export async function render(an, adj = {}) {
  const warnings = []
  if (an.engineError) warnings.push('Mesin pengolah foto tidak dapat dimuat (periksa koneksi internet).')
  else if (!an.face) warnings.push('Wajah tidak terdeteksi. Foto dipotong di tengah; pastikan wajah terlihat jelas atau ambil ulang.')
  else if (an.faceCount > 1) warnings.push('Terdeteksi lebih dari satu wajah; yang terbesar dipakai.')
  const r = cropRect(an.face, an.src.width, an.src.height, adj)
  const crop = mkCanvas(OUT_W, OUT_H)
  const g = crop.getContext('2d')
  g.fillStyle = '#808080'; g.fillRect(0, 0, OUT_W, OUT_H) // area di luar foto (jika ada) diisi netral lalu diganti latar
  g.imageSmoothingQuality = 'high'
  g.drawImage(an.src, r.x, r.y, r.w, r.h, 0, 0, OUT_W, OUT_H)
  const k = OUT_W / r.w
  const faceInCrop = an.face ? { x: (an.face.x - r.x) * k, y: (an.face.y - r.y) * k, w: an.face.w * k, h: an.face.h * k } : null

  let mode = 'full', alpha = null
  if (!an.engineError) {
    try {
      const human = await loadEngine()
      let a = await segmentAlpha(human, crop, 'rvm.json', 3) // RVM bersifat rekuren: beberapa lintasan pada foto yang sama menstabilkan mask
      if (maskLooksBad(a, OUT_W, OUT_H)) { const b = await segmentAlpha(human, crop, 'selfie.json', 1); if (!maskLooksBad(b, OUT_W, OUT_H)) a = b }
      alpha = refineAlpha(a, OUT_W, OUT_H, faceInCrop)
      const st = maskStats(alpha, OUT_W, OUT_H, faceInCrop)
      if (st.fgFraction < 0.08 || st.fgFraction > 0.97) warnings.push('Pemisahan background kurang baik. Coba foto dengan latar lebih polos atau sesuaikan posisi.')
    } catch (e) { alpha = null; warnings.push('Penghapus background gagal: ' + (e?.message || e)) }
  }
  if (!alpha) mode = 'crop'

  const redC = mkCanvas(OUT_W, OUT_H), rg = redC.getContext('2d')
  let pngC = null
  if (mode === 'full') {
    pngC = mkCanvas(OUT_W, OUT_H)
    const img = g.getImageData(0, 0, OUT_W, OUT_H) // RGB asli dipertahankan; hanya alpha yang diganti
    for (let i = 0; i < alpha.length; i++) img.data[i * 4 + 3] = alpha[i]
    pngC.getContext('2d').putImageData(img, 0, 0)
    rg.fillStyle = RED; rg.fillRect(0, 0, OUT_W, OUT_H); rg.drawImage(pngC, 0, 0)
  } else rg.drawImage(crop, 0, 0)
  return { mode, warnings, face: an.face, faceCount: an.faceCount, crop, redCanvas: redC, pngCanvas: pngC }
}

// Tahap 3: encode semua hasil siap unggah.
export async function encode(an, rd) {
  const red = await jpegUnder(rd.redCanvas, SIZE_RED_MAX, 0.92)
  const png = rd.pngCanvas ? await pngUnder(rd.pngCanvas, SIZE_BIG_MAX) : null
  return { original: an.original, red, png, mode: rd.mode, warnings: rd.warnings, faceFound: !!an.face }
}

// Simpan 3 hasil untuk SATU siswa. studentId diikat di sini (bukan diambil dari state) agar tidak tertukar.
// Urutan: asli -> PNG -> merah (terakhir, karena yang menggerakkan penunjuk kartu/avatar).
export async function savePasfoto(studentId, pack, upload) {
  if (!studentId) throw new Error('ID siswa kosong')
  const done = []
  const put = async (kind, blob) => {
    const f = await upload(kind, studentId, blob)
    if (!f?.id || (f.kind && f.kind !== kind)) throw new Error(`Respons unggahan ${kind} tidak sesuai`)
    done.push(kind)
  }
  try {
    if (pack.original) await put('FOTO_SISWA_ASLI', pack.original) // pengolahan massal tidak mengunggah ulang foto asli
    if (pack.png) await put('FOTO_SISWA_PNG', pack.png)
    await put('FOTO_SISWA', pack.red)
  } catch (e) { e.saved = done; throw e }
  return done
}

// Menandai File hasil olah agar formulir lama (yang hanya membawa satu File) bisa membawa ketiga hasil.
export function packAsFile(pack) {
  const f = new File([pack.red], 'pasfoto.jpg', { type: 'image/jpeg' })
  f.pasfoto = pack
  return f
}

// Pengolahan massal: dari baris kedip_files AKTIF (owner_id, kind, id, created_at) pilih siswa yang punya foto asli
// tetapi belum diolah (tidak ada PNG, atau PNG lebih lama dari foto asli). Foto lama tanpa foto asli dilewati.
export function needsProcessing(rows) {
  const by = new Map()
  for (const r of rows || []) {
    if (r.deleted_at || !r.owner_id) continue
    if (r.kind !== 'FOTO_SISWA_ASLI' && r.kind !== 'FOTO_SISWA_PNG') continue
    const o = by.get(r.owner_id) || {}
    if (!o[r.kind] || String(r.created_at) > String(o[r.kind].created_at)) o[r.kind] = r
    by.set(r.owner_id, o)
  }
  const out = []
  for (const [studentId, o] of by) {
    if (!o.FOTO_SISWA_ASLI) continue
    if (o.FOTO_SISWA_PNG && String(o.FOTO_SISWA_PNG.created_at) >= String(o.FOTO_SISWA_ASLI.created_at)) continue
    out.push({ studentId, asliId: o.FOTO_SISWA_ASLI.id })
  }
  return out
}
