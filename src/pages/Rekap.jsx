import { useEffect, useState, useMemo, useCallback } from 'react'
import { FileDown, FileSpreadsheet, BookOpen } from 'lucide-react'
import { supabase, publicUrl, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useClasses, useTeachers, fetchAll } from '../lib/hooks'
import { todayStr, addDays, fmtDate, monthName, STATUS, cx } from '../lib/utils'
import { writeXlsx } from '../lib/excel'
import { pdfRecap, pdfBook } from '../lib/pdf'
import { PageTitle, Loading, ErrorBox, Empty, Modal, StatusBadge, useToast, Spinner } from '../components/ui'

const PERIODS = [['harian', 'Harian'], ['mingguan', 'Mingguan'], ['bulanan', 'Bulanan'], ['semester', 'Semester'], ['tahunan', 'Tahunan'], ['rentang', 'Rentang tanggal']]

function range(type, ref, month, from, to, st) {
  const ay = Number((st.academic_year || '2026/2027').split('/')[0])
  if (type === 'harian') return [ref, ref]
  if (type === 'mingguan') { const d = new Date(ref + 'T00:00:00Z'); const mon = addDays(ref, -((d.getUTCDay() + 6) % 7)); return [mon, addDays(mon, 6)] }
  if (type === 'bulanan') { const [y, m] = month.split('-').map(Number); return [`${month}-01`, `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`] }
  if (type === 'semester') return st.semester === 1 ? [`${ay}-07-01`, `${ay}-12-31`] : [`${ay + 1}-01-01`, `${ay + 1}-06-30`]
  if (type === 'tahunan') return [`${ay}-07-01`, `${ay + 1}-06-30`]
  return [from, to]
}

