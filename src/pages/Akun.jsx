import { useState } from 'react'
import { LogOut, KeyRound, MonitorSmartphone } from 'lucide-react'
import { useAuth, usernameToEmail } from '../lib/auth'
import { supabase, errMsg } from '../lib/supabase'
import { PageTitle, Field, useToast, Spinner, Confirm } from '../components/ui'

export default function Akun() {
  const { profile, signOut } = useAuth()
  const toast = useToast()
  const [cur, setCur] = useState(''); const [n1, setN1] = useState(''); const [n2, setN2] = useState('')
  const [busy, setBusy] = useState(false); const [all, setAll] = useState(false)
  const change = async (e) => {
    e.preventDefault()
    if (n1.length < 8) return toast.error('Password baru minimal 8 karakter')
    if (n1 !== n2) return toast.error('Konfirmasi password tidak sama')
    setBusy(true)
    const { error: ve } = await supabase.auth.signInWithPassword({ email: usernameToEmail(profile.username), password: cur })
    if (ve) { setBusy(false); return toast.error('Password saat ini salah') }
    const { error } = await supabase.auth.updateUser({ password: n1 })
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    toast.ok('Password diubah'); setCur(''); setN1(''); setN2('')
  }
  return (
    <div className="mx-auto max-w-lg">
      <PageTitle title="Akun Saya" />
      <div className="card mb-3"><div className="text-lg font-bold">{profile.full_name}</div><div className="text-sm text-slate-500">@{profile.username} · {profile.role}{profile.nip ? ` · NIP ${profile.nip}` : ''}</div></div>
      <form onSubmit={change} className="card mb-3 grid gap-3"><h2 className="flex items-center gap-2 font-bold"><KeyRound size={18} /> Ganti password</h2>
        <Field label="Password saat ini"><input type="password" className="input" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" required /></Field>
        <Field label="Password baru"><input type="password" className="input" value={n1} onChange={(e) => setN1(e.target.value)} autoComplete="new-password" required /></Field>
        <Field label="Ulangi password baru"><input type="password" className="input" value={n2} onChange={(e) => setN2(e.target.value)} autoComplete="new-password" required /></Field>
        <button className="btn-primary" disabled={busy}>{busy && <Spinner />} Simpan password</button></form>
      <div className="card grid gap-2"><h2 className="font-bold">Sesi</h2>
        <button className="btn-secondary" onClick={() => signOut(false)}><LogOut size={18} /> Keluar</button>
        <button className="btn-secondary" onClick={() => setAll(true)}><MonitorSmartphone size={18} /> Keluar dari semua perangkat</button></div>
      {all && <Confirm title="Keluar dari semua perangkat" confirmText="Keluar semua" onCancel={() => setAll(false)} onConfirm={() => signOut(true)} message="Akun Anda akan keluar dari seluruh HP, tablet, dan komputer yang sedang masuk." />}
    </div>
  )
}
