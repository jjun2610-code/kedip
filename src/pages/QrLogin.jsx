import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { QrCode } from 'lucide-react'
import { supabase, errMsg, FUNCTIONS_URL } from '../lib/supabase'
import { Spinner } from '../components/ui'
import { normalizeQr } from '../lib/qr'

const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY

// Kode diambil dari bagian # tautan, lalu langsung dihapus dari bilah alamat/riwayat. Ditukar dengan sesi oleh backend.
export default function QrLogin() {
  const nav = useNavigate()
  const [err, setErr] = useState('')
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    const code = normalizeQr(window.location.hash.slice(1))
    window.history.replaceState(null, '', '/q')
    if (!code) { setErr('QR tidak dikenali. Silakan login dengan NISN dan password.'); return }
    ;(async () => {
      try {
        const res = await fetch(`${FUNCTIONS_URL}/qr-login`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: ANON }, body: JSON.stringify({ code }) })
        const j = await res.json().catch(() => ({}))
        if (!res.ok || !j.session) throw new Error(j.error || `Login QR gagal (${res.status})`)
        const { error } = await supabase.auth.setSession(j.session)
        if (error) throw error
        nav('/', { replace: true })
      } catch (e) { setErr(errMsg(e)) }
    })()
  }, [nav])
  return (
    <div className="flex min-h-full items-center justify-center bg-gradient-to-b from-brand-300 via-brand-100 to-surface p-4">
      <div className="w-full max-w-sm rounded-3xl border border-brand-100 bg-white p-6 text-center shadow-soft">
        <QrCode className="mx-auto mb-3 text-brand-700" size={40} />
        <h1 className="text-xl font-extrabold text-brand-900">Masuk dengan QR</h1>
        {err ? (
          <>
            <p className="mt-3 text-sm text-red-700" role="alert">{err}</p>
            <Link to="/login" className="btn-primary mt-4 w-full">Login NISN dan password</Link>
          </>
        ) : <div className="mt-4 flex items-center justify-center gap-2 text-sm text-slate-600"><Spinner /> Memeriksa QR...</div>}
      </div>
    </div>
  )
}
