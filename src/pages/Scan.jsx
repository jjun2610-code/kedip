import { useEffect, useRef, useState, useCallback } from 'react'
import QrScanner from 'qr-scanner'
import { Camera, CameraOff, SwitchCamera, Keyboard, CheckCircle2, AlertTriangle, XCircle, Send } from 'lucide-react'
import { supabase, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmtTime, cx, STATUS } from '../lib/utils'
import { Avatar, PageTitle, Spinner } from '../components/ui'

function beep(ok) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)()
    const o = ctx.createOscillator(), g = ctx.createGain()
    o.connect(g); g.connect(ctx.destination)
    o.frequency.value = ok ? 880 : 220
    g.gain.value = 0.15
    o.start(); o.stop(ctx.currentTime + (ok ? 0.12 : 0.35))
    setTimeout(() => ctx.close(), 600)
  } catch { /* abaikan */ }
  try { navigator.vibrate?.(ok ? 80 : [150, 80, 150]) } catch { /* abaikan */ }
}

export default function Scan() {
  const { settings, tz } = useAuth()
  const mode = settings?.attendance_mode || 'GABUNGAN'
  const canCamera = mode !== 'RFID'
  const [tab, setTab] = useState(canCamera ? 'camera' : 'manual')
  const [result, setResult] = useState(null)
  const [recent, setRecent] = useState([])
  const [busy, setBusy] = useState(false)
  const [camErr, setCamErr] = useState('')
  const [cams, setCams] = useState([])
  const [camId, setCamId] = useState('')
  const [manual, setManual] = useState('')
  const [manualMethod, setManualMethod] = useState(mode === 'RFID' ? 'RFID' : 'QR')
  const videoRef = useRef(null)
  const scannerRef = useRef(null)
  const last = useRef({ code: '', t: 0 })
  const lock = useRef(false)

  const submit = useCallback(async (method, code) => {
    if (lock.current) return
    const now = Date.now()
    if (last.current.code === code && now - last.current.t < 4000) return
    last.current = { code, t: now }
    lock.current = true; setBusy(true)
    try {
      const { data, error } = await supabase.rpc('kedip_scan', { p_method: method, p_code: code })
      if (error) throw error
      const kind = data.ok ? 'ok' : data.duplicate ? 'dup' : 'err'
      setResult({ kind, ...data, at: new Date().toISOString() })
      beep(data.ok)
      if (data.ok || data.duplicate) setRecent((r) => [{ ...data, kind, at: new Date().toISOString() }, ...r].slice(0, 8))
    } catch (e) {
      // koneksi gagal / galat server: JANGAN dianggap tersimpan
      last.current = { code: '', t: 0 }
      setResult({ kind: 'fail', message: errMsg(e) })
      beep(false)
    } finally { lock.current = false; setBusy(false) }
  }, [])

  useEffect(() => {
    if (tab !== 'camera' || !canCamera) return
    let scanner
    let cancelled = false
    ;(async () => {
      try {
        if (!(await QrScanner.hasCamera())) { setCamErr('Kamera tidak ditemukan pada perangkat ini.'); return }
        scanner = new QrScanner(videoRef.current, (r) => submit('QR', r.data), { preferredCamera: 'environment', highlightScanRegion: true, highlightCodeOutline: true, maxScansPerSecond: 8, returnDetailedScanResult: true })
        scannerRef.current = scanner
        await scanner.start()
        if (cancelled) return
        setCamErr('')
        const list = await QrScanner.listCameras(true)
        if (cancelled) return
        setCams(list)
        let saved = ''
        try { saved = localStorage.getItem('kedip_cam_scan') || '' } catch { /* abaikan */ }
        if (saved && list.some((c) => c.id === saved)) { setCamId(saved); await scanner.setCamera(saved) }
      } catch (e) {
        setCamErr(/Permission|NotAllowed|denied/i.test(String(e)) ? 'Izin kamera ditolak. Aktifkan izin kamera untuk KEDIP di pengaturan HP.' : `Kamera tidak dapat dibuka: ${e?.message || e}`)
      }
    })()
    const vis = () => { if (document.hidden) scanner?.stop(); else scanner?.start().catch(() => {}) }
    document.addEventListener('visibilitychange', vis)
    return () => { cancelled = true; document.removeEventListener('visibilitychange', vis); scanner?.stop(); scanner?.destroy(); scannerRef.current = null }
  }, [tab, canCamera, submit])

  const pilihKamera = async (id) => {
    if (!id || !scannerRef.current) return
    setCamId(id)
    try { localStorage.setItem('kedip_cam_scan', id) } catch { /* abaikan */ }
    try { await scannerRef.current.setCamera(id); setCamErr('') } catch (e) { setCamErr(`Kamera tidak dapat dibuka: ${e?.message || e}`) }
  }
  const onManual = (e) => {
    e.preventDefault()
    const v = manual.trim()
    if (!v) return
    submit(manualMethod, v)
    setManual('')
  }

  const tone = { ok: 'border-emerald-500 bg-emerald-50', dup: 'border-amber-500 bg-amber-50', err: 'border-red-500 bg-red-50', fail: 'border-red-600 bg-red-100' }
  return (
    <div>
      <PageTitle title="Scan Presensi" subtitle={`Mode: ${mode === 'GABUNGAN' ? 'QR Code + RFID' : mode === 'QR' ? 'QR Code' : 'RFID'}`} />
      <div className="mb-3 flex gap-2">
        {canCamera && <button className={tab === 'camera' ? 'btn-primary flex-1' : 'btn-secondary flex-1'} onClick={() => setTab('camera')}><Camera size={18} /> Kamera QR</button>}
        <button className={tab === 'manual' ? 'btn-primary flex-1' : 'btn-secondary flex-1'} onClick={() => setTab('manual')}><Keyboard size={18} /> Ketik / Alat RFID</button>
      </div>

      {tab === 'camera' && canCamera && (
        <>
        {cams.length > 1 && (
          <label className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-700"><SwitchCamera size={18} className="shrink-0" />
            <select className="input !min-h-[40px] flex-1" value={camId} onChange={(e) => pilihKamera(e.target.value)} aria-label="Pilih kamera" data-testid="pilih-kamera">
              {!camId && <option value="">Kamera bawaan</option>}
              {cams.map((c, i) => <option key={c.id} value={c.id}>{c.label || `Kamera ${i + 1}`}</option>)}
            </select>
          </label>
        )}
        <div className="relative overflow-hidden rounded-2xl bg-black">
          <video ref={videoRef} className="aspect-[4/3] w-full object-cover md:aspect-video" playsInline muted />
          {camErr && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900/90 p-6 text-center text-white"><CameraOff size={40} /><p className="text-sm">{camErr}</p></div>}
          {busy && <div className="absolute left-3 top-3 flex items-center gap-2 rounded-full bg-black/60 px-3 py-1 text-sm text-white"><Spinner /> Menyimpan...</div>}
        </div>
        </>
      )}

      {tab === 'manual' && (
        <form onSubmit={onManual} className="card">
          <p className="mb-2 text-sm text-slate-600">Tempelkan kartu pada alat RFID USB (kursor harus berada di kolom ini) atau ketik kode secara manual.</p>
          <div className="mb-2 flex gap-2">
            {mode !== 'RFID' && <button type="button" className={manualMethod === 'QR' ? 'btn-primary flex-1' : 'btn-secondary flex-1'} onClick={() => setManualMethod('QR')}>Kode QR</button>}
            {mode !== 'QR' && <button type="button" className={manualMethod === 'RFID' ? 'btn-primary flex-1' : 'btn-secondary flex-1'} onClick={() => setManualMethod('RFID')}>UID RFID</button>}
          </div>
          <div className="flex gap-2">
            <input autoFocus className="input" value={manual} onChange={(e) => setManual(e.target.value)} placeholder={manualMethod === 'RFID' ? 'UID kartu, contoh 04A1B2C3' : 'Kode QR siswa'} autoCapitalize="none" autoComplete="off" />
            <button className="btn-primary" disabled={busy}><Send size={18} /> Kirim</button>
          </div>
        </form>
      )}

      {result && (
        <div className={cx('mt-3 rounded-2xl border-2 p-4', tone[result.kind])} role="alert" aria-live="assertive">
          <div className="flex items-center gap-3">
            {result.student ? <Avatar path={result.student.photo_path} fileId={result.student.photo_file_id} name={result.student.full_name} size={72} /> : null}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide">
                {result.kind === 'ok' && <><CheckCircle2 className="text-emerald-600" size={20} /> Presensi tersimpan</>}
                {result.kind === 'dup' && <><AlertTriangle className="text-amber-600" size={20} /> Sudah tercatat</>}
                {result.kind === 'err' && <><XCircle className="text-red-600" size={20} /> {result.message}</>}
                {result.kind === 'fail' && <><XCircle className="text-red-700" size={20} /> GAGAL - presensi BELUM tersimpan</>}
              </div>
              {result.student && <div className="truncate text-xl font-extrabold">{result.student.full_name}</div>}
              {result.student && <div className="text-sm text-slate-600">Kelas {result.student.class_name || '-'}</div>}
              {result.kind === 'fail' && <div className="text-sm text-red-800">{result.message} Pindai ulang setelah koneksi pulih.</div>}
              {(result.kind === 'ok' || result.kind === 'dup') && (
                <div className="mt-1 text-sm">Jam {fmtTime(result.check_in, tz)} · <b>{STATUS[result.status]?.label}</b>{result.kind === 'dup' && ' (tidak dicatat ulang)'}</div>
              )}
            </div>
          </div>
        </div>
      )}

      {recent.length > 0 && (
        <div className="card mt-3 !p-0">
          <h2 className="p-3 pb-1 text-sm font-bold">Pemindaian terakhir</h2>
          <ul>
            {recent.map((r, i) => (
              <li key={i} className="flex items-center gap-3 border-t border-slate-100 px-3 py-2 text-sm">
                <Avatar path={r.student?.photo_path} fileId={r.student?.photo_file_id} name={r.student?.full_name} size={32} />
                <span className="min-w-0 flex-1 truncate font-medium">{r.student?.full_name}</span>
                <span className="text-slate-500">{r.student?.class_name}</span>
                <span className="text-slate-500">{fmtTime(r.check_in || r.at, tz)}</span>
                <span className={cx('rounded-full border px-2 text-xs font-semibold', r.kind === 'dup' ? 'border-amber-300 bg-amber-100 text-amber-800' : STATUS[r.status]?.cls)}>{r.kind === 'dup' ? 'Ganda' : STATUS[r.status]?.label}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
