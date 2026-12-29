import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AuthProvider, useAuth } from './lib/auth'
import { ToastProvider, Loading } from './components/ui'
import Layout from './components/Layout'
import Login from './pages/Login'
import Dashboard from './pages/Dashboard'
import Scan from './pages/Scan'
import Presensi from './pages/Presensi'
import Siswa from './pages/Siswa'
import Guru from './pages/Guru'
import Kelas from './pages/Kelas'
import Rekap from './pages/Rekap'
import WhatsApp from './pages/WhatsApp'
import Pengaturan from './pages/Pengaturan'
import AplikasiHP from './pages/AplikasiHP'
import Akun from './pages/Akun'
import Portal from './pages/Portal'
import Kartu from './pages/Kartu'
import Lainnya from './pages/Lainnya'
import GantiPassword from './pages/GantiPassword'
import KartuSaya from './pages/KartuSaya'
import Kalender from './pages/Kalender'
import FotoCepat from './pages/FotoCepat'
import DaftarKartu from './pages/DaftarKartu'
import QrLogin from './pages/QrLogin'
import BackHandler from './components/BackHandler'

function Guard({ roles, perm, children }) {
  const { profile, role, can, loading } = useAuth()
  if (loading) return <div className="p-10"><Loading /></div>
  if (!profile) return <Navigate to="/login" replace />
  if (profile.must_change_password) return <Navigate to="/ganti-password" replace />
  if (roles && !roles.includes(role)) return <Navigate to={role === 'SISWA' ? '/portal' : '/dashboard'} replace />
  if (perm && role !== 'ADMIN' && !can(perm)) return <Navigate to="/dashboard" replace />
  return children
}

function Home() {
  const { profile, loading } = useAuth()
  if (loading) return <div className="p-10"><Loading /></div>
  if (!profile) return <Navigate to="/login" replace />
  if (profile.must_change_password) return <Navigate to="/ganti-password" replace />
  return <Navigate to={profile.role === 'SISWA' ? '/portal' : '/dashboard'} replace />
}

const STAFF = ['ADMIN', 'TU', 'GURU']

export default function App() {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <BackHandler />
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/q" element={<QrLogin />} />
            <Route path="/" element={<Home />} />
            <Route path="/ganti-password" element={<GantiPassword />} />
            <Route element={<Guard><Layout /></Guard>}>
              <Route path="/dashboard" element={<Guard roles={STAFF}><Dashboard /></Guard>} />
              <Route path="/scan" element={<Guard roles={STAFF}><Scan /></Guard>} />
              <Route path="/presensi" element={<Guard roles={STAFF}><Presensi /></Guard>} />
              <Route path="/siswa" element={<Guard roles={STAFF}><Siswa /></Guard>} />
              <Route path="/foto-cepat" element={<Guard roles={['ADMIN', 'GURU']}><FotoCepat /></Guard>} />
              <Route path="/kartu" element={<Guard roles={STAFF}><Kartu /></Guard>} />
              <Route path="/guru" element={<Guard roles={['ADMIN']}><Guru /></Guard>} />
              <Route path="/daftar-kartu" element={<Guard roles={['ADMIN', 'TU']} perm="siswa"><DaftarKartu /></Guard>} />
              <Route path="/kelas" element={<Guard roles={['ADMIN', 'TU']} perm="kelas"><Kelas /></Guard>} />
              <Route path="/rekap" element={<Guard roles={STAFF}><Rekap /></Guard>} />
              <Route path="/whatsapp" element={<Guard roles={STAFF}><WhatsApp /></Guard>} />
              <Route path="/pengaturan" element={<Guard roles={['ADMIN']}><Pengaturan /></Guard>} />
              <Route path="/portal" element={<Guard roles={['SISWA']}><Portal /></Guard>} />
              <Route path="/kartu-saya" element={<Guard roles={['SISWA']}><KartuSaya /></Guard>} />
              <Route path="/kalender" element={<Kalender />} />
              <Route path="/aplikasi" element={<Guard roles={STAFF}><AplikasiHP /></Guard>} />
              <Route path="/akun" element={<Akun />} />
              <Route path="/lainnya" element={<Lainnya />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  )
}
