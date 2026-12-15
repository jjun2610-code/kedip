import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link, useSearchParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { qrLink } from '../lib/qr'
import { Printer, FileDown, AlertTriangle } from 'lucide-react'
import { supabase, studentPhotoSrc, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useClasses } from '../lib/hooks'
import { loadAssets } from '../lib/cardRender'
import { useCardAssets } from '../lib/cardAssets'
import { pdfCards, pdfSheets, sheetImages, SHEET, slot, download, safeName } from '../lib/cardExport'
import { CARD_W, CARD_H } from '../lib/cardRender'
import { PageTitle, Loading, ErrorBox, Spinner, useToast } from '../components/ui'
import CardImages from '../components/CardImages'

const PREVIEW_MAX = 12

export default function Kartu() {
  const [sp, setSp] = useSearchParams()
  const { settings, role } = useAuth()
  const { classes } = useClasses()
  const toast = useToast()
  const [students, setStudents] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const [prog, setProg] = useState(null)
  const [sheets, setSheets] = useState(null)
  const urls = useCardAssets(settings)
  const ids = sp.get('ids'), kelas = sp.get('kelas') || ''

  useEffect(() => {
    if (!ids && !kelas) { setStudents([]); return }
    let alive = true
    ;(async () => {
      setLoading(true)
      let q = supabase.from('kedip_students').select('id, full_name, nisn, qr_id, photo_path, photo_file_id, birth_place, birth_date').eq('status', 'AKTIF').order('full_name').limit(300)
      if (ids) q = q.in('id', ids.split(',').slice(0, 100)); else q = q.eq('class_id', kelas)
      const { data, error } = await q
      if (error) { setError(errMsg(error)); setLoading(false); return }
      const out = await Promise.all(data.map(async (s) => ({ ...s, qr: await QRCode.toDataURL(qrLink(s.qr_id), { width: 300, margin: 1, errorCorrectionLevel: 'M' }), photo: await studentPhotoSrc(s) })))
      if (alive) { setStudents(out); setLoading(false) }
    })()
    return () => { alive = false }
  }, [ids, kelas])

  const [sharedA, setSharedA] = useState(null)
  useEffect(() => { let a = true; setSharedA(null); if (urls) loadAssets(settings, urls).then((s) => a && setSharedA(s)); return () => { a = false } }, [urls, settings])

  const missing = []
  if (!settings?.principal_name) missing.push('nama kepala sekolah')
  if (!settings?.principal_nip) missing.push('NIP kepala sekolah')
  if (!settings?.signature_file_id) missing.push('tanda tangan')
  if (!settings?.stamp_file_id) missing.push('stempel')
  if (!settings?.card_issue_date) missing.push('tanggal penerbitan')
  const noBirth = students.filter((s) => !s.birth_place || !s.birth_date).length
  const noPhoto = students.filter((s) => !s.photo).length

  const run = async (label, fn) => {
    setProg({ label, n: 0, total: students.length })
    try { await fn((n, total) => setProg({ label, n, total })) } catch (e) { toast.error(`${label} gagal: ${errMsg(e)}`) } finally { setProg(null) }
  }
  const base = ids?.split(',').length === 1 && students[0] ? safeName(students[0].nisn || students[0].full_name) : safeName(classes.find((c) => c.id === kelas)?.name || 'kartu')
  const doPdfCards = () => run('Membuat PDF kartu', async (p) => download(await pdfCards(students, settings, urls, p), `Kartu_${base}_2sisi.pdf`))
  const doPdfSheets = () => run('Membuat PDF lembar A4', async (p) => download(await pdfSheets(students, settings, urls, p), `Kartu_${base}_A4_bolak-balik.pdf`))
  const doPrint = () => run('Menyiapkan cetak', async (p) => {
    const imgs = await sheetImages(students, settings, urls, p)
    setSheets(imgs)
    await new Promise((r) => setTimeout(r, 60))
    await Promise.all([...document.querySelectorAll('.card-print img')].map((i) => i.decode().catch(() => {})))
    document.body.classList.add('printing-cards')
    const done = () => { document.body.classList.remove('printing-cards'); window.removeEventListener('afterprint', done); imgs.forEach((x) => { URL.revokeObjectURL(x.front); URL.revokeObjectURL(x.back) }); setSheets(null) }
    window.addEventListener('afterprint', done)
    window.print()
  })

  const pages = sheets ? Array.from({ length: Math.ceil(sheets.length / SHEET.perPage) }, (_, p) => sheets.slice(p * SHEET.perPage, (p + 1) * SHEET.perPage)) : []
  const ready = !!students.length && !!urls && !prog
  return (
    <div>
      <PageTitle title="Cetak Kartu Pelajar" subtitle="Kartu ID-1 85,6 x 53,98 mm, dua sisi (depan: identitas, belakang: Ikrar Pelajar Indonesia)" />
      <div className="no-print card mb-3">
        <label className="label">Pilih kelas</label>
        <select className="input" value={kelas} onChange={(e) => setSp(e.target.value ? { kelas: e.target.value } : {})}><option value="">- pilih kelas -</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <p className="mt-2 text-xs text-slate-500">Untuk satu siswa, pilih ikon kartu pada daftar Data Siswa.</p>
      </div>
      {!!students.length && (missing.length > 0 || noBirth > 0 || noPhoto > 0) && (
        <div className="no-print mb-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <div className="flex items-start gap-2"><AlertTriangle size={18} className="mt-0.5 shrink-0" /><div>
            {missing.length > 0 && <p>Belum diatur: <b>{missing.join(', ')}</b>.{role === 'ADMIN' ? <> Atur di <Link className="font-semibold underline" to="/pengaturan">Pengaturan, tab Sekolah</Link>.</> : ' Minta Admin melengkapinya.'}</p>}
            {noBirth > 0 && <p>{noBirth} siswa belum punya tempat/tanggal lahir (tertulis "-").</p>}
            {noPhoto > 0 && <p>{noPhoto} siswa belum punya foto (lihat menu Foto Cepat).</p>}
          </div></div>
        </div>
      )}
      {!!students.length && (
        <div className="no-print mb-3 flex flex-wrap gap-2">
          <button className="btn-primary" disabled={!ready} onClick={doPrint}><Printer size={18} /> Cetak bolak-balik (A4)</button>
          <button className="btn-secondary" disabled={!ready} onClick={doPdfSheets}><FileDown size={18} /> PDF lembar A4</button>
          <button className="btn-secondary" disabled={!ready} onClick={doPdfCards}><FileDown size={18} /> PDF kartu (2 sisi)</button>
        </div>
      )}
      {prog && <div className="no-print mb-3 flex items-center gap-2 rounded-xl bg-brand-50 p-3 text-sm"><Spinner /> {prog.label}… {prog.n}/{prog.total}</div>}
      {!!students.length && <p className="no-print mb-3 text-xs text-slate-500">Cetak A4: 8 kartu per lembar. Pilih <b>cetak dua sisi, balik di sisi panjang</b>, skala 100% (jangan "sesuaikan halaman"). Sisi belakang sudah dicerminkan agar tepat di balik sisi depan. Untuk printer kartu PVC, pakai PDF kartu (satu halaman per sisi).</p>}
      <ErrorBox error={error} />
      {(loading || (students.length > 0 && !sharedA)) && <Loading text="Menyiapkan kartu..." />}
      <div className="no-print grid gap-3 lg:grid-cols-2">
        {sharedA && students.slice(0, PREVIEW_MAX).map((s) => <CardImages key={s.id} student={s} shared={sharedA} />)}
      </div>
      {students.length > PREVIEW_MAX && <p className="no-print mt-2 text-sm text-slate-500">Menampilkan {PREVIEW_MAX} dari {students.length} kartu. Semua kartu ikut dicetak/diunduh.</p>}
      {sheets && createPortal(
        <div className="card-print">
          <style>{`@page { size: A4 portrait; margin: 0 } .card-print { display: none } body.printing-cards #root { display: none !important } body.printing-cards .card-print { display: block } .card-sheet { position: relative; width: 210mm; height: 297mm; page-break-after: always; break-after: page; overflow: hidden } .card-sheet:last-child { page-break-after: auto; break-after: auto } .card-sheet img { position: absolute; width: ${CARD_W}mm; height: ${CARD_H}mm }`}</style>
          {pages.flatMap((chunk, p) => ['front', 'back'].map((side) => (
            <div key={`${p}-${side}`} className="card-sheet">
              {chunk.map((c, i) => { const { x, y } = slot(i, side); return <img key={i} alt="" src={c[side]} style={{ left: `${x}mm`, top: `${y}mm` }} /> })}
            </div>
          )))}
        </div>, document.body)}
    </div>
  )
}
