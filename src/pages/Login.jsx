import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Eye, EyeOff, LogIn, MessageCircle } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { supabase, publicUrl, errMsg } from '../lib/supabase'
import { Spinner } from '../components/ui'

export default function Login() {
  const { session, profile, signIn } = useAuth()
  const [info, setInfo] = useState(null)
  const [id, setId] = useState('')
  const [pw, setPw] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => { supabase.rpc('kedip_public_info').then(({ data }) => setInfo(data)).catch(() => {}) }, [])
  if (session && profile) return <Navigate to={profile.role === 'SISWA' ? '/portal' : '/dashboard'} replace />

  const submit = async (e) => {
    e.preventDefault()
    setErr(''); setBusy(true)
    try { await signIn(id, pw) } catch (x) { setErr(errMsg(x)) } finally { setBusy(false) }
  }
  const logo = publicUrl(info?.logo_path)
  return (
    <div className="flex min-h-full items-center justify-center bg-gradient-to-b from-brand-700 to-brand-900 p-4">
      <form onSubmit={submit} className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl">
        <div className="mb-5 text-center">
          <img src={logo || '/icon.svg'} alt="Logo" className="mx-auto mb-3 h-20 w-20 rounded-2xl object-contain" />
          <h1 className="text-3xl font-extrabold tracking-tight text-brand-800">KEDIP</h1>
          <p className="text-xs text-slate-500">Kehadiran Digital dan Informasi Presensi</p>
          <p className="mt-1 text-sm font-semibold text-slate-700">{info?.school_name || 'SDN Tanjung Baru'}</p>
        </div>
        <label className="label" htmlFor="id">Username atau email</label>
        <input id="id" className="input mb-3" autoComplete="username" autoCapitalize="none" value={id} onChange={(e) => setId(e.target.value)} required />
        <label className="label" htmlFor="pw">Password</label>
        <div className="relative mb-3">
          <input id="pw" className="input pr-12" type={show ? 'text' : 'password'} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
          <button type="button" className="absolute right-1 top-1 flex h-10 w-10 items-center justify-center text-slate-500" onClick={() => setShow(!show)} aria-label="Tampilkan password">{show ? <EyeOff size={20} /> : <Eye size={20} />}</button>
        </div>
        {err && <div role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{err}</div>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner /> : <LogIn size={18} />} Masuk</button>
        {info?.wa_help && (
          <a className="mt-4 flex items-center justify-center gap-2 text-sm font-medium text-brand-700" href={`https://wa.me/${info.wa_help.replace(/\D/g, '')}`} target="_blank" rel="noreferrer"><MessageCircle size={16} /> Lupa password? Hubungi bantuan</a>
        )}
      </form>
    </div>
  )
}
