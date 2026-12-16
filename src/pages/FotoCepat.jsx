import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Check, SkipForward, RotateCcw, CloudUpload, AlertTriangle, Image as ImageIcon } from 'lucide-react'
import { supabase, errMsg, driveUpload } from '../lib/supabase'
import { fetchAll, useClasses } from '../lib/hooks'
import { cx } from '../lib/utils'
import { savePasfoto } from '../lib/pasfoto'
import PasfotoPanel from '../components/PasfotoPanel'
import CameraCapture, { nativeCameraPreferred, hasWebcam } from '../components/CameraCapture'
import { PageTitle, Loading, ErrorBox, Empty, Field, useToast } from '../components/ui'

// Antrean siswa AKTIF yang belum punya foto, urut: tingkat -> nama kelas -> abjad nama.
// Alur cepat: Ambil foto -> otomatis: deteksi wajah, crop 3:4, latar merah + PNG transparan -> pratinjau -> "Simpan & berikutnya"
// (kamera berikutnya langsung terbuka, unggah 3 berkas berjalan di latar). Foto dari galeri juga didukung.
const byQueue = (a, b) =>
  (a.kedip_classes?.grade ?? 99) - (b.kedip_classes?.grade ?? 99) ||
  String(a.kedip_classes?.name ?? '~').localeCompare(String(b.kedip_classes?.name ?? '~'), 'id') ||
  String(a.full_name).localeCompare(String(b.full_name), 'id', { sensitivity: 'base' })

