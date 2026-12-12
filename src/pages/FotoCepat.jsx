import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Check, SkipForward, RotateCcw, CloudUpload, AlertTriangle, ChevronDown } from 'lucide-react'
import { supabase, errMsg, driveUpload } from '../lib/supabase'
import { fetchAll, useClasses } from '../lib/hooks'
import { compressImage, cx } from '../lib/utils'
import { loadBitmap, drawCrop, cropToBlob, CROP_W, CROP_H } from '../lib/imageCrop'
import { PageTitle, Loading, ErrorBox, Empty, Field, useToast } from '../components/ui'

// Antrean siswa AKTIF yang belum punya foto, urut: tingkat -> nama kelas -> abjad nama.
// Alur cepat: Ambil foto -> "Simpan & berikutnya" (kamera berikutnya langsung terbuka, unggah berjalan di latar).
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
  const [shot, setShot] = useState(null) // { bmp, zoom, px, py }
  const [jobs, setJobs] = useState([]) // { id, name, status: 'antre'|'unggah'|'ok'|'gagal', error, blob }
  const camRef = useRef(null), cvs = useRef(null)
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
      const raw = blobsRef.current.get(id) // foto disimpan di ref, bukan state, agar tidak bergantung pada waktu render
      if (!raw) continue
      setJob(id, { status: 'unggah', error: null })
      try {
        const { blob } = await compressImage(raw)
        await driveUpload('FOTO_SISWA', id, blob)
        blobsRef.current.delete(id); setJob(id, { status: 'ok' })
      } catch (e) { setJob(id, { status: 'gagal', error: errMsg(e) }) }
    }
    runningRef.current = false
  }, [])
  const enqueue = (id, name, blob) => {
    blobsRef.current.set(id, blob)
    setJobs((js) => [{ id, name, status: 'antre' }, ...js.filter((j) => j.id !== id)])
    queueRef.current.push(id); setTimeout(pump, 0)
  }
  const retry = (id) => { setJob(id, { status: 'antre', error: null }); queueRef.current.push(id); setTimeout(pump, 0) }

  // Gambar pratinjau potongan
  useEffect(() => { if (shot && cvs.current) drawCrop(cvs.current, shot.bmp, shot.zoom, shot.px, shot.py) }, [shot])

  const onPick = async (file) => {
    if (!file) return
    if (!/^image\//.test(file.type)) return toast.error('Berkas harus berupa gambar.')
    try { setShot({ bmp: await loadBitmap(file), zoom: 1, px: 0, py: 0 }) }
    catch { toast.error('Gambar tidak dapat dibaca. Ambil ulang.') }
  }
  // Satu ketukan: simpan foto ini di latar, maju ke siswa berikutnya, dan LANGSUNG buka kamera lagi
  // (camRef.current.click() harus dipanggil sinkron di dalam handler ketukan agar tidak diblokir browser).
  const saveNext = (openCamera) => {
    if (!shot || !cur) return
    const s = cur, sh = shot
    if (openCamera && queue.length > 1) camRef.current?.click()
    setShot(null); setPos(idx) // siswa ini keluar dari antrean; indeks sama = siswa berikutnya
    cropToBlob(sh.bmp, sh.zoom, sh.px, sh.py).then((blob) => enqueue(s.id, s.full_name, blob))
      .catch((e) => toast.error('Gagal memproses foto: ' + errMsg(e)))
  }
  const skip = () => { setShot(null); setPos(queue.length > 1 ? (idx + 1) % queue.length : 0) }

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
              <canvas ref={cvs} className="mx-auto block max-w-full rounded-xl border border-brand-200 bg-white" style={{ width: CROP_W, height: 'auto', aspectRatio: `${CROP_W}/${CROP_H}` }} />
              <details className="rounded-xl border border-brand-100 px-3 py-2 text-sm">
                <summary className="flex cursor-pointer items-center gap-1 font-semibold text-brand-800"><ChevronDown size={16} /> Sesuaikan potongan</summary>
                <label className="mt-2 block text-xs font-semibold text-slate-600">Perbesar
                  <input type="range" min="1" max="3" step="0.05" value={shot.zoom} className="w-full" onChange={(e) => setShot({ ...shot, zoom: +e.target.value })} /></label>
                <label className="block text-xs font-semibold text-slate-600">Geser kiri-kanan
                  <input type="range" min="-1" max="1" step="0.02" value={shot.px} className="w-full" onChange={(e) => setShot({ ...shot, px: +e.target.value })} /></label>
                <label className="block text-xs font-semibold text-slate-600">Geser atas-bawah
                  <input type="range" min="-1" max="1" step="0.02" value={shot.py} className="w-full" onChange={(e) => setShot({ ...shot, py: +e.target.value })} /></label>
              </details>
              <div className="flex flex-wrap gap-2">
                <button className="btn-primary flex-1" onClick={() => saveNext(true)}><Check size={18} /> {queue.length > 1 ? 'Simpan & foto berikutnya' : 'Simpan'}</button>
                <button className="btn-secondary" onClick={() => saveNext(false)}>Simpan saja</button>
                <button className="btn-secondary" onClick={() => { setShot(null); camRef.current?.click() }}><RotateCcw size={18} /> Ulangi</button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button className="btn-primary flex-1 !py-4 text-base" onClick={() => camRef.current?.click()}><Camera size={22} /> Ambil foto</button>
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
                  <span className="block truncate text-xs text-slate-500">{j.status === 'ok' ? 'Tersimpan di Drive' : j.status === 'gagal' ? j.error : j.status === 'unggah' ? 'Mengunggah…' : 'Menunggu giliran'}</span></span>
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
