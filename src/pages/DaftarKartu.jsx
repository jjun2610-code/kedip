import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Nfc, SkipForward, Undo2, CheckCircle2, AlertTriangle, Radio, Usb, Square } from 'lucide-react'
import { supabase, errMsg } from '../lib/supabase'
import { fetchAll, useClasses } from '../lib/hooks'
import { cx } from '../lib/utils'
import { PageTitle, Loading, ErrorBox, Field, useToast } from '../components/ui'

// Daftarkan kartu RFID secara massal: pilih kelas, siswa dipanggil satu per satu (abjad),
// tempelkan kartu pada alat RFID USB (alat mengetik UID + Enter) -> tersimpan -> siswa berikutnya.
const byName = (a, b) => String(a.full_name).localeCompare(String(b.full_name), 'id', { sensitivity: 'base' })
export const normUid = (v) => String(v || '').trim().toUpperCase().replace(/[^0-9A-F]/g, '')

export default function DaftarKartu() {
  const toast = useToast()
  const { classes } = useClasses()
  const [all, setAll] = useState(null)
  const [error, setError] = useState(null)
  const [cls, setCls] = useState('')
  const [withCard, setWithCard] = useState(false) // tampilkan juga siswa yang sudah punya kartu
  const [curId, setCurId] = useState(null)
  const [uid, setUid] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState(null) // { type: 'ok'|'err', text }
  const [history, setHistory] = useState([]) // { id, name, uid, prev }
  const inp = useRef(null)
  // Sumber kartu: alat USB (mengetik) atau ESP32 (perangkat dikirim lewat server)
  const [src, setSrc] = useState('USB')
  const [devs, setDevs] = useState([])
  const [dev, setDev] = useState('')
  const [live, setLive] = useState(false)
  const saveRef = useRef(null), qRef = useRef([]), drainRef = useRef(false), lastAt = useRef(null), liveDev = useRef(null)

  const load = useCallback(async () => {
    setError(null)
    try {
      setAll(await fetchAll(() => supabase.from('kedip_students').select('id, full_name, nisn, rfid_uid, class_id, kedip_classes(name, grade)').eq('status', 'AKTIF').order('full_name')))
    } catch (e) { setError(errMsg(e)) }
  }, [])
  useEffect(() => { load() }, [load])
  const focus = () => setTimeout(() => inp.current?.focus(), 0)
  useEffect(() => { focus() }, [cls, all])

  useEffect(() => {
    supabase.rpc('kedip_enroll_devices').then(({ data, error }) => { if (!error) { setDevs(data || []); if (data?.length === 1) setDev(data[0].id) } })
  }, [])
  const drain = async () => {
    if (drainRef.current) return
    drainRef.current = true
    while (qRef.current.length) { await saveRef.current(qRef.current.shift()); await new Promise((r) => setTimeout(r, 350)) }
    drainRef.current = false
  }
  // Pantau kartu terakhir dari ESP32 selama sesi aktif
  useEffect(() => {
    if (!live || !dev) return
    let stop = false
    const tick = async () => {
      const { data, error } = await supabase.rpc('kedip_enroll_poll', { p_device: dev })
      if (stop) return
      if (error) return setMsg({ type: 'err', text: 'Gagal memantau perangkat: ' + errMsg(error) })
      if (!data?.active) { setLive(false); setMsg({ type: 'err', text: 'Sesi pendaftaran berakhir. Tekan "Mulai" lagi.' }); return }
      if (data.at && data.at !== lastAt.current) { lastAt.current = data.at; qRef.current.push(data.uid); drain() }
    }
    const t = setInterval(tick, 1500); tick()
    return () => { stop = true; clearInterval(t) }
  }, [live, dev])
  const startLive = async () => {
    const { error } = await supabase.rpc('kedip_enroll_start', { p_device: dev })
    if (error) return setMsg({ type: 'err', text: errMsg(error) })
    lastAt.current = null; qRef.current = []; liveDev.current = dev; setLive(true); setMsg({ type: 'ok', text: 'Siap. Tempelkan kartu pada alat ESP32.' })
  }
  const stopLive = useCallback(async () => {
    setLive(false); const d = liveDev.current; liveDev.current = null
    if (d) await supabase.rpc('kedip_enroll_stop', { p_device: d })
  }, [])
  useEffect(() => () => { const d = liveDev.current; if (d) supabase.rpc('kedip_enroll_stop', { p_device: d }) }, [])

  const rows = useMemo(() => (all || []).filter((s) => s.class_id === cls).sort(byName), [all, cls])
  const queue = useMemo(() => rows.filter((s) => withCard || !s.rfid_uid), [rows, withCard])
  const cur = queue.find((s) => s.id === curId) || queue[0]
  const owner = useMemo(() => { const m = new Map(); (all || []).forEach((s) => s.rfid_uid && m.set(s.rfid_uid, s)); return m }, [all])
  const done = rows.filter((s) => s.rfid_uid).length

  const patch = (id, rfid_uid) => setAll((l) => l.map((s) => (s.id === id ? { ...s, rfid_uid } : s)))
  const nextAfter = (id) => { const i = queue.findIndex((s) => s.id === id); const n = queue.slice(i + 1).find((s) => !s.rfid_uid) || queue.find((s) => !s.rfid_uid && s.id !== id); setCurId(n ? n.id : null) }

  const save = async (raw) => {
    if (!cur || busy) return
    setUid(''); focus() // selalu kosongkan: kartu berikutnya tidak boleh menempel di UID lama
    const code = normUid(raw)
    if (code.length < 4 || code.length > 20) { setMsg({ type: 'err', text: 'UID tidak valid (heksadesimal, 4–20 karakter). Tempelkan ulang kartu.' }); return }
    const o = owner.get(code)
    if (o && o.id !== cur.id) { setMsg({ type: 'err', text: `Kartu ini sudah terdaftar atas nama ${o.full_name}. Gunakan kartu lain.` }); return }
    if (o && o.id === cur.id) { setMsg({ type: 'ok', text: `${cur.full_name} sudah memakai kartu ini.` }); return }
    setBusy(true)
    const s = cur, prev = s.rfid_uid
    try {
      const { data, error } = await supabase.from('kedip_students').update({ rfid_uid: code }).eq('id', s.id).select('id')
      if (error) throw error
      if (!data?.length) throw new Error('Tidak diizinkan mengubah data siswa (izin "siswa" diperlukan).')
      patch(s.id, code)
      setHistory((h) => [{ id: s.id, name: s.full_name, uid: code, prev }, ...h].slice(0, 30))
      setMsg({ type: 'ok', text: `${s.full_name} ← ${code}` })
      nextAfter(s.id)
    } catch (e) { setMsg({ type: 'err', text: errMsg(e) }) }
    setBusy(false); setUid(''); focus()
  }

  saveRef.current = save
  const undo = async () => {
    const h = history[0]; if (!h || busy) return
    setBusy(true)
    try {
      const { error } = await supabase.from('kedip_students').update({ rfid_uid: h.prev || null }).eq('id', h.id)
      if (error) throw error
      patch(h.id, h.prev || null); setHistory((x) => x.slice(1)); setCurId(h.id); setMsg({ type: 'ok', text: `Dibatalkan: ${h.name}` })
    } catch (e) { setMsg({ type: 'err', text: errMsg(e) }) }
    setBusy(false); focus()
  }
  const skip = () => { const i = queue.findIndex((s) => s.id === cur?.id); const n = queue[(i + 1) % queue.length]; setCurId(n?.id || null); focus() }

  if (error) return <ErrorBox error={error} onRetry={load} />
  if (!all) return <Loading />

  return (
    <div>
      <PageTitle title="Daftarkan Kartu Massal" subtitle="Tempelkan kartu pada alat RFID USB, siswa berikutnya otomatis dipanggil." />
      <div className="card mb-3">
        <Field label="Kelas">
          <select className="input" value={cls} onChange={(e) => { setCls(e.target.value); setCurId(null); setMsg(null) }}>
            <option value="">— Pilih kelas —</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <div className="mt-3 flex gap-2">
          <button type="button" className={src === 'USB' ? 'btn-primary flex-1' : 'btn-secondary flex-1'} onClick={() => { if (live) stopLive(); setSrc('USB'); focus() }}><Usb size={18} /> Alat USB</button>
          <button type="button" className={src === 'ESP32' ? 'btn-primary flex-1' : 'btn-secondary flex-1'} onClick={() => setSrc('ESP32')}><Radio size={18} /> ESP32</button>
        </div>
        {src === 'ESP32' && (
          <div className="mt-2 rounded-xl bg-slate-50 p-3 text-sm">
            {devs.length === 0 ? <p className="text-slate-600">Belum ada perangkat ESP32. Admin dapat membuatnya di Pengaturan → Perangkat RFID.</p> : <>
              <Field label="Perangkat ESP32">
                <select className="input" value={dev} disabled={live} onChange={(e) => setDev(e.target.value)}>
                  <option value="">— Pilih perangkat —</option>
                  {devs.map((d) => <option key={d.id} value={d.id}>{d.name}{d.last_seen ? ` (terakhir aktif ${new Date(d.last_seen).toLocaleString('id-ID')})` : ' (belum pernah aktif)'}</option>)}
                </select>
              </Field>
              <p className="mt-1 text-xs text-amber-700">Selama mode ini, perangkat yang dipilih TIDAK mencatat presensi (hanya mendaftarkan kartu). Sesi berhenti otomatis 10 menit setelah halaman ini ditutup.</p>
              <div className="mt-2">{live
                ? <button type="button" className="btn-secondary" onClick={stopLive}><Square size={16} /> Hentikan mode pendaftaran</button>
                : <button type="button" className="btn-primary" disabled={!dev || !cls} onClick={startLive}><Radio size={18} /> Mulai mode pendaftaran</button>}
                {live && <span className="ml-2 text-green-700">● Menunggu kartu dari ESP32</span>}</div>
            </>}
          </div>
        )}
        {cls && <>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
            <span>Sudah berkartu: <b className="text-green-700">{done}</b> / {rows.length}</span>
            <label className="flex items-center gap-2"><input type="checkbox" checked={withCard} onChange={(e) => { setWithCard(e.target.checked); setCurId(null) }} /> Tampilkan juga siswa yang sudah punya kartu (ganti kartu)</label>
          </div>
        </>}
      </div>

      {cls && !queue.length && <div className="card text-center text-sm text-green-700"><CheckCircle2 className="mx-auto mb-1" /> Semua siswa di kelas ini sudah memiliki kartu.</div>}

      {cls && !cur && msg && <div className={cx('mb-3 flex items-start gap-2 rounded-xl p-2 text-sm', msg.type === 'ok' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700')} role="status">{msg.type === 'ok' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}<span>{msg.text}</span></div>}

      {cls && cur && (
        <div className="card mb-3 border-2 border-brand-600">
          <div className="text-xs font-semibold uppercase text-slate-500">Siswa saat ini</div>
          <div className="text-xl font-bold text-slate-900" data-testid="siswa-kini">{cur.full_name}</div>
          <div className="text-sm text-slate-500">NISN {cur.nisn || '-'}{cur.rfid_uid ? ` · kartu lama ${cur.rfid_uid}` : ''}</div>
          {src === 'USB' && <form className="mt-3" onSubmit={(e) => { e.preventDefault(); save(uid) }}>
            <label className="mb-1 flex items-center gap-1 text-sm font-medium text-slate-700"><Nfc size={18} /> Tempelkan kartu pada alat (kursor harus di kolom ini)</label>
            <input ref={inp} className="input font-mono text-lg" value={uid} onChange={(e) => setUid(e.target.value.toUpperCase())} placeholder="Menunggu kartu..." autoComplete="off" autoCapitalize="characters" inputMode="text" disabled={busy} data-testid="uid" onBlur={() => !busy && setTimeout(() => document.activeElement === document.body && inp.current?.focus(), 200)} />
          </form>}
          {msg && <div className={cx('mt-2 flex items-start gap-2 rounded-xl p-2 text-sm', msg.type === 'ok' ? 'bg-green-50 text-green-800' : 'bg-red-50 text-red-700')} role="status">{msg.type === 'ok' ? <CheckCircle2 size={18} /> : <AlertTriangle size={18} />}<span>{msg.text}</span></div>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" onClick={skip} disabled={queue.length < 2}><SkipForward size={18} /> Lewati</button>
            <button type="button" className="btn-secondary" onClick={undo} disabled={!history.length || busy}><Undo2 size={18} /> Batalkan terakhir</button>
          </div>
        </div>
      )}

      {cls && rows.length > 0 && (
        <div className="card">
          <div className="mb-2 text-sm font-semibold text-slate-700">Daftar siswa ({rows.length})</div>
          <ul className="divide-y divide-slate-100">
            {rows.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => { if (!s.rfid_uid || withCard) { setCurId(s.id); focus() } }}
                  className={cx('flex min-h-[44px] w-full items-center gap-2 py-1 text-left text-sm', cur?.id === s.id && 'font-bold text-brand-700')}>
                  <span className="flex-1">{s.full_name}</span>
                  {s.rfid_uid ? <span className="font-mono text-xs text-green-700">{s.rfid_uid}</span> : <span className="text-xs text-slate-400">belum</span>}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
