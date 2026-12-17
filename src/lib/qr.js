// QR siswa = tautan ke halaman login QR. Bagian setelah # tidak dikirim ke server web, referer, atau log.
// Isi QR hanya penanda (qr_id); bukti identitas diverifikasi oleh backend (Edge Function qr-login).
export const PUBLIC_URL = String(import.meta.env.VITE_PUBLIC_URL || 'https://kedip-presensi.vercel.app').replace(/\/+$/, '')
export const qrLink = (qrId) => `${PUBLIC_URL}/q#${qrId}`

// Bentuk yang dikenali: '<alamat>/q#<id>', 'KEDIP:<id>', atau '<id>' (18 hex). Hanya mengenali bentuk, bukan bukti identitas.
export function normalizeQr(input) {
  if (typeof input !== 'string') return null
  const v = input.trim().replace(/^(KEDIP:|https?:\/\/[^/#?]+\/q#)/i, '').trim().toLowerCase()
  return /^[0-9a-f]{18}$/.test(v) ? v : null
}