export default function Rekap() {
  const { settings: st, tz, role } = useAuth()
  const toast = useToast()
  const { classes } = useClasses()
  const teachers = useTeachers()
  const [type, setType] = useState('bulanan')
  const [ref, setRef] = useState(todayStr(tz))
  const [month, setMonth] = useState(todayStr(tz).slice(0, 7))
  const [from, setFrom] = useState(addDays(todayStr(tz), -30))
  const [to, setTo] = useState(todayStr(tz))
  const [classId, setClassId] = useState('')
  const [rows, setRows] = useState([])
  const [days, setDays] = useState(0)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState('')
  const [detail, setDetail] = useState(null)

  useEffect(() => { if (role === 'GURU' && !classId && classes.length) setClassId(classes[0].id) }, [role, classes, classId])
  const [f, t] = useMemo(() => (st ? range(type, ref, month, from, to, st) : ['', '']), [type, ref, month, from, to, st])
  const cls = classes.find((c) => c.id === classId)
  const teacher = teachers.find((x) => x.id === cls?.homeroom_teacher_id)

  const load = useCallback(async () => {
    if (!f || !t || t < f) return
    setLoading(true)
    const [a, b] = await Promise.all([supabase.rpc('kedip_recap', { p_from: f, p_to: t, p_class: classId || null }), supabase.rpc('kedip_school_days', { p_from: f, p_to: t })])
    if (a.error || b.error) setError(errMsg(a.error || b.error)); else { setRows(a.data); setDays(b.data); setError(null) }
    setLoading(false)
  }, [f, t, classId])
  useEffect(() => { load() }, [load])

  const pct = (r) => (days ? Math.round(((r.hadir + r.terlambat) / days) * 100) : 0)
  const label = f === t ? fmtDate(f) : `${fmtDate(f, false)} s.d. ${fmtDate(t, false)}`

  const exportXlsx = async () => {
    await writeXlsx(rows, [
      { header: 'Nama', value: 'full_name', width: 28 }, { header: 'NISN', value: 'nisn' }, { header: 'L/P', value: 'gender', width: 6 }, { header: 'Kelas', value: 'class_name', width: 8 },
      { header: 'Hadir', value: 'hadir', width: 8 }, { header: 'Terlambat', value: 'terlambat', width: 10 }, { header: 'Sakit', value: 'sakit', width: 8 }, { header: 'Izin', value: 'izin', width: 8 },
      { header: 'Alfa', value: 'alfa', width: 8 }, { header: 'Cabut', value: 'cabut', width: 8 }, { header: 'Hari efektif', value: () => days, width: 12 }, { header: '% Hadir', value: (r) => pct(r), width: 10 },
    ], `rekap-presensi-${f}_${t}.xlsx`, 'Rekap')
  }
  const exportPdf = async () => {
    setBusy('pdf')
    try { await pdfRecap({ settings: st, logoUrl: publicUrl(st.logo_path), title: 'REKAP PRESENSI SISWA', periodLabel: label, className: cls?.name, rows, schoolDays: days, teacher }) }
    catch (e) { toast.error('Gagal membuat PDF: ' + errMsg(e)) } finally { setBusy('') }
  }
  const exportBook = async () => {
    if (!classId) return toast.error('Pilih satu kelas untuk buku presensi')
    setBusy('book')
    try {
      const [y, m] = f.slice(0, 7).split('-').map(Number)
      const first = `${f.slice(0, 7)}-01`, last = `${f.slice(0, 7)}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`
      const [{ data: studs, error: e1 }, recs, { data: hol }] = await Promise.all([
        supabase.from('kedip_students').select('id, full_name, gender').eq('class_id', classId).eq('status', 'AKTIF').order('full_name'),
        fetchAll(() => supabase.from('kedip_attendance').select('student_id, att_date, status').eq('class_id', classId).gte('att_date', first).lte('att_date', last).order('att_date')),
        supabase.from('kedip_holidays').select('att_date').gte('att_date', first).lte('att_date', last),
      ])
      if (e1) throw e1
      await pdfBook({ settings: st, logoUrl: publicUrl(st.logo_path), className: cls.name, year: y, month: m, students: studs, records: recs, holidays: new Set((hol || []).map((h) => h.att_date)), teacher })
    } catch (e) { toast.error('Gagal membuat buku presensi: ' + errMsg(e)) } finally { setBusy('') }
  }
  const openDetail = async (r) => {
    const { data } = await supabase.from('kedip_attendance').select('att_date, status, method, check_in, note').eq('student_id', r.student_id).gte('att_date', f).lte('att_date', t).order('att_date')
    setDetail({ r, rows: data || [] })
  }

  return (
    <div>
      <PageTitle title="Rekap Presensi" subtitle={label} actions={<>
        <button className="btn-secondary" disabled={!rows.length || !!busy} onClick={exportXlsx}><FileSpreadsheet size={18} /> Excel</button>
        <button className="btn-secondary" disabled={!rows.length || !!busy} onClick={exportPdf}>{busy === 'pdf' ? <Spinner /> : <FileDown size={18} />} PDF</button>
        <button className="btn-primary" disabled={!classId || !!busy} onClick={exportBook} title="PDF A4 landscape, per bulan">{busy === 'book' ? <Spinner /> : <BookOpen size={18} />} Buku Presensi</button>
      </>} />
      <div className="card mb-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <select className="input" value={type} onChange={(e) => setType(e.target.value)} aria-label="Periode">{PERIODS.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        {(type === 'harian' || type === 'mingguan') && <input type="date" className="input" value={ref} onChange={(e) => e.target.value && setRef(e.target.value)} />}
        {type === 'bulanan' && <input type="month" className="input" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />}
        {type === 'rentang' && <><input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /><input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></>}
        <select className="input" value={classId} onChange={(e) => setClassId(e.target.value)} aria-label="Kelas">{role !== 'GURU' && <option value="">Semua kelas</option>}{classes.map((c) => <option key={c.id} value={c.id}>Kelas {c.name}</option>)}</select>
      </div>
      <ErrorBox error={error} onRetry={load} />
      <p className="mb-2 text-sm text-slate-600">Hari efektif pada periode: <b>{days}</b> · {rows.length} siswa</p>
      <div className="card !p-0">
        {loading ? <Loading /> : rows.length === 0 ? <Empty>Tidak ada data.</Empty> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px]">
              <thead><tr><th className="th">Nama</th><th className="th">Kelas</th>{['HADIR', 'TERLAMBAT', 'SAKIT', 'IZIN', 'ALFA', 'CABUT'].map((k) => <th key={k} className="th" title={STATUS[k].label}>{STATUS[k].short}</th>)}<th className="th">% Hadir</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.student_id} className="cursor-pointer border-t border-slate-100 hover:bg-slate-50" onClick={() => openDetail(r)}>
                  <td className="td font-medium">{r.full_name}</td><td className="td">{r.class_name}</td>
                  <td className="td">{r.hadir}</td><td className="td">{r.terlambat}</td><td className="td">{r.sakit}</td><td className="td">{r.izin}</td><td className={cx('td', r.alfa && 'font-bold text-red-600')}>{r.alfa}</td><td className="td">{r.cabut}</td>
                  <td className="td font-semibold">{pct(r)}%</td></tr>))}</tbody>
            </table>
          </div>
        )}
      </div>
      {detail && (
        <Modal title={`Riwayat: ${detail.r.full_name}`} onClose={() => setDetail(null)}>
          {detail.rows.length === 0 ? <Empty>Tidak ada catatan pada periode ini.</Empty> : detail.rows.map((d) => (
            <div key={d.att_date} className="flex items-center justify-between border-b border-slate-100 py-2 text-sm"><span>{fmtDate(d.att_date)}</span><span className="flex items-center gap-2 text-xs text-slate-500">{d.method}{d.note ? ` · ${d.note}` : ''} <StatusBadge status={d.status} /></span></div>
          ))}
        </Modal>
      )}
    </div>
  )
}
