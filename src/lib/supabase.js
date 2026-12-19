import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = createClient(url, key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'kedip-auth' },
})
export const FUNCTIONS_URL = `${url}/functions/v1`
export const SUPABASE_URL = url

export function publicUrl(path) {
  if (!path) return null
  return supabase.storage.from('kedip-public').getPublicUrl(path).data.publicUrl
}

// Pesan galat ramah pengguna
export function errMsg(e) {
  const m = (e && (e.message || e.error_description || e.msg)) || String(e || '')
  if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) return 'Tidak dapat terhubung ke server. Periksa koneksi internet.'
  if (/Invalid login credentials/i.test(m)) return 'Username/email atau password salah.'
  if (/duplicate key|23505/i.test(m)) {
    if (/nisn/i.test(m)) return 'NISN sudah terdaftar.'
    if (/rfid/i.test(m)) return 'UID RFID sudah dipakai siswa lain.'
    return 'Data sudah ada (duplikat).'
  }
  if (/row-level security|permission denied|42501/i.test(m)) return 'Anda tidak berhak melakukan tindakan ini.'
  return m
}

export async function callFunction(name, body) {
  const { data: { session } } = await supabase.auth.getSession()
  const res = await fetch(`${FUNCTIONS_URL}/${name}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session?.access_token}`, apikey: key },
    body: JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(json.error || `Kesalahan server (${res.status})`)
  return json
}

// Cache URL foto siswa (bucket privat -> signed URL)
const photoCache = new Map()
export async function photoUrl(path) {
  if (!path) return null
  const hit = photoCache.get(path)
  if (hit && hit.exp > Date.now()) return hit.url
  const { data } = await supabase.storage.from('kedip-photos').createSignedUrl(path, 3600)
  if (!data) return null
  photoCache.set(path, { url: data.signedUrl, exp: Date.now() + 3000 * 1000 })
  return data.signedUrl
}

// ---- Foto di Google Drive (lewat Edge Function drive-files; tidak ada tautan publik) ----
// Cache dua lapis: memori (objectURL) + Cache API peramban (persisten antar-kunjungan, hemat egress/Edge Function).
// ID berkas tidak berubah isinya (unggah ulang = ID baru), jadi entri cache aman dipakai tanpa validasi ulang.
// Cache dikosongkan saat keluar (SIGNED_OUT) agar foto tidak tertinggal di perangkat bersama.
const driveCache = new Map() // fileId -> { url }
const driveInflight = new Map()
const PHOTO_CACHE = 'kedip-drive-photos-v1', PHOTO_CACHE_MAX = 400
const cacheKey = (fileId) => `${location.origin}/__kedip_photo/${encodeURIComponent(fileId)}`
const hasCacheApi = () => { try { return typeof caches !== 'undefined' } catch { return false } }
async function photoCacheGet(fileId) {
  if (!hasCacheApi()) return null
  try { const c = await caches.open(PHOTO_CACHE); const r = await c.match(cacheKey(fileId)); return r ? await r.blob() : null } catch { return null }
}
async function photoCachePut(fileId, blob) {
  if (!hasCacheApi()) return
  try {
    const c = await caches.open(PHOTO_CACHE)
    await c.put(cacheKey(fileId), new Response(blob, { headers: { 'Content-Type': blob.type || 'image/jpeg' } }))
    const ks = await c.keys()
    for (const k of ks.slice(0, Math.max(0, ks.length - PHOTO_CACHE_MAX))) await c.delete(k)
  } catch { /* penyimpanan penuh/diblokir: abaikan */ }
}
export async function clearPhotoCache() {
  for (const v of driveCache.values()) { try { URL.revokeObjectURL(v.url) } catch { /* abaikan */ } }
  driveCache.clear()
  if (hasCacheApi()) { try { await caches.delete(PHOTO_CACHE) } catch { /* abaikan */ } }
}
supabase.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_OUT') clearPhotoCache() })
// Isi berkas Drive sebagai Blob (cache persisten dulu, baru Edge Function). Tidak memakai fetch ke blob: URL karena CSP connect-src melarangnya.
export async function driveFileBlob(fileId) {
  if (!fileId) return null
  try {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) return null
    let blob = await photoCacheGet(fileId)
    if (!blob) {
      const res = await fetch(`${FUNCTIONS_URL}/drive-files?file=${encodeURIComponent(fileId)}`, { headers: { Authorization: `Bearer ${session.access_token}`, apikey: key } })
      if (!res.ok) return null
      blob = await res.blob()
      await photoCachePut(fileId, blob)
    }
    return blob
  } catch { return null }
}
export async function driveFileUrl(fileId) {
  if (!fileId) return null
  const hit = driveCache.get(fileId)
  if (hit) return hit.url
  if (driveInflight.has(fileId)) return driveInflight.get(fileId)
  const job = (async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return null
      let blob = await photoCacheGet(fileId)
      if (!blob) {
        const res = await fetch(`${FUNCTIONS_URL}/drive-files?file=${encodeURIComponent(fileId)}`, { headers: { Authorization: `Bearer ${session.access_token}`, apikey: key } })
        if (!res.ok) return null
        blob = await res.blob()
        await photoCachePut(fileId, blob)
      }
      const url = URL.createObjectURL(blob)
      driveCache.set(fileId, { url })
      return url
    } catch { return null } finally { driveInflight.delete(fileId) }
  })()
  driveInflight.set(fileId, job)
  return job
}
// Foto siswa: Drive bila ada photo_file_id; jika tidak, jalur lama (Supabase Storage)
export async function studentPhotoSrc(s) {
  if (!s) return null
  if (s.photo_file_id) return driveFileUrl(s.photo_file_id)
  return photoUrl(s.photo_path)
}
const toB64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.onerror = rej; r.readAsDataURL(blob) })
export async function driveUpload(kind, ownerId, blob) {
  const out = await callFunction('drive-files', { action: 'upload', kind, owner_id: ownerId, data_b64: await toB64(blob) })
  driveCache.delete(out.file?.id)
  return out.file
}
export async function driveDelete(fileId) { return callFunction('drive-files', { action: 'delete', file_id: fileId }) }

// Berkas pasfoto tambahan siswa (foto asli & PNG transparan). Terhubung lewat owner_id = ID siswa; RLS membatasi pembacaan.
export async function studentPhotoExtras(studentId) {
  const { data } = await supabase.from('kedip_files').select('id, kind, created_at').eq('owner_id', studentId).in('kind', ['FOTO_SISWA_ASLI', 'FOTO_SISWA_PNG']).is('deleted_at', null).order('created_at')
  const o = { _at: {} }
  for (const r of data || []) { o[r.kind] = r.id; o._at[r.kind] = r.created_at }
  return o
}
// Ambil isi berkas Drive sebagai File (untuk diolah ulang di perangkat)
export async function driveFileAsFile(fileId, name = 'foto.jpg') {
  const b = await driveFileBlob(fileId)
  if (!b) throw new Error('Foto tersimpan tidak dapat diambil. Periksa koneksi lalu coba lagi.')
  return new File([b], name, { type: b.type || 'image/jpeg' })
}
export async function downloadDriveFile(fileId, filename) {
  const url = await driveFileUrl(fileId)
  if (!url) throw new Error('Berkas tidak dapat diambil')
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove()
}
