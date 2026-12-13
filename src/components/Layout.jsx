import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { useEffect, useState } from 'react'
import { LayoutDashboard, ScanLine, ClipboardCheck, Menu, WifiOff, RefreshCw } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { MENU, MOBILE_MAIN } from '../lib/menu'
import { cx } from '../lib/utils'
import { publicUrl } from '../lib/supabase'
import { useUpdate } from '../lib/useUpdate'

const MOBILE_ICONS = { '/dashboard': LayoutDashboard, '/scan': ScanLine, '/presensi': ClipboardCheck }

function useOnline() {
  const [on, setOn] = useState(navigator.onLine)
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false)
    window.addEventListener('online', a); window.addEventListener('offline', b)
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b) }
  }, [])
  return on
}

export default function Layout() {
  const { profile, settings, role, can } = useAuth()
  const online = useOnline()
  const upd = useUpdate()
  const loc = useLocation()
  const items = MENU.filter((m) => m.roles.includes(role) && (!m.perm || role === 'ADMIN' || can(m.perm)))
  const hasUpdate = (role !== 'SISWA' && upd.apkUpdate) || upd.webStale
  const isStaff = role !== 'SISWA'
  const mobileMain = isStaff ? items.filter((m) => MOBILE_MAIN.includes(m.to)) : items.filter((m) => ['/portal', '/kartu-saya', '/kalender'].includes(m.to))
  const logo = publicUrl(settings?.logo_path)
  const fullBleed = loc.pathname === '/scan'

  return (
    <div className="flex min-h-full">
      <aside className="no-print hidden w-64 shrink-0 flex-col border-r border-brand-100 bg-white md:flex">
        <div className="flex items-center gap-3 bg-gradient-to-br from-brand-700 to-brand-500 p-4">
          <img src={logo || '/icon.svg'} alt="" className="h-10 w-10 rounded-xl bg-white object-contain p-0.5" />
          <div className="min-w-0"><div className="text-lg font-extrabold leading-tight text-white">KEDIP</div><div className="truncate text-xs text-brand-100">{settings?.school_name}</div></div>
        </div>
        <nav className="flex-1 overflow-y-auto p-3" aria-label="Menu utama">
          {items.map((m) => (
            <NavLink key={m.to} to={m.to} className={({ isActive }) => cx('mb-1 flex min-h-[44px] items-center gap-3 rounded-xl px-3 text-sm font-medium', isActive ? 'bg-brand-100 font-bold text-brand-800 shadow-[inset_3px_0_0_0_#1565b8]' : 'text-slate-600 hover:bg-brand-50')}>
              <m.icon size={20} /> {m.label}
              {m.to === '/aplikasi' && hasUpdate && <span className="ml-auto h-2.5 w-2.5 rounded-full bg-red-500" title="Pembaruan tersedia" />}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-brand-100 p-3 text-xs text-slate-500"><div className="font-semibold text-brand-900">{profile?.full_name}</div>{role} · v{__APP_VERSION__}</div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {!online && <div className="no-print flex items-center justify-center gap-2 bg-red-600 px-3 py-2 text-sm font-semibold text-white"><WifiOff size={16} /> Tidak ada koneksi internet. Data tidak dapat disimpan.</div>}
        {upd.webStale && <div className="no-print flex flex-wrap items-center justify-center gap-2 bg-brand-700 px-3 py-2 text-sm text-white"><RefreshCw size={16} /> Versi baru KEDIP tersedia. <button className="rounded-lg bg-white/20 px-3 py-1 font-semibold" onClick={() => location.reload()}>Muat ulang</button></div>}
        {upd.forced && role !== 'SISWA' && <div className="no-print bg-red-700 px-3 py-2 text-center text-sm font-semibold text-white">Versi aplikasi terlalu lama. Buka menu Aplikasi HP lalu perbarui aplikasi.</div>}
        <header className="no-print flex items-center gap-2 bg-gradient-to-r from-brand-700 to-brand-500 px-4 py-2 md:hidden" style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}>
          <img src={logo || '/icon.svg'} alt="" className="h-8 w-8 rounded-lg bg-white object-contain p-0.5" />
          <div className="text-base font-extrabold text-white">KEDIP</div>
          <div className="ml-auto truncate text-xs text-brand-50">{profile?.full_name}</div>
        </header>
        <main className={cx('flex-1 pb-24 md:pb-8', fullBleed ? 'p-2 md:p-6' : 'p-4 md:p-6')}>
          <div className="mx-auto w-full max-w-6xl"><Outlet /></div>
        </main>
        <nav className="no-print fixed inset-x-0 bottom-0 z-40 grid border-t border-brand-100 bg-white md:hidden" style={{ gridTemplateColumns: `repeat(${mobileMain.length + 1}, minmax(0, 1fr))`, paddingBottom: 'env(safe-area-inset-bottom)' }} aria-label="Navigasi bawah">
          {mobileMain.map((m) => {
            const Icon = MOBILE_ICONS[m.to] || m.icon
            return (
              <NavLink key={m.to} to={m.to} className={({ isActive }) => cx('flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold', isActive ? 'text-brand-700' : 'text-slate-500')}>
                <span className={cx("flex h-7 w-12 items-center justify-center rounded-full", location.pathname === m.to && "bg-brand-100")}><Icon size={22} /></span>{m.label}
              </NavLink>
            )
          })}
          <NavLink to="/lainnya" className={({ isActive }) => cx('relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] font-semibold', isActive ? 'text-brand-700' : 'text-slate-500')}>
            <Menu size={22} />Lainnya{hasUpdate && <span className="absolute right-[30%] top-2 h-2.5 w-2.5 rounded-full bg-red-500" />}
          </NavLink>
        </nav>
      </div>
    </div>
  )
}
