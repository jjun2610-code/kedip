import { useEffect, useState } from 'react'
import { publicUrl, driveFileUrl } from './supabase'

// Logo diambil lewat fetch (CORS) agar canvas tidak "tainted"; tanda tangan & stempel dari Drive privat (blob lokal)
async function logoBlobUrl(path) {
  try {
    const u = publicUrl(path); if (!u) throw new Error('none')
    const r = await fetch(u); if (!r.ok) throw new Error('x')
    return URL.createObjectURL(await r.blob())
  } catch { return '/icon-512.png' }
}
export function useCardAssets(settings) {
  const [urls, setUrls] = useState(null)
  const lp = settings?.logo_path, sg = settings?.signature_file_id, st = settings?.stamp_file_id
  useEffect(() => {
    let alive = true, made = null
    setUrls(null)
    Promise.all([logoBlobUrl(lp), sg ? driveFileUrl(sg).catch(() => null) : null, st ? driveFileUrl(st).catch(() => null) : null])
      .then(([logo, signature, stamp]) => { made = logo; if (alive) setUrls({ logo, signature, stamp }) })
    return () => { alive = false; if (made && made.startsWith('blob:')) URL.revokeObjectURL(made) }
  }, [lp, sg, st])
  return urls
}
