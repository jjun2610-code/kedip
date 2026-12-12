import { useEffect, useMemo, useState, useCallback } from 'react'
import { Save, CalendarX2, Search } from 'lucide-react'
import { supabase, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useClasses } from '../lib/hooks'
import { todayStr, fmtDate, fmtTime, STATUS, STATUS_KEYS, cx } from '../lib/utils'
import { PageTitle, Loading, ErrorBox, Empty, Avatar, useToast, Confirm, Spinner } from '../components/ui'

export default function Presensi() {
  const { tz, role, can } = useAuth()
  const toast = useToast()
  const { classes, loading: lc, error: ec } = useClasses()
  const [classId, setClassId] = useState('')
  const [date, setDate] = useState(todayStr(tz))
  const [students, setStudents] = useState([])
  const [att, setAtt] = useState({})
  const [draft, setDraft] = useState({})
  const [q, setQ] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [confirmFin, setConfirmFin] = useState(false)

  useEffect(() => { if (!classId && classes.length) setClassId(classes[0].id) }, [classes, classId])

  const load = useCallback(async () => {
    if (!classId) return
    setLoading(true); setDraft({})
    const [s, a] = await Promise.all([
      supabase.from('kedip_students').select('id, full_name, nisn, photo_path, photo_file_id').eq('class_id', classId).eq('status', 'AKTIF').order('full_name'),
      supabase.from('kedip_attendance').select('student_id, status, method, check_in, note, corrected_at').eq('att_date', date).eq('class_id', classId),
    ])
    if (s.error || a.error) setError(errMsg(s.error || a.error)); else {
      setError(null); setStudents(s.data)
      setAtt(Object.fromEntries(a.data.map((r) => [r.student_id, r])))
    }
    setLoading(false)
  }, [classId, date])
  useEffect(() => { load() }, [load])

  const canWrite = role === 'ADMIN' || role === 'GURU' || can('presensi')
  const shown = useMemo(() => students.filter((s) => !q || s.full_name.toLowerCase().includes(q.toLowerCase()) || (s.nisn || '').includes(q)), [students, q])
  const dirty = Object.keys(draft).length

  const save = async () => {
    setSaving(true)
    const items = Object.entries(draft).map(([student_id, v]) => ({ student_id, status: v.status ?? att[student_id]?.status, note: v.note ?? att[student_id]?.note ?? '' })).filter((i) => i.status)
    const { error } = await supabase.rpc('kedip_set_attendance', { p_date: date, p_items: items })
    setSaving(false)
    if (error) return toast.error(errMsg(error))
    toast.ok(`${items.length} presensi disimpan`)
    load()
  }
  const finalize = async () => {
    setSaving(true)
    const { data, error } = await supabase.rpc('kedip_finalize_day', { p_date: date })
    setSaving(false); setConfirmFin(false)
    if (error) return toast.error(errMsg(error))
    toast.ok(`${data} siswa ditetapkan Alfa`)
    load()
  }
  const counts = useMemo(() => {
    const c = {}
    students.forEach((s) => { const st = draft[s.id]?.status ?? att[s.id]?.status; if (st) c[st] = (c[st] || 0) + 1 })
    return c
  }, [students, att, draft])

  return (
    <div>
      <PageTitle title="Presensi" subtitle={fmtDate(date)} />
      <ErrorBox error={ec || error} onRetry={load} />
      <div className="card mb-3 grid gap-2 sm:grid-cols-3">
        <select className="input" value={classId} onChange={(e) => setClassId(e.target.value)} aria-label="Kelas">
          {lc && <option>Memuat...</option>}
          {classes.map((c) => <option key={c.id} value={c.id}>Kelas {c.name}</option>)}
        </select>
        <input type="date" className="input" value={date} max={todayStr(tz)} onChange={(e) => e.target.value && setDate(e.target.value)} aria-label="Tanggal" />
        <div className="relative"><Search size={16} className="absolute left-3 top-3.5 text-slate-400" /><input className="input pl-9" placeholder="Cari nama / NISN" value={q} onChange={(e) => setQ(e.target.value)} /></div>
      </div>
      {classes.length === 0 && !lc && <Empty>Tidak ada kelas yang menjadi tanggung jawab Anda.</Empty>}
      <div className="mb-3 flex flex-wrap gap-2 text-xs">
        {STATUS_KEYS.map((k) => <span key={k} className={cx('rounded-full border px-2.5 py-1 font-semibold', STATUS[k].cls)}>{STATUS[k].label}: {counts[k] || 0}</span>)}
        <span className="rounded-full border border-slate-300 bg-white px-2.5 py-1 font-semibold">Belum: {students.length - Object.values(counts).reduce((a, b) => a + b, 0)}</span>
      </div>
      {loading ? <Loading /> : (
        <div className="card !p-0">
          {shown.length === 0 && <Empty>Tidak ada siswa.</Empty>}
          {shown.map((s) => {
            const cur = draft[s.id]?.status ?? att[s.id]?.status
            const rec = att[s.id]
            return (
              <div key={s.id} className="border-b border-slate-100 p-3 last:border-0">
                <div className="mb-2 flex items-center gap-3">
                  <Avatar path={s.photo_path} fileId={s.photo_file_id} name={s.full_name} size={36} />
                  <div className="min-w-0 flex-1"><div className="truncate font-semibold">{s.full_name}</div>
                    <div className="text-xs text-slate-500">{s.nisn || '-'}{rec && ` · ${rec.method}${rec.check_in ? ' ' + fmtTime(rec.check_in, tz) : ''}${rec.corrected_at ? ' · dikoreksi' : ''}`}</div></div>
                </div>
                <div className="grid grid-cols-6 gap-1.5">
                  {STATUS_KEYS.map((k) => (
                    <button key={k} disabled={!canWrite} aria-pressed={cur === k} title={STATUS[k].label}
                      onClick={() => setDraft((d) => ({ ...d, [s.id]: { ...d[s.id], status: k } }))}
                      className={cx('min-h-[44px] rounded-lg border text-sm font-bold disabled:opacity-60', cur === k ? STATUS[k].cls + ' ring-2 ring-offset-1 ring-slate-400' : 'border-slate-200 bg-white text-slate-500')}>{STATUS[k].short}</button>
                  ))}
                </div>
                {draft[s.id]?.status && ['SAKIT', 'IZIN', 'CABUT'].includes(draft[s.id].status) && (
                  <input className="input mt-2" placeholder="Keterangan (opsional)" maxLength={300} value={draft[s.id].note ?? rec?.note ?? ''} onChange={(e) => setDraft((d) => ({ ...d, [s.id]: { ...d[s.id], note: e.target.value } }))} />
                )}
              </div>
            )
          })}
        </div>
      )}
      <p className="mt-2 text-xs text-slate-500">H=Hadir, T=Terlambat, S=Sakit, I=Izin, A=Alfa, C=Cabut. Siswa tanpa catatan tidak otomatis Alfa sebelum penetapan dilakukan.</p>
      <div className="no-print sticky bottom-20 z-30 mt-3 flex flex-wrap gap-2 md:bottom-4">
        {canWrite && <button className="btn-primary flex-1 shadow-lg" disabled={!dirty || saving} onClick={save}>{saving ? <Spinner /> : <Save size={18} />} Simpan perubahan ({dirty})</button>}
        {(role === 'ADMIN' || can('presensi')) && <button className="btn-secondary bg-white shadow-lg" disabled={saving} onClick={() => setConfirmFin(true)}><CalendarX2 size={18} /> Tetapkan Alfa</button>}
      </div>
      {confirmFin && <Confirm danger title="Tetapkan Alfa" confirmText="Tetapkan Alfa" busy={saving} onCancel={() => setConfirmFin(false)} onConfirm={finalize}
        message={<>Semua siswa aktif <b>di seluruh kelas</b> yang belum memiliki catatan presensi pada <b>{fmtDate(date)}</b> akan ditetapkan <b>Alfa</b>. Lakukan hanya setelah jam presensi selesai. Lanjutkan?</>} />}
    </div>
  )
}
