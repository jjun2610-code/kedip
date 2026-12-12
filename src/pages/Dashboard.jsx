import { useEffect, useState, useCallback } from 'react'
import { Users, UserCheck, Clock, HeartPulse, FileText, HelpCircle, GraduationCap, RefreshCw, School, Activity, UserX } from 'lucide-react'
import { supabase, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { todayStr, fmtDate, fmtTime, STATUS, STATUS_KEYS } from '../lib/utils'
import { PageTitle, Stat, Loading, ErrorBox, Empty, StatusBadge } from '../components/ui'

function TrendChart({ data }) {
  if (!data.length) return <Empty>Belum ada data presensi pada 30 hari terakhir.</Empty>
  const W = 640, H = 180, pad = 28
  const pts = data.map((d, i) => ({ x: pad + (data.length === 1 ? (W - 2 * pad) / 2 : (i * (W - 2 * pad)) / (data.length - 1)), pct: d.total ? Math.round((d.present / d.total) * 100) : 0, d }))
  const y = (p) => H - pad - (p / 100) * (H - 2 * pad)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Grafik tren kehadiran 30 hari terakhir">
      {[0, 50, 100].map((g) => (
        <g key={g}><line x1={pad} x2={W - pad} y1={y(g)} y2={y(g)} stroke="#dff0ff" /><text x={4} y={y(g) + 4} fontSize="10" fill="#64748b">{g}%</text></g>
      ))}
      <polygon fill="#bde0fe" fillOpacity=".45" points={`${pts[0].x},${y(0)} ${pts.map((p) => `${p.x},${y(p.pct)}`).join(' ')} ${pts[pts.length - 1].x},${y(0)}`} />
      <polyline fill="none" stroke="#1b78d4" strokeWidth="2.5" points={pts.map((p) => `${p.x},${y(p.pct)}`).join(' ')} />
      {pts.map((p) => <circle key={p.d.att_date} cx={p.x} cy={y(p.pct)} r="3.5" fill="#1b78d4"><title>{`${p.d.att_date}: ${p.pct}% hadir (${p.d.present}/${p.d.total})`}</title></circle>)}
      <text x={pad} y={H - 6} fontSize="10" fill="#64748b">{data[0].att_date.slice(5)}</text>
      <text x={W - pad} y={H - 6} fontSize="10" fill="#64748b" textAnchor="end">{data[data.length - 1].att_date.slice(5)}</text>
    </svg>
  )
}

function Donut({ counts, total }) {
  const items = STATUS_KEYS.map((k) => ({ k, v: counts[k] || 0 })).filter((i) => i.v > 0)
  const sum = items.reduce((a, i) => a + i.v, 0)
  let acc = 0; const R = 42, C = 2 * Math.PI * R
  return (
    <div className="flex flex-wrap items-center gap-4">
      <svg viewBox="0 0 120 120" className="h-32 w-32 shrink-0" role="img" aria-label="Komposisi status presensi hari ini">
        <circle cx="60" cy="60" r={R} fill="none" stroke="#dff0ff" strokeWidth="16" />
        {items.map((i) => { const len = (i.v / sum) * C; const el = <circle key={i.k} cx="60" cy="60" r={R} fill="none" stroke={STATUS[i.k].bar} strokeWidth="16" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} transform="rotate(-90 60 60)"><title>{`${STATUS[i.k].label}: ${i.v}`}</title></circle>; acc += len; return el })}
        <text x="60" y="58" textAnchor="middle" fontSize="20" fontWeight="800" fill="#12355f">{sum}</text>
        <text x="60" y="74" textAnchor="middle" fontSize="9" fill="#64748b">dari {total}</text>
      </svg>
      <ul className="grid gap-1 text-sm">{items.length === 0 ? <li className="text-slate-500">Belum ada presensi.</li> : items.map((i) => <li key={i.k} className="flex items-center gap-2"><i className="h-3 w-3 rounded-full" style={{ background: STATUS[i.k].bar }} />{STATUS[i.k].label}: <b>{i.v}</b></li>)}</ul>
    </div>
  )
}

