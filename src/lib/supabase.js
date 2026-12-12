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
const driveCache = new Map() // fileId -> { url, etag }
const driveInflight = new Map()
export async function driveFileUrl(fileId) {
  if (!fileId) return null
  if (driveInflight.has(fileId)) return driveInflight.get(fileId)
  const job = (async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return null
      const hit = driveCache.get(fileId)
      const headers = { Authorization: `Bearer ${session.access_token}`, apikey: key }
      if (hit) headers['If-None-Match'] = hit.etag
      const res = await fetch(`${FUNCTIONS_URL}/drive-files?file=${encodeURIComponent(fileId)}`, { headers })
      if (res.status === 304 && hit) return hit.url
      if (!res.ok) return null
      const url = URL.createObjectURL(await res.blob())
      if (hit) URL.revokeObjectURL(hit.url)
      driveCache.set(fileId, { url, etag: res.headers.get('ETag') || '' })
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
