import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ChevronDown, Loader2 } from 'lucide-react'
import { analyze, render, encode } from '../lib/pasfoto'
import { cx } from '../lib/utils'

// Pengolahan pasfoto otomatis + pratinjau. Dipakai di Foto Cepat dan formulir Siswa (bukan menu baru).
// Masukan: raw (File/Blob foto dari kamera/galeri). Keluaran: onResult(pack|null); pack = { original, red, png, mode, ... }.
// Pengguna selalu melihat pratinjau sebelum menyimpan; geser/zoom merender ulang tanpa deteksi ulang.
const CHECK = { backgroundImage: 'linear-gradient(45deg,#d9dee5 25%,transparent 25%),linear-gradient(-45deg,#d9dee5 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#d9dee5 75%),linear-gradient(-45deg,transparent 75%,#d9dee5 75%)', backgroundSize: '16px 16px', backgroundPosition: '0 0,0 8px,8px -8px,-8px 0', backgroundColor: '#fff' }

export default function PasfotoPanel({ raw, onResult, onAnalyzed }) {
  const [status, setStatus] = useState('Membaca foto…')
  const [busy, setBusy] = useState(true)
  const [err, setErr] = useState('')
  const [view, setView] = useState('red') // 'red' | 'png' | 'asli'
  const [adj, setAdj] = useState({ zoom: 1, dx: 0, dy: 0 })
  const [info, setInfo] = useState({ warnings: [], mode: 'full', faceFound: false })
  const [okAnyway, setOkAnyway] = useState(false) // pengguna menyetujui hasil yang tidak terverifikasi (wajah tak terdeteksi/background gagal)
  const packRef = useRef(null)
  const anRef = useRef(null), rdRef = useRef(null), cvs = useRef(null), seq = useRef(0)

  const run = async (a) => {
    const my = ++seq.current
    setBusy(true); setErr(''); onResult?.(null)
    try {
      setStatus('Menghapus background…')
      const rd = await render(anRef.current, a)
      if (my !== seq.current) return
      rdRef.current = rd
      setStatus('Menyiapkan hasil…')
      const pack = await encode(anRef.current, rd)
      if (my !== seq.current) return
      packRef.current = pack; setOkAnyway(false)
      setInfo({ warnings: rd.warnings, mode: rd.mode, faceFound: !!anRef.current.face })
      // hasil yang andal langsung dapat disimpan; yang meragukan menunggu persetujuan eksplisit pengguna
      onResult?.(pack.faceFound && pack.mode === 'full' ? pack : null)
    } catch (e) { if (my === seq.current) { setErr('Gagal mengolah foto: ' + (e?.message || e)); onResult?.(null) } }
    finally { if (my === seq.current) setBusy(false) }
  }

  // foto baru -> analisis (baca, deteksi wajah) lalu render pertama
  useEffect(() => {
    let alive = true
    anRef.current = null; rdRef.current = null; packRef.current = null; setOkAnyway(false); setAdj({ zoom: 1, dx: 0, dy: 0 }); setView('red'); setBusy(true); setErr(''); onResult?.(null)
    if (!raw) return undefined
    ;(async () => {
      try {
        setStatus('Mendeteksi wajah…')
        const an = await analyze(raw)
        if (!alive) return
        anRef.current = an; onAnalyzed?.(an)
        await run({ zoom: 1, dx: 0, dy: 0 })
      } catch (e) { if (alive) { setErr('Gambar tidak dapat dibaca. Ambil ulang. ' + (e?.message || '')); setBusy(false) } }
    })()
    return () => { alive = false; seq.current++ }
  }, [raw]) // eslint-disable-line react-hooks/exhaustive-deps

  // gambar pratinjau sesuai tab
  useEffect(() => {
    const c = cvs.current, rd = rdRef.current, an = anRef.current
    if (!c || !rd || busy) return
    const src = view === 'png' ? (rd.pngCanvas || rd.redCanvas) : view === 'asli' ? an.src : rd.redCanvas
    c.width = src.width; c.height = src.height
    c.getContext('2d').drawImage(src, 0, 0)
  }, [view, busy, info])

  // penyesuaian manual: render ulang setelah jeda singkat
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return undefined }
    if (!anRef.current) return undefined
    const t = setTimeout(() => run(adj), 450)
    return () => clearTimeout(t)
  }, [adj]) // eslint-disable-line react-hooks/exhaustive-deps

  const tab = (k, label) => <button type="button" onClick={() => setView(k)} className={cx('rounded-lg px-3 py-1.5 text-xs font-semibold', view === k ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-800')} data-testid={`tab-${k}`}>{label}</button>

  return (
    <div className="space-y-3" data-testid="pasfoto-panel">
      <div className="flex flex-wrap gap-2">{tab('red', 'Latar merah')}{tab('png', 'PNG transparan')}{tab('asli', 'Foto asli')}</div>
      <div className="relative mx-auto w-full max-w-[300px]">
        <canvas ref={cvs} className="block w-full rounded-xl border border-brand-200" style={{ aspectRatio: '3/4', ...(view === 'png' ? CHECK : { background: '#fff' }) }} data-testid="pasfoto-canvas" />
        {busy && <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-xl bg-white/80 text-sm font-semibold text-brand-800"><Loader2 className="animate-spin" size={28} />{status}<span className="px-4 text-center text-xs font-normal text-slate-500">Pertama kali bisa lebih lama karena model dimuat.</span></div>}
      </div>
      {err && <p className="text-sm font-semibold text-red-700" role="alert">{err}</p>}
      {!busy && info.warnings.map((w, i) => <p key={i} className="flex items-start gap-1.5 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900" role="status"><AlertTriangle size={16} className="mt-0.5 shrink-0" />{w}</p>)}
      {!busy && !err && (!info.faceFound || info.mode !== 'full') && (
        <label className="flex items-start gap-2 rounded-lg border border-amber-300 px-3 py-2 text-sm font-semibold text-amber-900"><input type="checkbox" className="mt-1" checked={okAnyway} data-testid="setuju-tetap"
          onChange={(e) => { setOkAnyway(e.target.checked); onResult?.(e.target.checked ? packRef.current : null) }} />Saya sudah memeriksa pratinjau dan tetap ingin menyimpan hasil ini.</label>)}
      {!busy && info.mode === 'crop' && <p className="text-xs text-slate-600">Background tidak dapat diganti; yang disimpan hanya hasil potongan 3:4 dan foto asli. Ambil ulang bila perlu.</p>}
      <details className="rounded-xl border border-brand-100 px-3 py-2 text-sm">
        <summary className="flex cursor-pointer items-center gap-1 font-semibold text-brand-800"><ChevronDown size={16} /> Sesuaikan potongan</summary>
        <label className="mt-2 block text-xs font-semibold text-slate-600">Perbesar
          <input type="range" min="0.7" max="2" step="0.05" value={adj.zoom} className="w-full" onChange={(e) => setAdj({ ...adj, zoom: +e.target.value })} /></label>
        <label className="block text-xs font-semibold text-slate-600">Geser kiri-kanan
          <input type="range" min="-1" max="1" step="0.05" value={adj.dx} className="w-full" onChange={(e) => setAdj({ ...adj, dx: +e.target.value })} /></label>
        <label className="block text-xs font-semibold text-slate-600">Geser atas-bawah
          <input type="range" min="-1" max="1" step="0.05" value={adj.dy} className="w-full" onChange={(e) => setAdj({ ...adj, dy: +e.target.value })} /></label>
      </details>
    </div>
  )
}
