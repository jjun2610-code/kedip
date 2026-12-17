import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { Eye, EyeOff, LogIn, MessageCircle, GraduationCap, UserCog, ShieldCheck } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { supabase, publicUrl, errMsg } from '../lib/supabase'
import { Spinner } from '../components/ui'
import { cx } from '../lib/utils'

// Pilihan jenis akun hanya mengubah label dan petunjuk; autentikasi tetap satu pintu (Supabase Auth).
const KINDS = {
  siswa: { label: 'Siswa', icon: GraduationCap, field: 'NISN', ph: 'Masukkan NISN', mode: 'numeric', hint: 'Login pertama: username dan password adalah NISN. Anda akan diminta membuat password baru.' },
  staf: { label: 'Admin, Guru & TU', icon: UserCog, field: 'Email / Username', ph: 'nama@gmail.com', mode: 'email', hint: 'Masuk dengan email (Gmail) yang didaftarkan Admin sekolah. Akun lama masih bisa memakai username-nya.' },
}

export default function Login() {
  const { session, profile, signIn } = useAuth()
  const [info, setInfo] = useState(null)
  const [kind, setKind] = useState('siswa')
  const [id, setId] = useState('')
  const [pw, setPw] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const K = KINDS[kind]

  useEffect(() => { supabase.rpc('kedip_public_info').then(({ data }) => setInfo(data)).catch(() => {}) }, [])
  if (session && profile) return <Navigate to={profile.must_change_password ? '/ganti-password' : profile.role === 'SISWA' ? '/portal' : '/dashboard'} replace />

  const submit = async (e) => {
    e.preventDefault()
    setErr(''); setBusy(true)
    try { await signIn(id, pw) } catch (x) { setErr(errMsg(x)) } finally { setBusy(false) }
  }
  const logo = publicUrl(info?.logo_path)
  return (
    <div className="flex min-h-full items-center justify-center bg-gradient-to-b from-brand-300 via-brand-100 to-surface p-4">
      <div className="w-full max-w-md">
        <div className="mb-5 text-center">
          <img src={logo || '/icon.svg'} alt="Logo SDN Tanjung Baru" className="mx-auto mb-3 h-20 w-20 rounded-3xl bg-white object-contain p-1 shadow-soft" />
          <h1 className="text-4xl font-extrabold tracking-tight text-brand-900">KEDIP</h1>
          <p className="text-sm text-brand-800">Kehadiran Digital dan Informasi Presensi</p>
          <p className="mt-1 text-base font-bold text-brand-900">{info?.school_name || 'SDN Tanjung Baru'}</p>
        </div>
        <form onSubmit={submit} className="rounded-3xl border border-brand-100 bg-white p-5 shadow-soft sm:p-6">
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-2xl bg-brand-50 p-1" role="tablist" aria-label="Jenis akun">
            {Object.entries(KINDS).map(([k, v]) => (
              <button key={k} type="button" role="tab" aria-selected={kind === k} onClick={() => { setKind(k); setErr('') }}
                className={cx('flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl px-2 text-sm font-semibold transition', kind === k ? 'bg-brand-700 text-white shadow' : 'text-brand-800 hover:bg-brand-100')}>
                <v.icon size={18} /> {v.label}
              </button>
            ))}
          </div>
          <label className="label" htmlFor="id">{K.field}</label>
          <input id="id" className="input mb-3" inputMode={K.mode} placeholder={K.ph} autoComplete="username" autoCapitalize="none" value={id} onChange={(e) => setId(e.target.value)} required />
          <label className="label" htmlFor="pw">Password</label>
          <div className="relative mb-3">
            <input id="pw" className="input pr-12" type={show ? 'text' : 'password'} autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} required />
            <button type="button" className="absolute right-1 top-1 flex h-10 w-10 items-center justify-center text-slate-500" onClick={() => setShow(!show)} aria-label="Tampilkan password">{show ? <EyeOff size={20} /> : <Eye size={20} />}</button>
          </div>
          <p className="mb-3 flex items-start gap-2 rounded-xl bg-brand-50 p-2.5 text-xs text-brand-800"><ShieldCheck size={16} className="mt-0.5 shrink-0" />{K.hint}</p>
          {err && <div role="alert" className="mb-3 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{err}</div>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? <Spinner /> : <LogIn size={18} />} Masuk</button>
          {info?.wa_help && (
            <a className="mt-4 flex items-center justify-center gap-2 text-sm font-medium text-brand-700" href={`https://wa.me/${info.wa_help.replace(/\D/g, '')}`} target="_blank" rel="noreferrer"><MessageCircle size={16} /> Lupa password? Hubungi bantuan</a>
          )}
        </form>
      </div>
    </div>
  )
}
