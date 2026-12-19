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

  useEffect(() => {
    let dead = false
    setReady(false)
    stream.current?.getTracks().forEach((t) => t.stop())
    navigator.mediaDevices.getUserMedia({ video: { facingMode: facing, width: { ideal: 1920 }, height: { ideal: 1440 } }, audio: false })
      .then((s) => {
        if (dead) { s.getTracks().forEach((t) => t.stop()); return }
        stream.current = s
        if (vid.current) { vid.current.srcObject = s; vid.current.play?.().catch(() => {}) }
      })
      .catch((e) => onError?.(e))
    return () => { dead = true; stream.current?.getTracks().forEach((t) => t.stop()) }
  }, [facing]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => stream.current?.getTracks().forEach((t) => t.stop()), [])

  const shoot = () => {
    const v = vid.current
    if (!v || !v.videoWidth) return
    const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight
    const g = c.getContext('2d')
    if (facing === 'user') { g.translate(c.width, 0); g.scale(-1, 1) } // pratinjau cermin -> hasil tidak terbalik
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
      <video ref={vid} playsInline muted onLoadedMetadata={() => setReady(true)} className="max-h-[70vh] w-full max-w-xl rounded-xl bg-black object-contain" style={facing === 'user' ? { transform: 'scaleX(-1)' } : undefined} />
      </div>
      <div className="flex items-center gap-3">
        <button type="button" className="btn-primary !px-6 !py-3" disabled={!ready} onClick={shoot} data-testid="kamera-ambil"><Camera size={20} /> Ambil foto</button>
        <button type="button" className="btn-secondary" onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))} aria-label="Ganti kamera"><SwitchCamera size={18} /></button>
        <button type="button" className="btn-secondary" onClick={onClose} aria-label="Tutup kamera"><X size={18} /> Tutup</button>
      </div>
    </div>
  )
}
