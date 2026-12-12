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
