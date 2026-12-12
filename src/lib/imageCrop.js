// Potong gambar ke rasio 3:4 (foto siswa) dengan zoom dan geser. Dipakai Foto Cepat.
export const CROP_W = 300
export const CROP_H = 400

export async function loadBitmap(file) {
  // createImageBitmap menghormati orientasi EXIF (foto HP tidak miring)
  return createImageBitmap(file)
}

export function drawCrop(canvas, bmp, zoom = 1, px = 0, py = 0, w = CROP_W, h = CROP_H) {
  canvas.width = w; canvas.height = h
  const base = Math.max(w / bmp.width, h / bmp.height) * zoom
  const dw = bmp.width * base, dh = bmp.height * base
  const ox = (w - dw) / 2 + px * (dw - w) / 2
  const oy = (h - dh) / 2 + py * (dh - h) / 2
  const g = canvas.getContext('2d')
  g.fillStyle = '#fff'; g.fillRect(0, 0, w, h)
  g.drawImage(bmp, ox, oy, dw, dh)
}

export function cropToBlob(bmp, zoom, px, py, w = 720, h = 960, quality = 0.9) {
  const c = document.createElement('canvas')
  drawCrop(c, bmp, zoom, px, py, w, h)
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('Gagal memproses foto'))), 'image/jpeg', quality))
}
