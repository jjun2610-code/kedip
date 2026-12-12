import { useEffect, useState, useCallback } from 'react'
import { Users, UserCheck, Clock, HeartPulse, FileText, HelpCircle, GraduationCap, RefreshCw } from 'lucide-react'
import { supabase, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { todayStr, fmtDate, STATUS } from '../lib/utils'
import { PageTitle, Stat, Loading, ErrorBox, Empty } from '../components/ui'

function TrendChart({ data }) {
  if (!data.length) return <Empty>Belum ada data presensi pada 30 hari terakhir.</Empty>
  const W = 640, H = 180, pad = 28
  const pts = data.map((d, i) => ({ x: pad + (data.length === 1 ? (W - 2 * pad) / 2 : (i * (W - 2 * pad)) / (data.length - 1)), pct: d.total ? Math.round((d.present / d.total) * 100) : 0, d }))
  const y = (p) => H - pad - (p / 100) * (H - 2 * pad)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Grafik tren kehadiran 30 hari terakhir">
      {[0, 50, 100].map((g) => (
        <g key={g}><line x1={pad} x2={W - pad} y1={y(g)} y2={y(g)} stroke="#e2e8f0" /><text x={4} y={y(g) + 4} fontSize="10" fill="#64748b">{g}%</text></g>
      ))}
      <polyline fill="none" stroke="#059669" strokeWidth="2.5" points={pts.map((p) => `${p.x},${y(p.pct)}`).join(' ')} />
      {pts.map((p) => <circle key={p.d.att_date} cx={p.x} cy={y(p.pct)} r="3.5" fill="#059669"><title>{`${p.d.att_date}: ${p.pct}% hadir (${p.d.present}/${p.d.total})`}</title></circle>)}
      <text x={pad} y={H - 6} fontSize="10" fill="#64748b">{data[0].att_date.slice(5)}</text>
      <text x={W - pad} y={H - 6} fontSize="10" fill="#64748b" textAnchor="end">{data[data.length - 1].att_date.slice(5)}</text>
    </svg>
  )
}

export default function Dashboard() {
  const { tz, role, profile } = useAuth()
  const [date, setDate] = useState(todayStr(tz))
  const [d, setD] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase.rpc('kedip_dashboard', { p_date: date })
    if (error) setError(errMsg(error)); else { setD(data); setError(null) }
    setLoading(false)
  }, [date])
  useEffect(() => { load() }, [load])

  const c = d?.counts || {}
  const unrecorded = d ? Math.max(0, d.students - d.recorded) : null
  return (
    <div>
      <PageTitle title="Dashboard" subtitle={`${fmtDate(date)} · ${role === 'GURU' ? 'Kelas Anda' : 'Seluruh sekolah'}`}
        actions={<>
          <input type="date" className="input !w-auto" value={date} max={todayStr(tz)} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Tanggal" />
          <button className="btn-secondary" onClick={load}><RefreshCw size={16} /> Muat ulang</button>
        </>} />
      <ErrorBox error={error} onRetry={load} />
      {loading && !d ? <Loading /> : d && (
        <>
          {d.holiday && <div className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Hari libur: {d.holiday}</div>}
          {!d.is_school_day && !d.holiday && <div className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">Tanggal ini bukan hari sekolah.</div>}
          {role === 'GURU' && d.students === 0 && <div className="mb-3 rounded-xl bg-sky-50 p-3 text-sm text-sky-800">Anda belum ditetapkan sebagai wali kelas. Hubungi Admin.</div>}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Jumlah siswa" value={d.students} icon={Users} />
            {d.teachers != null ? <Stat label="Jumlah guru" value={d.teachers} icon={GraduationCap} /> : <Stat label="Sudah tercatat" value={d.recorded} icon={FileText} />}
            <Stat label="Hadir" value={c.HADIR || 0} tone="green" icon={UserCheck} />
            <Stat label="Terlambat" value={c.TERLAMBAT || 0} tone="amber" icon={Clock} />
            <Stat label="Sakit" value={c.SAKIT || 0} tone="sky" icon={HeartPulse} />
            <Stat label="Izin" value={c.IZIN || 0} tone="violet" icon={FileText} />
            <Stat label="Alfa / Cabut" value={`${c.ALFA || 0} / ${c.CABUT || 0}`} tone="red" />
            <Stat label="Belum tercatat" value={unrecorded} tone={unrecorded ? 'red' : 'slate'} icon={HelpCircle} />
          </div>
          <div className="card mt-4"><h2 className="mb-2 font-bold">Tren kehadiran (30 hari)</h2><TrendChart data={d.trend} /></div>
          <div className="card mt-4 !p-0">
            <h2 className="p-4 pb-2 font-bold">Rekap per kelas</h2>
            {d.by_class.length === 0 ? <Empty>Belum ada kelas.</Empty> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px]">
                  <thead><tr><th className="th">Kelas</th><th className="th">Siswa</th>{['HADIR', 'TERLAMBAT', 'SAKIT', 'IZIN', 'ALFA', 'CABUT'].map((k) => <th key={k} className="th">{STATUS[k].short}</th>)}<th className="th">Kehadiran</th></tr></thead>
                  <tbody>
                    {d.by_class.map((r) => {
                      const pct = r.total ? Math.round(((r.hadir + r.terlambat) / r.total) * 100) : 0
                      return (
                        <tr key={r.id} className="border-t border-slate-100">
                          <td className="td font-semibold">{r.name}</td><td className="td">{r.total}</td>
                          <td className="td">{r.hadir}</td><td className="td">{r.terlambat}</td><td className="td">{r.sakit}</td><td className="td">{r.izin}</td><td className="td">{r.alfa}</td><td className="td">{r.cabut}</td>
                          <td className="td w-32"><div className="h-2 rounded-full bg-slate-200"><div className="h-2 rounded-full bg-brand-600" style={{ width: `${pct}%` }} /></div><span className="text-xs text-slate-500">{pct}%</span></td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