export default function FotoCepat() {
  const toast = useToast()
  const { classes } = useClasses()
  const [list, setList] = useState(null)
  const [error, setError] = useState(null)
  const [cls, setCls] = useState('')
  const [skipped, setSkipped] = useState([]) // id yang dilewati (tetap di antrean, di urutan semula)
  const [pos, setPos] = useState(0)
  const [shot, setShot] = useState(null) // { raw: File } foto yang sedang diolah
  const [pack, setPack] = useState(null) // hasil olah siap simpan { original, red, png, ... }
  const [cam, setCam] = useState(false) // kamera langsung (laptop/tablet)
  const [jobs, setJobs] = useState([]) // { id, name, status: 'antre'|'unggah'|'ok'|'gagal', error, blob }
  const camRef = useRef(null), galRef = useRef(null)
  const queueRef = useRef([]), runningRef = useRef(false), jobsRef = useRef([]), blobsRef = useRef(new Map())
  jobsRef.current = jobs

  const load = useCallback(async () => {
    setError(null)
    try {
      const rows = await fetchAll(() => supabase.from('kedip_students').select('id, full_name, nisn, class_id, kedip_classes(name, grade)')
        .eq('status', 'AKTIF').is('photo_file_id', null).is('photo_path', null).order('full_name'))
      setList(rows.sort(byQueue))
    } catch (e) { setError(errMsg(e)) }
  }, [])
  useEffect(() => { load() }, [load])

  // Antrean tampil = belum difoto/diunggah (yang sedang diunggah atau sudah tersimpan keluar dari antrean)
  const doneIds = useMemo(() => new Set(jobs.filter((j) => j.status !== 'gagal').map((j) => j.id)), [jobs])
  const queue = useMemo(() => (list || []).filter((s) => (!cls || s.class_id === cls) && !doneIds.has(s.id)), [list, cls, doneIds])
  const idx = Math.min(pos, Math.max(0, queue.length - 1))
  const cur = queue[idx]

  // Peringatan bila meninggalkan halaman saat unggahan belum selesai
  useEffect(() => {
    const h = (e) => { if (jobsRef.current.some((j) => j.status === 'antre' || j.status === 'unggah')) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h)
  }, [])

  const setJob = (id, patch) => setJobs((js) => js.map((j) => (j.id === id ? { ...j, ...patch } : j)))
  const pump = useCallback(async () => {
    if (runningRef.current) return
    runningRef.current = true
    while (queueRef.current.length) {
      const id = queueRef.current.shift()
      const item = blobsRef.current.get(id) // hasil olah disimpan di ref, bukan state, agar tidak bergantung pada waktu render
      if (!item) continue
      setJob(id, { status: 'unggah', error: null })
      try {
        await savePasfoto(item.studentId, item.pack, driveUpload) // ID siswa terikat di item, bukan dari state layar
        blobsRef.current.delete(id); setJob(id, { status: 'ok' })
      } catch (e) { setJob(id, { status: 'gagal', error: errMsg(e) }) }
    }
    runningRef.current = false
  }, [])
  const enqueue = (id, name, pack) => {
    blobsRef.current.set(id, { studentId: id, pack })
    setJobs((js) => [{ id, name, status: 'antre' }, ...js.filter((j) => j.id !== id)])
    queueRef.current.push(id); setTimeout(pump, 0)
  }
  const retry = (id) => { setJob(id, { status: 'antre', error: null }); queueRef.current.push(id); setTimeout(pump, 0) }

  const onPick = async (file) => {
    if (!file) return
    if (!/^image\//.test(file.type)) return toast.error('Berkas harus berupa gambar.')
    if (file.size > 25 * 1024 * 1024) return toast.error('Foto terlalu besar (maks 25 MB).')
    setPack(null); setShot({ raw: file })
  }
  // Ketuk "Ambil foto": HP/tablet layar sentuh memakai kamera bawaan; laptop memakai kamera langsung di peramban.
  const openCamera = () => { if (nativeCameraPreferred() || !hasWebcam()) camRef.current?.click(); else setCam(true) }
  // Satu ketukan: simpan foto ini di latar, maju ke siswa berikutnya, dan LANGSUNG buka kamera lagi
  // (camRef.current.click() harus dipanggil sinkron di dalam handler ketukan agar tidak diblokir browser).
  const saveNext = (openCam) => {
    if (!shot || !cur || !pack) return
    const s = cur, pk = pack
    if (openCam && queue.length > 1) openCamera()
    setShot(null); setPack(null); setPos(idx) // siswa ini keluar dari antrean; indeks sama = siswa berikutnya
    enqueue(s.id, s.full_name, pk)
  }
  const skip = () => { setShot(null); setPack(null); setPos(queue.length > 1 ? (idx + 1) % queue.length : 0) }

  if (error) return <ErrorBox error={error} />
  if (!list) return <Loading />
  const pending = jobs.filter((j) => j.status === 'antre' || j.status === 'unggah').length
  const okCount = jobs.filter((j) => j.status === 'ok').length
  const failed = jobs.filter((j) => j.status === 'gagal')

  return (
    <div>
      <PageTitle title="Foto Cepat" subtitle="Siswa yang belum punya foto, urut kelas lalu abjad. Satu ketukan per siswa." />
      <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden" data-testid="kamera-cepat"
        onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = '' }} />
      <input ref={galRef} type="file" accept="image/*" className="hidden" data-testid="galeri-cepat"
        onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = '' }} />
      {cam && <CameraCapture onCapture={(f) => { setCam(false); onPick(f) }} onClose={() => setCam(false)} onError={() => { setCam(false); toast.error('Kamera tidak dapat dibuka. Pilih foto dari galeri atau izinkan akses kamera.'); camRef.current?.click() }} />}

      <div className="card mb-3">
        <Field label="Kelas">
          <select className="input" value={cls} onChange={(e) => { setCls(e.target.value); setPos(0); setShot(null) }}>
            <option value="">Semua kelas (berurutan)</option>
            {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
          <span>Belum berfoto: <b>{queue.length}</b></span>
          <span>Tersimpan: <b className="text-green-700">{okCount}</b></span>
          {pending > 0 && <span className="text-brand-700">Mengunggah: <b>{pending}</b></span>}
          {failed.length > 0 && <span className="text-red-700">Gagal: <b>{failed.length}</b></span>}
        </div>
      </div>

      {!cur ? (
        <div className="card"><Empty>{list.length === 0 ? 'Semua siswa aktif sudah memiliki foto.' : 'Tidak ada siswa tanpa foto di pilihan ini.'}</Empty></div>
      ) : (
        <div className="card space-y-3">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">Kelas {cur.kedip_classes?.name ?? '-'} · {idx + 1} dari {queue.length}</div>
            <div className="text-xl font-bold text-slate-900" data-testid="nama-siswa">{cur.full_name}</div>
            <div className="text-sm text-slate-500">NISN {cur.nisn || '-'}</div>
          </div>

          {shot ? (
            <div className="space-y-3">
              <PasfotoPanel raw={shot.raw} onResult={setPack} />
              <div className="flex flex-wrap gap-2">
                <button className="btn-primary flex-1" disabled={!pack} onClick={() => saveNext(true)}><Check size={18} /> {queue.length > 1 ? 'Simpan & foto berikutnya' : 'Simpan'}</button>
                <button className="btn-secondary" disabled={!pack} onClick={() => saveNext(false)}>Simpan saja</button>
                <button className="btn-secondary" onClick={() => { setShot(null); setPack(null); openCamera() }}><RotateCcw size={18} /> Ulangi</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary flex-1 !py-4 text-base" onClick={openCamera}><Camera size={22} /> Ambil foto</button>
              <button className="btn-secondary" onClick={() => galRef.current?.click()}><ImageIcon size={18} /> Dari galeri</button>
              <button className="btn-secondary" onClick={skip} disabled={queue.length < 2}><SkipForward size={18} /> Lewati</button>
            </div>
          )}
        </div>
      )}

      {jobs.length > 0 && (
        <div className="card mt-3">
          <h2 className="mb-2 font-bold">Status unggahan</h2>
          <ul className="divide-y divide-brand-100">
            {jobs.slice(0, 30).map((j) => (
              <li key={j.id} className="flex items-center gap-2 py-2 text-sm">
                <span className={cx('shrink-0', j.status === 'ok' ? 'text-green-600' : j.status === 'gagal' ? 'text-red-600' : 'text-brand-600')}>
                  {j.status === 'ok' ? <Check size={18} /> : j.status === 'gagal' ? <AlertTriangle size={18} /> : <CloudUpload size={18} />}
                </span>
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{j.name}</span>
                  <span className="block truncate text-xs text-slate-500">{j.status === 'ok' ? 'Tersimpan di Drive (asli, merah, PNG)' : j.status === 'gagal' ? j.error : j.status === 'unggah' ? 'Mengunggah…' : 'Menunggu giliran'}</span></span>
                {j.status === 'gagal' && blobsRef.current.has(j.id) && <button className="btn-secondary !px-3 !py-1.5" onClick={() => retry(j.id)}>Ulangi</button>}
              </li>
            ))}
          </ul>
          {pending === 0 && okCount > 0 && <button className="btn-secondary mt-3" onClick={load}>Segarkan daftar</button>}
        </div>
      )}
    </div>
  )
}
