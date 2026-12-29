import { useEffect, useState, useCallback, useMemo } from 'react'
import { MessageCircle, Send, History } from 'lucide-react'
import { supabase, callFunction, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useClasses } from '../lib/hooks'
import { todayStr, fmtDate, fmtTime, fmtDateTime, STATUS, cx } from '../lib/utils'
import HapusRiwayat from '../components/HapusRiwayat'
import { PageTitle, Loading, ErrorBox, Empty, StatusBadge, useToast, Spinner } from '../components/ui'

function buildMsg(tpl, s, a, st, tz) {
  return tpl.replaceAll('{nama}', s.full_name).replaceAll('{kelas}', s.cls || '-').replaceAll('{tanggal}', fmtDate(a.att_date))
    .replaceAll('{status}', STATUS[a.status]?.label || a.status).replaceAll('{jam}', a.check_in ? ` pukul ${fmtTime(a.check_in, tz)}` : '').replaceAll('{sekolah}', st.school_name)
}

export default function WhatsApp() {
  const { settings: st, tz } = useAuth()
  const toast = useToast()
  const { classes } = useClasses()
  const [tab, setTab] = useState('kirim')
  const [date, setDate] = useState(todayStr(tz))
  const [classId, setClassId] = useState('')
  const [all, setAll] = useState(false)
  const [rows, setRows] = useState([])
  const [logs, setLogs] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [sending, setSending] = useState('')
  const gateway = st?.wa_mode === 'GATEWAY' && st?.wa_gateway_enabled

  useEffect(() => { if (!classId && classes.length) setClassId(classes[0].id) }, [classes, classId])

  const load = useCallback(async () => {
    if (!classId) return
    setLoading(true)
    const [a, l] = await Promise.all([
      supabase.from('kedip_attendance').select('id, student_id, att_date, status, check_in, kedip_students(full_name, parent_wa)').eq('att_date', date).eq('class_id', classId),
      supabase.from('kedip_wa_logs').select('student_id, mode, status').eq('att_date', date).in('status', ['DIBUKA', 'TERKIRIM']),
    ])
    if (a.error || l.error) setError(errMsg(a.error || l.error)); else {
      setError(null)
      const sent = new Set(l.data.map((x) => x.student_id))
      setRows(a.data.map((r) => ({ ...r, student: r.kedip_students, sent: sent.has(r.student_id) })).sort((x, y) => x.student.full_name.localeCompare(y.student.full_name)))
    }
    setLoading(false)
  }, [classId, date])
  useEffect(() => { if (tab === 'kirim') load() }, [load, tab])

  const loadLogs = useCallback(async () => {
    const { data, error } = await supabase.from('kedip_wa_logs').select('*, kedip_students(full_name)').order('created_at', { ascending: false }).limit(100)
    if (error) setError(errMsg(error)); else setLogs(data)
  }, [])
  useEffect(() => { if (tab === 'riwayat') loadLogs() }, [tab, loadLogs])

  const cls = classes.find((c) => c.id === classId)?.name
  const shown = useMemo(() => rows.filter((r) => all || r.status !== 'HADIR'), [rows, all])

  const send = async (r) => {
    const s = { full_name: r.student.full_name, cls }
    const msg = buildMsg(st.wa_template, s, r, st, tz)
    if (!r.student.parent_wa) return toast.error('Nomor WhatsApp orang tua belum diisi / tidak valid')
    setSending(r.id)
    try {
      if (gateway) {
        await callFunction('wa-send', { student_id: r.student_id, att_date: r.att_date, message: msg })
        toast.ok('Pesan dikirim melalui gateway')
      } else {
        const { data: { user } } = await supabase.auth.getUser()
        const { error } = await supabase.from('kedip_wa_logs').insert({ student_id: r.student_id, attendance_id: r.id, att_date: r.att_date, phone: r.student.parent_wa, message: msg, mode: 'LINK', status: 'DIBUKA', sent_by: user.id })
        if (error) {
          if (error.code === '23505') return toast.info('Pesan untuk siswa ini hari ini sudah pernah dikirim (tidak dikirim ganda).')
          throw error
        }
        window.open(`https://wa.me/${r.student.parent_wa}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener')
        toast.ok('WhatsApp dibuka. Tekan Kirim di WhatsApp.')
      }
      load()
    } catch (e) { toast.error(errMsg(e)) } finally { setSending('') }
  }

  return (
    <div>
      <PageTitle title="Notifikasi WhatsApp" subtitle={gateway ? 'Mode GATEWAY aktif' : 'Mode LINK: membuka WhatsApp, dikirim manual oleh petugas'} />
      <div className="mb-3 flex gap-2">
        <button className={tab === 'kirim' ? 'btn-primary flex-1' : 'btn-secondary flex-1'} onClick={() => setTab('kirim')}><MessageCircle size={18} /> Kirim</button>
        <button className={tab === 'riwayat' ? 'btn-primary flex-1' : 'btn-secondary flex-1'} onClick={() => setTab('riwayat')}><History size={18} /> Riwayat</button>
      </div>
      <ErrorBox error={error} />
      {tab === 'kirim' ? (
        <>
          <div className="card mb-3 grid gap-2 sm:grid-cols-3">
            <select className="input" value={classId} onChange={(e) => setClassId(e.target.value)}>{classes.map((c) => <option key={c.id} value={c.id}>Kelas {c.name}</option>)}</select>
            <input type="date" className="input" value={date} max={todayStr(tz)} onChange={(e) => e.target.value && setDate(e.target.value)} />
            <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Tampilkan yang hadir juga</label>
          </div>
          {loading ? <Loading /> : shown.length === 0 ? <Empty>Tidak ada siswa untuk diberi notifikasi pada {fmtDate(date)}.</Empty> : (
            <div className="card !p-0">{shown.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3 last:border-0">
                <div className="min-w-0 flex-1 basis-40"><div className="truncate font-semibold">{r.student.full_name}</div><div className={cx('text-xs', r.student.parent_wa ? 'text-slate-500' : 'text-red-600')}>{r.student.parent_wa ? `+${r.student.parent_wa}` : 'No. WA belum diisi'}</div></div>
                <StatusBadge status={r.status} />
                {r.sent ? <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">Sudah dikirim</span>
                  : <button className="btn-primary !min-h-[40px]" disabled={!r.student.parent_wa || sending === r.id} onClick={() => send(r)}>{sending === r.id ? <Spinner /> : <Send size={16} />} Kirim</button>}
              </div>))}</div>
          )}
          <p className="mt-2 text-xs text-slate-500">Isi pesan diatur Admin di Pengaturan. Setiap siswa hanya dapat diberi satu notifikasi per hari untuk menghindari pesan ganda.</p>
        </>
      ) : (
        <>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">Riwayat lama dihapus otomatis setelah 7 hari.</p>
          <HapusRiwayat kind="wa" label="Hapus riwayat" message="Riwayat pesan sebelum hari ini akan dihapus permanen. Riwayat hari ini tetap disimpan agar siswa yang sudah dikirimi pesan hari ini tidak terkirim ganda." onDone={loadLogs} disabled={logs.length === 0} />
        </div>
        <div className="card !p-0">{logs.length === 0 ? <Empty>Belum ada riwayat.</Empty> : logs.map((l) => (
          <div key={l.id} className="border-b border-slate-100 p-3 text-sm last:border-0"><div className="flex justify-between gap-2"><b>{l.kedip_students?.full_name}</b><span className="text-xs text-slate-500">{fmtDateTime(l.created_at, tz)}</span></div>
            <div className="text-xs text-slate-500">{l.mode} · {l.status} · +{l.phone}{l.error ? ` · ${l.error}` : ''}</div><div className="mt-1 text-slate-700">{l.message}</div></div>))}</div>
        </>
      )}
    </div>
  )
}
