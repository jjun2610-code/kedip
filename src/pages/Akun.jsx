import { useState } from 'react'
import { LogOut, KeyRound, MonitorSmartphone } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { PageTitle, Confirm } from '../components/ui'
import PasswordForm from '../components/PasswordForm'

export default function Akun() {
  const { profile, signOut } = useAuth()
  const [all, setAll] = useState(false)
  return (
    <div className="mx-auto max-w-lg">
      <PageTitle title="Akun Saya" />
      <div className="card mb-3"><div className="text-lg font-bold">{profile.full_name}</div><div className="text-sm text-slate-500">@{profile.username} · {profile.role}{profile.nip ? ` · NIP ${profile.nip}` : ''}</div></div>
      <div className="card mb-3"><h2 className="mb-3 flex items-center gap-2 font-bold"><KeyRound size={18} /> Ganti password</h2><PasswordForm username={profile.username} /></div>
      <div className="card grid gap-2"><h2 className="font-bold">Sesi</h2>
        <button className="btn-secondary" onClick={() => signOut(false)}><LogOut size={18} /> Keluar</button>
        <button className="btn-secondary" onClick={() => setAll(true)}><MonitorSmartphone size={18} /> Keluar dari semua perangkat</button></div>
      {all && <Confirm title="Keluar dari semua perangkat" confirmText="Keluar semua" onCancel={() => setAll(false)} onConfirm={() => signOut(true)} message="Akun Anda akan keluar dari seluruh HP, tablet, dan komputer yang sedang masuk." />}
    </div>
  )
}
