import { Navigate } from 'react-router-dom'
import { ShieldAlert, LogOut } from 'lucide-react'
import { useAuth } from '../lib/auth'
import PasswordForm from '../components/PasswordForm'

export default function GantiPassword() {
  const { profile, loading, refreshProfile, signOut } = useAuth()
  if (loading) return null
  if (!profile) return <Navigate to="/login" replace />
  if (!profile.must_change_password) return <Navigate to="/" replace />
  return (
    <div className="flex min-h-full items-center justify-center bg-gradient-to-b from-brand-100 to-brand-50 p-4">
      <div className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-start gap-3 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900"><ShieldAlert className="mt-0.5 shrink-0" size={20} /><div><b>Ganti password awal dulu.</b><br />Password awal (NISN) bukan rahasia. Buat password baru sebelum memakai KEDIP.</div></div>
        <h1 className="mb-3 text-lg font-extrabold text-brand-900">Halo, {profile.full_name}</h1>
        <PasswordForm username={profile.username} onDone={refreshProfile} submitText="Simpan dan lanjutkan" />
        <button className="btn-ghost mt-3 w-full" onClick={() => signOut(false)}><LogOut size={16} /> Keluar</button>
      </div>
    </div>
  )
}
