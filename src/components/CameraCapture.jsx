import { useEffect, useRef, useState } from 'react'
import { Camera, SwitchCamera, X } from 'lucide-react'

// Kamera langsung di peramban (laptop/tablet/HP) lewat getUserMedia. Bila kamera tidak tersedia atau izin ditolak,
// pemanggil diberi onError agar jatuh ke pemilih file biasa. Aliran kamera selalu dihentikan saat ditutup.
export const nativeCameraPreferred = () => {
  try { return window.matchMedia('(pointer: coarse)').matches } catch { return false }
}
export const hasWebcam = () => !!navigator.mediaDevices?.getUserMedia

export default function CameraCapture({ onCapture, onClose, onError, continuous = false, title = '' }) {
  const vid = useRef(null), stream = useRef(null)
  const [facing, setFacing] = useState('user')
  const [ready, setReady] = useState(false)
  const [flash, setFlash] = useState(false)
  const [devs, setDevs] = useState([])
  const [devId, setDevId] = useState(() => { try { return localStorage.getItem('kedip_cam_foto') || '' } catch { return '' } })

  useEffect(() => {
    let dead = false
    setReady(false)
    stream.current?.getTracks().forEach((t) => t.stop())
    const size = { width: { ideal: 1920 }, height: { ideal: 1440 } }
    const open = (c) => navigator.mediaDevices.getUserMedia({ video: c, audio: false })
    // Kamera pilihan pengguna (mis. webcam USB di laptop); bila sudah tidak ada, kembali ke kamera bawaan.
    ;(devId ? open({ deviceId: { exact: devId }, ...size }).catch(() => { setDevId(''); return open({ facingMode: facing, ...size }) }) : open({ facingMode: facing, ...size }))
      .then(async (s) => {
        if (dead) { s.getTracks().forEach((t) => t.stop()); return }
        stream.current = s
        try { const all = await navigator.mediaDevices.enumerateDevices(); if (!dead) setDevs(all.filter((d) => d.kind === 'videoinput')) } catch { /* abaikan */ }
        if (vid.current) { vid.current.srcObject = s; vid.current.play?.().catch(() => {}) }
      })
      .catch((e) => onError?.(e))
    return () => { dead = true; stream.current?.getTracks().forEach((t) => t.stop()) }
  }, [facing, devId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), [])

  const pilih = (id) => { setDevId(id); try { localStorage.setItem('kedip_cam_foto', id) } catch { /* abaikan */ } }
  const aktifId = devId || stream.current?.getVideoTracks?.()[0]?.getSettings?.().deviceId || ''
  const shoot = () => {
    const v = vid.current
    if (!v || !v.videoWidth) return
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight
    const g = c.getContext('2d')
    if (facing === 'user' && !devId) { g.translate(c.width, 0); g.scale(-1, 1) } // pratinjau cermin -> hasil tidak terbalik
    g.drawImage(v, 0, 0)
    c.toBlob((b) => {
      if (!b) return
      if (continuous) { setFlash(true); setTimeout(() => setFlash(false), 160) } // kamera tetap menyala untuk siswa berikutnya
      else stream.current?.getTracks().forEach((t) => t.stop())
      onCapture(new File([b], 'kamera.jpg', { type: 'image/jpeg' }))
    }, 'image/jpeg', 0.92)
  }

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-black/85 p-3" role="dialog" aria-label="Kamera" data-testid="kamera-modal">
      {title && <div className="text-center text-white"><div className="text-xs font-semibold uppercase tracking-wide opacity-70">Memotret</div><div className="text-xl font-bold" data-testid="kamera-nama">{title}</div></div>}
      <div className="relative w-full max-w-xl">
      {flash && <div className="pointer-events-none absolute inset-0 z-10 rounded-xl bg-white/70" />}
      <video ref={vid} playsInline muted onLoadedMetadata={() => setReady(true)} className="max-h-[70vh] w-full max-w-xl rounded-xl bg-black object-contain" style={facing === 'user' && !devId ? { transform: 'scaleX(-1)' } : undefined} />
      </div>
      {devs.length > 1 && (
        <select className="input max-w-xl !min-h-[40px]" value={aktifId} onChange={(e) => pilih(e.target.value)} aria-label="Pilih kamera" data-testid="kamera-pilih">
          {devs.map((d, i) => <option key={d.deviceId} value={d.deviceId}>{d.label || `Kamera ${i + 1}`}</option>)}
        </select>
      )}
      <div className="flex items-center gap-3">
        <button type="button" className="btn-primary !px-6 !py-3" disabled={!ready} onClick={shoot} data-testid="kamera-ambil"><Camera size={20} /> Ambil foto</button>
        <button type="button" className="btn-secondary" onClick={() => { setDevId(''); setFacing((f) => (f === 'user' ? 'environment' : 'user')) }} aria-label="Ganti kamera"><SwitchCamera size={18} /></button>
        <button type="button" className="btn-secondary" onClick={onClose} aria-label="Tutup kamera"><X size={18} /> Tutup</button>
      </div>
    </div>
  )
}
