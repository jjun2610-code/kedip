import { Link } from 'react-router-dom'
import { ChevronRight } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { MENU, MOBILE_MAIN } from '../lib/menu'
import { PageTitle } from '../components/ui'

export default function Lainnya() {
  const { role, can } = useAuth()
  const items = MENU.filter((m) => m.roles.includes(role) && (!m.perm || role === 'ADMIN' || can(m.perm)) && (role === 'SISWA' || !MOBILE_MAIN.includes(m.to)))
  return (
    <div>
      <PageTitle title="Menu Lainnya" />
      <div className="max-h-[calc(100vh-14rem)] overflow-y-auto rounded-2xl border border-slate-200 bg-white">
        {items.map((m) => (
          <Link key={m.to} to={m.to} className="flex min-h-[56px] items-center gap-3 border-b border-slate-100 px-4 text-base font-medium text-slate-800 last:border-0 active:bg-slate-100">
            <m.icon size={22} className="text-brand-700" /> {m.label} <ChevronRight size={18} className="ml-auto text-slate-400" />
          </Link>
        ))}
      </div>
    </div>
  )
}
