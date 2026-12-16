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

// Komposisi pasfoto 3:4: tinggi bingkai = 2,7x tinggi kotak wajah, titik tengah wajah di 45% dari atas.
// adj: { zoom (>=1 memperbesar), dx, dy (-1..1 geser) }. Bila wajah tidak ada: potong tengah ("cover").
export function cropRect(face, imgW, imgH, adj = {}) {
  const zoom = Math.max(0.5, adj.zoom || 1), dx = adj.dx || 0, dy = adj.dy || 0
  let H, W, left, top
  if (face && face.w > 0 && face.h > 0) {
    H = (face.h * 2.7) / zoom; W = H * 0.75
    left = face.x + face.w / 2 - W / 2 + dx * W * 0.25
    top = face.y + face.h / 2 - 0.45 * H + dy * H * 0.25
  } else {
    H = Math.min(imgH, imgW / 0.75) / zoom; W = H * 0.75
    left = (imgW - W) / 2 + dx * W * 0.25; top = (imgH - H) / 2 + dy * H * 0.25
  }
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

// alpha 0..255 (Uint8ClampedArray w*h): haluskan tepi, buang bayangan lemah, dan PASTIKAN area wajah tetap utuh.
export function refineAlpha(alpha, w, h, face /* di koordinat kanvas hasil crop, atau null */) {
  const out = new Uint8ClampedArray(alpha.length)
  for (let i = 0; i < alpha.length; i++) {
    const a = alpha[i] / 255
    const t = Math.min(1, Math.max(0, (a - 0.18) / 0.64)) // di bawah 0,18 -> 0 ; di atas 0,82 -> 1
    out[i] = Math.round(t * t * (3 - 2 * t) * 255) // smoothstep
  }
  if (face) { // elips pelindung wajah: tidak boleh ada lubang pada wajah akibat kesalahan mask
    // Kotak wajah detektor jauh lebih lebar dari wajah sebenarnya (memuat latar di samping kepala), jadi yang dipaksa utuh
    // hanya INTI wajah (elips kecil); tepi kepala/rambut ditentukan oleh mask agar latar tidak ikut terbawa.
    const cx = face.x + face.w / 2, cy = face.y + face.h / 2 + face.h * 0.04, rx = face.w * 0.24, ry = face.h * 0.27
    const y0 = Math.max(0, Math.floor(cy - ry)), y1 = Math.min(h - 1, Math.ceil(cy + ry))
    for (let y = y0; y <= y1; y++) {
      const dyy = (y - cy) / ry, span = Math.sqrt(Math.max(0, 1 - dyy * dyy)) * rx
      const x0 = Math.max(0, Math.floor(cx - span)), x1 = Math.min(w - 1, Math.ceil(cx + span))
      for (let x = x0; x <= x1; x++) out[y * w + x] = 255
    }
  }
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
    await put('FOTO_SISWA_ASLI', pack.original)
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
