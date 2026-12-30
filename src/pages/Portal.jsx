import { useEffect, useState } from 'react'
import { supabase, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { todayStr, fmtDate, fmtTime, STATUS, STATUS_KEYS, cx } from '../lib/utils'
import { PageTitle, Loading, ErrorBox, Empty, Avatar, StatusBadge } from '../components/ui'

export default function Portal() {
  const { profile, tz } = useAuth()
  const [month, setMonth] = useState(todayStr(tz).slice(0, 7))
  const [stu, setStu] = useState(null)
  const [rows, setRows] = useState([])
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!profile.student_id) return
    supabase.from('kedip_students').select('id, full_name, nisn, photo_path, photo_file_id, kedip_classes(name)').eq('id', profile.student_id).maybeSingle().then(({ data }) => setStu(data))
  }, [profile.student_id])
  useEffect(() => {
    setLoading(true)
    const [y, m] = month.split('-').map(Number)
    const last = `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
    supabase.from('kedip_attendance').select('att_date, status, check_in, method, note').gte('att_date', `${month}-01`).lte('att_date', last).order('att_date', { ascending: false })
      .then(({ data, error }) => { if (error) setError(errMsg(error)); else { setRows(data); setError(null) } setLoading(false) })
  }, [month])
  const cnt = {}; rows.forEach((r) => { cnt[r.status] = (cnt[r.status] || 0) + 1 })
  return (
    <div>
      <PageTitle title="Presensi Saya" subtitle="Profil dan riwayat kehadiran Anda" />
      <div className="mb-3 flex items-center gap-3 rounded-2xl bg-gradient-to-r from-brand-700 to-brand-400 p-4 text-white shadow-soft"><div className="rounded-full bg-white p-1"><Avatar path={stu?.photo_path} fileId={stu?.photo_file_id} name={stu?.full_name || profile.full_name} size={56} /></div>
        <div className="min-w-0"><div className="truncate text-lg font-extrabold">{stu?.full_name || profile.full_name}</div><div className="text-sm text-brand-50">NISN {stu?.nisn || '-'} · Kelas {stu?.kedip_classes?.name || '-'}</div></div></div>
      <input type="month" className="input mb-3" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} aria-label="Bulan" />
      <div className="mb-3 flex flex-wrap gap-2 text-xs">{STATUS_KEYS.map((k) => <span key={k} className={cx('rounded-full border px-2.5 py-1 font-semibold', STATUS[k].cls)}>{STATUS[k].label}: {cnt[k] || 0}</span>)}</div>
      <ErrorBox error={error} />
      <div className="card !p-0">{loading ? <Loading /> : rows.length === 0 ? <Empty>Belum ada catatan presensi pada bulan ini.</Empty> : rows.map((r) => (
        <div key={r.att_date} className="flex items-center justify-between border-b border-slate-100 p-3 text-sm last:border-0"><div><div className="font-semibold">{fmtDate(r.att_date)}</div><div className="text-xs text-slate-500">{r.check_in ? `Jam ${fmtTime(r.check_in, tz)} · ` : ''}{r.method}{r.note ? ` · ${r.note}` : ''}</div></div><StatusBadge status={r.status} /></div>))}</div>
    </div>
  )
}