export default function Dashboard() {
  const { tz, role, profile } = useAuth()
  const [date, setDate] = useState(todayStr(tz))
  const [d, setD] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [recent, setRecent] = useState([])

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase.rpc('kedip_dashboard', { p_date: date })
    if (error) setError(errMsg(error)); else { setD(data); setError(null) }
    const rr = await supabase.from('kedip_attendance').select('id, status, check_in, method, kedip_students(full_name)').eq('att_date', date).order('created_at', { ascending: false }).limit(6)
    setRecent(rr.data || [])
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
          <div className="mb-3 overflow-hidden rounded-2xl bg-gradient-to-r from-brand-700 to-brand-400 p-4 text-white shadow-soft">
            <div className="text-sm text-brand-100">Kehadiran {date === todayStr(tz) ? 'hari ini' : fmtDate(date, false)}</div>
            <div className="text-3xl font-extrabold">{d.students ? Math.round((((c.HADIR || 0) + (c.TERLAMBAT || 0)) / d.students) * 100) : 0}%</div>
            <div className="text-sm text-brand-50">{(c.HADIR || 0) + (c.TERLAMBAT || 0)} dari {d.students} siswa hadir · {profile?.full_name}</div>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Stat label="Jumlah siswa" value={d.students} icon={Users} />
            {d.teachers != null ? <Stat label="Jumlah guru" value={d.teachers} icon={GraduationCap} /> : <Stat label="Sudah tercatat" value={d.recorded} icon={FileText} />}
            <Stat label="Jumlah kelas" value={d.by_class.length} icon={School} />
            <Stat label="Hadir" value={c.HADIR || 0} tone="green" icon={UserCheck} />
            <Stat label="Terlambat" value={c.TERLAMBAT || 0} tone="amber" icon={Clock} />
            <Stat label="Sakit" value={c.SAKIT || 0} tone="teal" icon={HeartPulse} />
            <Stat label="Izin" value={c.IZIN || 0} tone="violet" icon={FileText} />
            <Stat label="Alfa / Cabut" value={`${c.ALFA || 0} / ${c.CABUT || 0}`} tone="red" icon={UserX} />
            <Stat label="Belum tercatat" value={unrecorded} tone={unrecorded ? 'red' : 'slate'} icon={HelpCircle} />
          </div>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="card"><h2 className="mb-2 font-bold text-brand-900">Komposisi presensi</h2><Donut counts={c} total={d.students} /></div>
            <div className="card"><h2 className="mb-2 flex items-center gap-2 font-bold text-brand-900"><Activity size={18} /> Aktivitas terbaru</h2>
              {recent.length === 0 ? <p className="text-sm text-slate-500">Belum ada aktivitas pada tanggal ini.</p> : <ul className="divide-y divide-brand-50">{recent.map((r) => <li key={r.id} className="flex items-center justify-between gap-2 py-1.5 text-sm"><span className="min-w-0 truncate"><b>{r.kedip_students?.full_name}</b> <span className="text-xs text-slate-500">{r.check_in ? fmtTime(r.check_in, tz) : ''} {r.method}</span></span><StatusBadge status={r.status} /></li>)}</ul>}
            </div>
          </div>
          <div className="card mt-4"><h2 className="mb-2 font-bold text-brand-900">Tren kehadiran (30 hari)</h2><TrendChart data={d.trend} /></div>
          <div className="card mt-4 !p-0">
            <h2 className="p-4 pb-2 font-bold text-brand-900">Rekap per kelas</h2>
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
                          <td className="td w-32"><div className="h-2 rounded-full bg-brand-100"><div className="h-2 rounded-full bg-brand-500" style={{ width: `${pct}%` }} /></div><span className="text-xs text-slate-500">{pct}%</span></td>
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
