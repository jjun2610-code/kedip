import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { supabase, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { todayStr, monthName, cx, STATUS, fmtDate } from '../lib/utils'
import { PageTitle, ErrorBox, Loading } from '../components/ui'

const HEAD = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']

export default function Kalender() {
  const { tz, settings, role } = useAuth()
  const [ym, setYm] = useState(() => { const t = todayStr(tz); return { y: +t.slice(0, 4), m: +t.slice(5, 7) } })
  const [hol, setHol] = useState({})
  const [att, setAtt] = useState({})
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const first = `${ym.y}-${String(ym.m).padStart(2, '0')}-01`
  const days = new Date(Date.UTC(ym.y, ym.m, 0)).getUTCDate()
  const last = `${ym.y}-${String(ym.m).padStart(2, '0')}-${String(days).padStart(2, '0')}`
  useEffect(() => {
    setLoading(true)
    const q = [supabase.from('kedip_holidays').select('att_date, name').gte('att_date', first).lte('att_date', last)]
    if (role === 'SISWA') q.push(supabase.from('kedip_attendance').select('att_date, status').gte('att_date', first).lte('att_date', last))
    Promise.all(q).then(([h, a]) => {
      if (h.error || a?.error) setError(errMsg(h.error || a.error)); else setError(null)
      setHol(Object.fromEntries((h.data || []).map((x) => [x.att_date, x.name])))
      setAtt(Object.fromEntries((a?.data || []).map((x) => [x.att_date, x.status])))
      setLoading(false)
    })
  }, [first, last, role])
  const schoolDays = settings?.school_days || [1, 2, 3, 4, 5]
  const cells = useMemo(() => {
    const lead = (new Date(Date.UTC(ym.y, ym.m - 1, 1)).getUTCDay() + 6) % 7
    return [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)]
  }, [ym, days])
  const go = (d) => setYm(({ y, m }) => { const n = m + d; return n < 1 ? { y: y - 1, m: 12 } : n > 12 ? { y: y + 1, m: 1 } : { y, m: n } })
  const today = todayStr(tz)
  const holList = Object.entries(hol).sort()
  return (
    <div>
      <PageTitle title="Kalender Akademik" subtitle={`Tahun ajaran ${settings?.academic_year || '-'} · Semester ${settings?.semester || '-'}`} />
      <ErrorBox error={error} />
      <div className="card">
        <div className="mb-3 flex items-center justify-between">
          <button className="btn-ghost !px-2" onClick={() => go(-1)} aria-label="Bulan sebelumnya"><ChevronLeft /></button>
          <h2 className="text-lg font-bold text-brand-900">{monthName(ym.m)} {ym.y}</h2>
          <button className="btn-ghost !px-2" onClick={() => go(1)} aria-label="Bulan berikutnya"><ChevronRight /></button>
        </div>
        {loading ? <Loading /> : (
          <div className="grid grid-cols-7 gap-1 text-center text-sm">
            {HEAD.map((h) => <div key={h} className="py-1 text-xs font-semibold text-slate-500">{h}</div>)}
            {cells.map((d, i) => {
              if (!d) return <div key={`e${i}`} />
              const ds = `${ym.y}-${String(ym.m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
              const iso = ((i % 7) + 1)
              const isHol = !!hol[ds]; const off = !schoolDays.includes(iso)
              const st = att[ds]
              return (
                <div key={ds} title={hol[ds] || (off ? 'Bukan hari sekolah' : '')} className={cx('flex aspect-square flex-col items-center justify-center rounded-xl border text-sm font-semibold',
                  isHol ? 'border-red-200 bg-red-50 text-red-700' : off ? 'border-transparent bg-slate-100 text-slate-400' : 'border-brand-100 bg-white text-brand-900', ds === today && 'ring-2 ring-brand-600')}>
                  {d}
                  {st && <span className={cx('mt-0.5 h-1.5 w-5 rounded-full')} style={{ background: STATUS[st].bar }} title={STATUS[st].label} />}
                </div>
              )
            })}
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-2 text-xs text-slate-600">
          <span className="rounded-full bg-red-50 px-2 py-0.5 text-red-700">Libur</span><span className="rounded-full bg-slate-100 px-2 py-0.5">Bukan hari sekolah</span>
          {role === 'SISWA' && Object.keys(STATUS).map((k) => <span key={k} className="flex items-center gap-1"><i className="h-2 w-4 rounded-full" style={{ background: STATUS[k].bar }} />{STATUS[k].label}</span>)}
        </div>
      </div>
      <div className="card mt-3"><h3 className="mb-2 font-bold">Hari libur bulan ini</h3>
        {holList.length === 0 ? <p className="text-sm text-slate-500">Tidak ada hari libur terdaftar.</p> : <ul className="grid gap-1 text-sm">{holList.map(([d, n]) => <li key={d}><b className="text-red-700">{fmtDate(d)}</b> · {n}</li>)}</ul>}
      </div>
    </div>
  )
}
