import { useEffect, useRef, useState } from 'react'
import { Camera, Image as ImageIcon, RotateCcw, Trash2, Check } from 'lucide-react'
import PasfotoPanel from './PasfotoPanel'
import CameraCapture, { nativeCameraPreferred, hasWebcam } from './CameraCapture'
import { packAsFile } from '../lib/pasfoto'

// Ambil foto dari kamera HP atau galeri, pratinjau, potong (rasio 3:4), lalu keluarkan File.
// Kompresi akhir dilakukan pemanggil (compressImage). Kamera memakai atribut capture (Chrome Android);
// bila tidak didukung, perangkat membuka pemilih file biasa, jadi galeri selalu tersedia.
const W = 300, H = 400, OUT_W = 720, OUT_H = 960

// pasfoto: bila true, foto diolah otomatis (deteksi wajah, crop 3:4, latar merah + PNG transparan) dan onChange menerima
// File latar merah dengan properti .pasfoto (berisi asli/merah/PNG). Tanpa pasfoto perilaku lama (potong manual) tetap.
export default function PhotoPicker({ value, onChange, onPending, source = null, disabled, pasfoto = false }) {
  const camRef = useRef(null), galRef = useRef(null), cvs = useRef(null)
  const [src, setSrc] = useState(null) // ImageBitmap yang sedang dipotong
  const [zoom, setZoom] = useState(1), [px, setPx] = useState(0), [py, setPy] = useState(0)
  const prevRef = useRef(null)
  const [err, setErr] = useState('')
  const [preview, setPreview] = useState(null)
  const [raw, setRaw] = useState(null), [pack, setPack] = useState(null), [cam, setCam] = useState(false)

  useEffect(() => {
    if (!value) { setPreview(null); return }
    const u = URL.createObjectURL(value); setPreview(u)
    return () => URL.revokeObjectURL(u)
  }, [value])

  const draw = (bmp, z, x, y, w = W, h = H, c = cvs.current) => {
    if (!c || !bmp) return
    c.width = w; c.height = h
    const base = Math.max(w / bmp.width, h / bmp.height) * z
    const dw = bmp.width * base, dh = bmp.height * base
    const ox = (w - dw) / 2 + x * (dw - w) / 2, oy = (h - dh) / 2 + y * (dh - h) / 2
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(bmp, ox, oy, dw, dh)
  }
  useEffect(() => { if (src) draw(src, zoom, px, py) }, [src, zoom, px, py])

  const pick = async (f) => {
    setErr('')
    if (!f) return
    if (!/^image\//.test(f.type)) return setErr('Berkas harus berupa gambar.')
    if (f.size > 25 * 1024 * 1024) return setErr('Foto terlalu besar (maks 25 MB).')
    prevRef.current = value
    if (pasfoto) { setPack(null); setRaw(f); return }
    try { const b = await createImageBitmap(f); setZoom(1); setPx(0); setPy(0); setSrc(b) }
    catch { setErr('Gambar tidak dapat dibaca. Coba foto lain.') }
  }
  // Foto langsung dianggap terpilih begitu dipotong/digeser (tidak perlu menekan "Gunakan foto" agar terunggah)
  const commit = (bmp, z, x, y) => {
    const c = document.createElement('canvas')
    draw(bmp, z, x, y, OUT_W, OUT_H, c) // render ulang resolusi penuh
    c.toBlob((b) => {
      if (!b) return setErr('Gagal memproses foto.')
      onChange(new File([b], 'foto.jpg', { type: 'image/jpeg' }))
    }, 'image/jpeg', 0.9)
  }
  useEffect(() => {
    if (!src) return
    const t = setTimeout(() => commit(src, zoom, px, py), 150)
    return () => clearTimeout(t)
  }, [src, zoom, px, py])
  // Foto sumber dari luar (mis. foto tersimpan yang mau diolah): diperlakukan seperti foto yang baru dipilih
  useEffect(() => { if (source) pick(source) }, [source]) // eslint-disable-line react-hooks/exhaustive-deps
  // Mode pasfoto: hasil olahan langsung menjadi foto terpilih begitu siap (tanpa harus menekan "Gunakan foto"),
  // sama seperti mode potong manual. Selama belum siap/belum disetujui, pilihan sebelumnya yang berlaku.
  useEffect(() => {
    if (!pasfoto || !raw) return
    onChange(pack ? packAsFile(pack) : (prevRef.current ?? null))
  }, [pack, raw, pasfoto]) // eslint-disable-line react-hooks/exhaustive-deps
  // Beri tahu pemanggil bila foto belum siap, agar tombol Simpan tidak menyimpan data tanpa foto secara diam-diam
  useEffect(() => { onPending?.(!!(pasfoto && raw && !pack)) }, [pasfoto, raw, pack]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onPending?.(false), []) // eslint-disable-line react-hooks/exhaustive-deps
  const use = () => { if (pasfoto) { if (pack) onChange(packAsFile(pack)); setRaw(null); return } commit(src, zoom, px, py); setSrc(null) }
  const cancel = () => { setSrc(null); setRaw(null); onChange(prevRef.current ?? null) } // batal = kembali ke pilihan sebelumnya
  const reset = () => { onChange(null); setSrc(null); setRaw(null); setErr('') }
  const openCamera = () => { if (!pasfoto || nativeCameraPreferred() || !hasWebcam()) camRef.current?.click(); else setCam(true) }

  return (
    <div className="space-y-2">
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" data-testid="foto-kamera" disabled={disabled} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={galRef} type="file" accept="image/*" className="hidden" data-testid="foto-galeri" disabled={disabled} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} />
      {cam && <CameraCapture onCapture={(f) => { setCam(false); pick(f) }} onClose={() => setCam(false)} onError={() => { setCam(false); setErr('Kamera tidak dapat dibuka. Pilih foto dari galeri atau izinkan akses kamera.') }} />}
      {pasfoto && raw ? (
        <div className="space-y-2">
          <PasfotoPanel raw={raw} onResult={setPack} />
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" disabled={!pack} onClick={use} data-testid="gunakan-pasfoto"><Check size={18} /> Foto sudah dipakai, tutup</button>
            <button type="button" className="btn-secondary" onClick={cancel}>Batal</button>
          </div>
          {pack && <p className="text-xs font-semibold text-emerald-700">Foto ini akan ikut tersimpan saat Anda menekan Simpan.</p>}
        </div>
      ) : src ? (
        <div className="space-y-2">
          <canvas ref={cvs} className="mx-auto block max-w-full rounded-xl border border-brand-200 bg-white" style={{ width: W, height: 'auto', aspectRatio: `${W}/${H}` }} />
          <label className="block text-xs font-semibold text-slate-600">Perbesar
            <input type="range" min="1" max="3" step="0.05" value={zoom} onChange={(e) => setZoom(+e.target.value)} className="w-full" /></label>
          <label className="block text-xs font-semibold text-slate-600">Geser kiri-kanan
            <input type="range" min="-1" max="1" step="0.02" value={px} onChange={(e) => setPx(+e.target.value)} className="w-full" /></label>
          <label className="block text-xs font-semibold text-slate-600">Geser atas-bawah
            <input type="range" min="-1" max="1" step="0.02" value={py} onChange={(e) => setPy(+e.target.value)} className="w-full" /></label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-primary" onClick={use}><Check size={18} /> Gunakan foto</button>
            <button type="button" className="btn-secondary" onClick={cancel}>Batal</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {preview && <img src={preview} alt="Pratinjau foto" className="h-28 w-[84px] rounded-lg border border-brand-200 object-cover" />}
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-secondary" disabled={disabled} onClick={openCamera}>{preview ? <RotateCcw size={18} /> : <Camera size={18} />} {preview ? 'Ambil ulang' : 'Ambil foto'}</button>
            <button type="button" className="btn-secondary" disabled={disabled} onClick={() => galRef.current?.click()}><ImageIcon size={18} /> Pilih dari galeri</button>
            {preview && <button type="button" className="btn-secondary" disabled={disabled} onClick={reset}><Trash2 size={18} /> Hapus pilihan</button>}
          </div>
        </div>
      )}
      {err && <p className="text-sm font-semibold text-red-700" role="alert">{err}</p>}
    </div>
  )
}
