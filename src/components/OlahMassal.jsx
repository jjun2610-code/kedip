import { useCallback, useEffect, useRef, useState } from 'react'
import { Wand2, Check, AlertTriangle, Square, Eye } from 'lucide-react'
import { supabase, errMsg, driveUpload, driveFileAsFile } from '../lib/supabase'
import { fetchAll } from '../lib/hooks'
import { analyze, render, encode, savePasfoto, needsProcessing } from '../lib/pasfoto'
import { cx } from '../lib/utils'

// Pengolahan massal: semua siswa aktif yang fotonya masih asli dari kamera (belum latar merah + PNG) diolah satu per satu
// di perangkat ini. Hasil HANYA disimpan bila wajah terdeteksi (satu wajah) dan pemisahan latar berhasil; selain itu
// siswa ditandai "perlu dicek" dan fotonya tidak diubah (olah manual lewat Data Siswa -> Edit -> Olah foto).
const free = (...cs) => { for (const c of cs) if (c && 'width' in c) { try { c.width = 0; c.height = 0 } catch { /* abaikan */ } } }

export default function OlahMassal() {
  const [todo, setTodo] = useState(null) // [{ studentId, asliId, name }]
  const [err, setErr] = useState(null)
  const [state, setState] = useState({}) // studentId -> { s: 'antre'|'olah'|'ok'|'cek'|'gagal', msg }
  const [running, setRunning] = useState(false)
  const stopRef = useRef(false), runRef = useRef(false)

  const load = useCallback(async () => {
    setErr(null)
    try {
      const rows = await fetchAll(() => supabase.from('kedip_files').select('id, owner_id, kind, created_at, deleted_at')
        .in('kind', ['FOTO_SISWA_ASLI', 'FOTO_SISWA_PNG']).is('deleted_at', null).order('created_at'))
      const need = needsProcessing(rows)
      const studs = await fetchAll(() => supabase.from('kedip_students').select('id, full_name, kedip_classes(name, grade)').eq('status', 'AKTIF').order('full_name'))
      const byId = new Map(studs.map((s) => [s.id, s]))
      const list = need.filter((n) => byId.has(n.studentId)).map((n) => ({ ...n, name: byId.get(n.studentId).full_name, cls: byId.get(n.studentId).kedip_classes?.name || '-' }))
        .sort((a, b) => a.cls.localeCompare(b.cls, 'id') || a.name.localeCompare(b.name, 'id', { sensitivity: 'base' }))
      setTodo(list); setState({})
    } catch (e) { setErr(errMsg(e)) }
  }, [])
  useEffect(() => { load() }, [load])

  useEffect(() => {
    const h = (e) => { if (runRef.current) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h)
  }, [])

  const set = (id, v) => setState((s) => ({ ...s, [id]: v }))
  const run = async (onlyFailed) => {
    if (runRef.current || !todo) return
    runRef.current = true; stopRef.current = false; setRunning(true)
    const items = todo.filter((t) => (onlyFailed ? state[t.studentId]?.s === 'gagal' : !['ok', 'cek'].includes(state[t.studentId]?.s)))
    for (const t of items) set(t.studentId, { s: 'antre' })
    for (const t of items) {
      if (stopRef.current) { set(t.studentId, undefined); continue }
      set(t.studentId, { s: 'olah' })
      let an, rd
      try {
        const file = await driveFileAsFile(t.asliId, 'asli.jpg')
        an = await analyze(file)
        if (an.engineError) { set(t.studentId, { s: 'gagal', msg: 'Mesin pengolah foto tidak dapat dimuat. Periksa koneksi internet.' }); stopRef.current = true; continue }
        rd = await render(an, {})
        if (!an.face) set(t.studentId, { s: 'cek', msg: 'Wajah tidak terdeteksi. Olah manual di Edit Siswa.' })
        else if (an.faceCount > 1) set(t.studentId, { s: 'cek', msg: 'Terdeteksi lebih dari satu wajah. Olah manual di Edit Siswa.' })
        else if (rd.mode !== 'full') set(t.studentId, { s: 'cek', msg: 'Latar belakang gagal dipisahkan. Olah manual di Edit Siswa.' })
        else {
          const pack = await encode(an, rd)
          await savePasfoto(t.studentId, { ...pack, original: null }, driveUpload) // foto asli tidak diunggah ulang
          set(t.studentId, { s: 'ok' })
        }
      } catch (e) { set(t.studentId, { s: 'gagal', msg: errMsg(e) }) }
      finally { free(an?.src, rd?.crop, rd?.redCanvas, rd?.pngCanvas) }
    }
    runRef.current = false; setRunning(false)
  }

  if (err) return <div className="card mb-3 text-sm text-red-700">Daftar foto belum diolah gagal dimuat: {err} <button className="underline" onClick={load}>Coba lagi</button></div>
  if (!todo) return null
  const vals = Object.values(state).filter(Boolean)
  const n = (k) => vals.filter((v) => v.s === k).length
  const left = todo.length - n('ok') - n('cek')
  if (todo.length === 0) return <div className="card mb-3 text-sm text-slate-600" data-testid="massal-kosong">Semua foto tersimpan sudah diolah (latar merah + PNG).</div>

  return (
    <div className="card mb-3" data-testid="olah-massal">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-bold">Olah foto massal</h2>
          <p className="text-sm text-slate-600">Foto belum diolah: <b data-testid="massal-sisa">{left}</b> dari {todo.length} siswa</p>
        </div>
        {!running
          ? <button className="btn-primary" onClick={() => run(false)} disabled={left === 0} data-testid="massal-mulai"><Wand2 size={18} /> {vals.length ? 'Lanjutkan' : 'Olah semua'}</button>
          : <button className="btn-secondary" onClick={() => { stopRef.current = true }} data-testid="massal-henti"><Square size={16} /> Hentikan setelah siswa ini</button>}
      </div>
      <p className="mt-2 text-xs text-slate-500">Diolah satu per satu di perangkat ini; biarkan halaman tetap terbuka. Laptop lebih cepat daripada HP. Hasil hanya disimpan bila wajah terdeteksi dan latar terpisah dengan baik; sisanya ditandai untuk dicek manual dan fotonya tidak diubah.</p>
      {vals.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-x-4 text-sm">
          <span className="text-green-700">Selesai: <b>{n('ok')}</b></span>
          {n('cek') > 0 && <span className="text-amber-700">Perlu dicek: <b>{n('cek')}</b></span>}
          {n('gagal') > 0 && <span className="text-red-700">Gagal: <b>{n('gagal')}</b></span>}
          {n('gagal') > 0 && !running && <button className="font-semibold text-brand-700 underline" onClick={() => run(true)}>Ulangi yang gagal</button>}
        </div>
      )}
      <ul className="mt-2 max-h-72 divide-y divide-brand-100 overflow-y-auto">
        {todo.map((t) => { const v = state[t.studentId]; return (
          <li key={t.studentId} className="flex items-center gap-2 py-1.5 text-sm" data-testid={`massal-${v?.s || 'belum'}`}>
            <span className={cx('shrink-0', v?.s === 'ok' ? 'text-green-600' : v?.s === 'gagal' ? 'text-red-600' : v?.s === 'cek' ? 'text-amber-600' : 'text-slate-400')}>
              {v?.s === 'ok' ? <Check size={16} /> : v?.s === 'gagal' ? <AlertTriangle size={16} /> : v?.s === 'cek' ? <Eye size={16} /> : <Wand2 size={16} />}
            </span>
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{t.name} <span className="font-normal text-slate-500">· {t.cls}</span></span>
              <span className="block truncate text-xs text-slate-500">{v?.s === 'ok' ? 'Selesai diolah' : v?.s === 'olah' ? 'Mengolah...' : v?.s === 'antre' ? 'Menunggu' : v?.msg || 'Belum diolah'}</span></span>
          </li>) })}
      </ul>
    </div>
  )
}
