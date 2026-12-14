import { LayoutDashboard, ScanLine, ClipboardCheck, Users, UserCog, School, BarChart3, MessageCircle, Settings, Smartphone, UserCircle, Home, CreditCard, CalendarDays, Camera, Nfc } from 'lucide-react'

// roles: peran yang boleh; perm: untuk TU butuh izin tertentu
export const MENU = [
  { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, roles: ['ADMIN', 'TU', 'GURU'] },
  { to: '/scan', label: 'Scan', icon: ScanLine, roles: ['ADMIN', 'TU', 'GURU'] },
  { to: '/presensi', label: 'Presensi', icon: ClipboardCheck, roles: ['ADMIN', 'TU', 'GURU'] },
  { to: '/siswa', label: 'Data Siswa', icon: Users, roles: ['ADMIN', 'TU', 'GURU'] },
  { to: '/foto-cepat', label: 'Foto Cepat', icon: Camera, roles: ['ADMIN', 'GURU'] },
  { to: '/daftar-kartu', label: 'Daftar Kartu RFID', icon: Nfc, roles: ['ADMIN', 'TU'], perm: 'siswa' },
  { to: '/guru', label: 'Data Guru & Akun', icon: UserCog, roles: ['ADMIN'] },
  { to: '/kelas', label: 'Kelas', icon: School, roles: ['ADMIN', 'TU'], perm: 'kelas' },
  { to: '/rekap', label: 'Rekap', icon: BarChart3, roles: ['ADMIN', 'TU', 'GURU'] },
  { to: '/whatsapp', label: 'WhatsApp', icon: MessageCircle, roles: ['ADMIN', 'TU', 'GURU'] },
  { to: '/pengaturan', label: 'Pengaturan', icon: Settings, roles: ['ADMIN'] },
  { to: '/portal', label: 'Presensi Saya', icon: Home, roles: ['SISWA'] },
  { to: '/kartu-saya', label: 'Kartu Saya', icon: CreditCard, roles: ['SISWA'] },
  { to: '/kalender', label: 'Kalender', icon: CalendarDays, roles: ['ADMIN', 'TU', 'GURU', 'SISWA'] },
  { to: '/aplikasi', label: 'Aplikasi HP', icon: Smartphone, roles: ['ADMIN', 'TU', 'GURU'] },
  { to: '/akun', label: 'Akun Saya', icon: UserCircle, roles: ['ADMIN', 'TU', 'GURU', 'SISWA'] },
]

export const MOBILE_MAIN = ['/dashboard', '/scan', '/presensi']
