import { isNative } from './native'
export const STATUS = {
  HADIR: { label: 'Hadir', short: 'H', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300', bar: '#22c55e' },
  TERLAMBAT: { label: 'Terlambat', short: 'T', cls: 'bg-amber-100 text-amber-800 border-amber-300', bar: '#f59e0b' },
  SAKIT: { label: 'Sakit', short: 'S', cls: 'bg-teal-100 text-teal-800 border-teal-300', bar: '#14b8a6' },
  IZIN: { label: 'Izin', short: 'I', cls: 'bg-violet-100 text-violet-800 border-violet-300', bar: '#8b5cf6' },
  ALFA: { label: 'Alfa', short: 'A', cls: 'bg-red-100 text-red-800 border-red-300', bar: '#ef4444' },
  CABUT: { label: 'Cabut', short: 'C', cls: 'bg-slate-200 text-slate-800 border-slate-400', bar: '#64748b' },
}
export const STATUS_KEYS = Object.keys(STATUS)

export const cx = (...a) => a.filter(Boolean).join(' ')

export function todayStr(tz = 'Asia/Jakarta') {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
}
export function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const DAYS = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu']
export const monthName = (m) => MONTHS[m - 1]
export function fmtDate(s, withDay = true) {
  if (!s) return '-'
  const d = new Date(s.slice(0, 10) + 'T00:00:00Z')
  return `${withDay ? DAYS[d.getUTCDay()] + ', ' : ''}${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`
}
export function fmtTime(iso, tz = 'Asia/Jakarta') {
  if (!iso) return '-'
  return new Intl.DateTimeFormat('id-ID', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)).replace('.', ':')
}
export function fmtDateTime(iso, tz = 'Asia/Jakarta') {
  if (!iso) return '-'
  return new Intl.DateTimeFormat('id-ID', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso))
}
export function fmtBytes(n) {
  if (n == null) return '-'
  if (n < 1024) return `${n} B`
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`
  if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`
  return `${(n / 1073741824).toFixed(2)} GB`
}

// Normalisasi nomor WhatsApp Indonesia -> 62xxxxxxxxxx ; null jika tidak valid
export function normalizeWa(input) {
  if (input == null) return null
  let n = String(input).replace(/[^0-9+]/g, '')
  if (!n) return null
  n = n.replace(/^\+/, '')
  if (n.startsWith('0')) n = '62' + n.slice(1)
  else if (n.startsWith('8')) n = '62' + n
  return /^62[0-9]{8,13}$/.test(n) ? n : null
}

export function chunk(arr, size) {
  const out = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}

// Aplikasi Android (WebView) tidak mengunduh tautan blob dan tidak punya navigator.share.
// Di sana berkas ditulis ke cache aplikasi lalu dibuka lewat lembar "Bagikan" (simpan ke Drive/Berkas, atau buka di aplikasi lain).
function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).split(',')[1] || '')
    r.onerror = () => reject(r.error || new Error('Gagal membaca berkas'))
    r.readAsDataURL(blob)
  })
}

async function saveNative(blob, name) {
  const [{ Filesystem, Directory }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')])
  const res = await Filesystem.writeFile({ path: name, data: await blobToBase64(blob), directory: Directory.Cache, recursive: true })
  try { await Share.share({ title: name, url: res.uri, dialogTitle: 'Simpan atau buka berkas' }) }
  catch (e) { if (!/cancel/i.test(String(e?.message || e))) throw e }
}

export async function downloadBlob(blob, name) {
  if (isNative) {
    try { await saveNative(blob, name) } catch (e) {
      if (/not implemented|unimplemented|not available/i.test(String(e?.message || e))) throw new Error('Unduh berkas butuh aplikasi Android versi terbaru. Perbarui aplikasi di menu Aplikasi HP.')
      throw e
    }
    return
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 4000)
}

// Bandingkan versi semver "1.2.3"
export function cmpVersion(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0)
    if (d) return d > 0 ? 1 : -1
  }
  return 0
}

// Kompres gambar -> Blob (webp/jpeg), sisi terpanjang maks `max` px
export async function compressImage(file, max = 480, quality = 0.8) {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * scale)
  c.height = Math.round(bmp.height * scale)
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height)
  const toBlob = (type) => new Promise((r) => c.toBlob(r, type, quality))
  let blob = await toBlob('image/webp')
  let ext = 'webp'
  if (!blob || blob.type !== 'image/webp') { blob = await toBlob('image/jpeg'); ext = 'jpg' }
  return { blob, ext }
}
