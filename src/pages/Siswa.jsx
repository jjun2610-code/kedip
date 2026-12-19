import { useEffect, useState, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import QRCode from 'qrcode'
import { Plus, Search, Upload, Download, FileSpreadsheet, QrCode, CreditCard, Pencil, Trash2, Power, Camera, Radio, Printer } from 'lucide-react'
import { supabase, errMsg, callFunction, driveUpload, driveDelete, studentPhotoExtras, downloadDriveFile, driveFileAsFile } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { qrLink } from '../lib/qr'
import { useClasses, fetchAll } from '../lib/hooks'
import { compressImage, normalizeWa, chunk } from '../lib/utils'
import { readSheet, mapStudentRows, writeXlsx, downloadStudentTemplate, downloadStudentTemplateCsv, parseTanggal } from '../lib/excel'
import PhotoPicker from '../components/PhotoPicker'
import { savePasfoto } from '../lib/pasfoto'
import { PageTitle, Loading, ErrorBox, Empty, Avatar, Modal, Field, Pager, Confirm, useToast, Spinner } from '../components/ui'

const PAGE = 25

// Akun siswa otomatis (Admin): username & password awal = NISN, wajib diganti saat login pertama.
async function ensureAccounts(ids) {
  const r = await callFunction('admin-users', { action: 'bulk_student_accounts', student_ids: ids })
  return r
}

function StudentForm({ student, classes, onClose, onSaved }) {
  const toast = useToast()
  const { role } = useAuth()
  const [f, setF] = useState(() => ({
    nisn: student?.nisn || '', full_name: student?.full_name || '', gender: student?.gender || 'L', class_id: student?.class_id || '',
    address: student?.address || '', birth_place: student?.birth_place || '', birth_date: student?.birth_date || '', parent_wa: student?.parent_wa || '', rfid_uid: student?.rfid_uid || '',
  }))
  const [busy, setBusy] = useState(false)
  const [file, setFile] = useState(null)
  const [photoPending, setPhotoPending] = useState(false)
  const [extras, setExtras] = useState({})
  const [editSrc, setEditSrc] = useState(null), [loadingSrc, setLoadingSrc] = useState(false)
  const srcId = extras.FOTO_SISWA_ASLI || student?.photo_file_id
  // PNG/merah dianggap sudah diolah bila PNG ada dan tidak lebih lama dari foto asli (foto cepat menyimpan asli saja)
  const processed = !!extras.FOTO_SISWA_PNG && (!extras.FOTO_SISWA_ASLI || (extras._at?.FOTO_SISWA_PNG ?? '') >= (extras._at?.FOTO_SISWA_ASLI ?? ''))
  const openEdit = async () => {
    setLoadingSrc(true)
    try { setEditSrc(await driveFileAsFile(srcId)) } catch (e) { toast.error(errMsg(e)) } finally { setLoadingSrc(false) }
  }
  useEffect(() => { if (student?.id) studentPhotoExtras(student.id).then(setExtras).catch(() => {}) }, [student?.id])
  const dl = (kind, name) => downloadDriveFile(extras[kind], `${name}-${(student.nisn || student.id).toString().slice(0, 20)}.${kind === 'FOTO_SISWA_PNG' ? 'png' : 'jpg'}`).catch((e) => toast.error(errMsg(e)))
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))

  const save = async () => {
    if (f.full_name.trim().length < 2) return toast.error('Nama lengkap wajib diisi')
    if (f.nisn && !/^[0-9]{5,12}$/.test(f.nisn)) return toast.error('NISN harus 5-12 digit angka')
    const wa = f.parent_wa ? normalizeWa(f.parent_wa) : null
    if (f.parent_wa && !wa) return toast.error('Nomor WhatsApp tidak valid (contoh 081234567890)')
    const rfid = f.rfid_uid ? f.rfid_uid.trim().toUpperCase().replace(/[^0-9A-F]/g, '') : null
    if (f.rfid_uid && (!rfid || rfid.length < 4)) return toast.error('UID RFID tidak valid (heksadesimal, minimal 4 karakter)')
    setBusy(true)
    const row = { nisn: f.nisn || null, full_name: f.full_name.trim(), gender: f.gender, class_id: f.class_id || null, address: f.address.trim(), birth_place: f.birth_place.trim() || null, birth_date: f.birth_date || null, parent_wa: wa, rfid_uid: rfid || null }
    try {
      let id = student?.id
      if (student && student.class_id !== row.class_id && student.class_id && row.class_id) {
        const { error } = await supabase.rpc('kedip_move_students', { p_ids: [student.id], p_to: row.class_id, p_note: 'Diubah dari formulir siswa' })
        if (error) throw error
      }
      if (student) {
        const upd = { ...row }; if (student.class_id !== row.class_id && student.class_id && row.class_id) delete upd.class_id
        const { error } = await supabase.from('kedip_students').update(upd).eq('id', id)
        if (error) throw error
      } else {
        const { data, error } = await supabase.from('kedip_students').insert(row).select('id').single()
        if (error) throw error
        id = data.id
      }
      let note = '', photoFail = false
      if (file) {
        // Foto disimpan di Google Drive (privat) lewat Edge Function; data siswa sudah tersimpan lebih dulu
        try {
          if (file.pasfoto) await savePasfoto(id, file.pasfoto, driveUpload) // asli + PNG transparan + merah (ID siswa terikat)
          else { const { blob } = await compressImage(file); await driveUpload('FOTO_SISWA', id, blob) }
        }
        catch (e) { photoFail = true; note += ` PERINGATAN: data tersimpan, tetapi foto gagal diunggah: ${errMsg(e)}` }
      }
      if (role === 'ADMIN' && !student && row.nisn) {
        try { const r = await ensureAccounts([id]); note += r.created ? ' Akun login siswa dibuat (username dan password awal = NISN).' : r.skipped.length ? ` Akun belum dibuat: ${r.skipped[0]}` : '' }
        catch (e) { note += ` Akun login belum dibuat: ${errMsg(e)}` }
      }
      if (photoFail) toast.error('Data siswa disimpan.' + note); else toast.ok('Data siswa disimpan.' + note)
      onSaved()
    } catch (e) { toast.error(errMsg(e)) } finally { setBusy(false) }
  }
  return (
    <Modal title={student ? 'Edit Siswa' : 'Tambah Siswa'} onClose={onClose} footer={<><button className="btn-secondary" onClick={onClose}>Batal</button><button className="btn-primary" disabled={busy || photoPending} title={photoPending ? 'Tunggu foto selesai diproses atau tekan Batal pada foto' : undefined} onClick={save}>{busy && <Spinner />} {photoPending ? 'Foto diproses...' : 'Simpan'}</button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nama lengkap *"><input className="input" value={f.full_name} onChange={(e) => set('full_name', e.target.value)} maxLength={120} /></Field>
        <Field label="NISN"><input className="input" inputMode="numeric" value={f.nisn} onChange={(e) => set('nisn', e.target.value.replace(/\D/g, ''))} maxLength={12} /></Field>
        <Field label="Jenis kelamin"><select className="input" value={f.gender} onChange={(e) => set('gender', e.target.value)}><option value="L">Laki-laki</option><option value="P">Perempuan</option></select></Field>
        <Field label="Kelas"><select className="input" value={f.class_id} onChange={(e) => set('class_id', e.target.value)}><option value="">- Belum ada kelas -</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="WhatsApp orang tua" hint="Contoh 081234567890; disimpan sebagai 62..."><input className="input" inputMode="tel" value={f.parent_wa} onChange={(e) => set('parent_wa', e.target.value)} /></Field>
        <Field label="Tempat lahir"><input className="input" maxLength={80} value={f.birth_place} onChange={(e) => set('birth_place', e.target.value)} /></Field>
        <Field label="Tanggal lahir"><input type="date" className="input" min="1990-01-01" max={new Date().toISOString().slice(0, 10)} value={f.birth_date} onChange={(e) => set('birth_date', e.target.value)} /></Field>
        <Field label="UID RFID" hint="Tempelkan kartu pada alat RFID USB di kolom ini, atau ketik UID"><input className="input font-mono" value={f.rfid_uid} onChange={(e) => set('rfid_uid', e.target.value.toUpperCase())} autoCapitalize="characters" /></Field>
        <div className="sm:col-span-2"><Field label="Alamat"><textarea className="input" rows={2} value={f.address} onChange={(e) => set('address', e.target.value)} /></Field></div>
        <div className="sm:col-span-2"><span className="label">Foto (dikompres otomatis)</span><PhotoPicker value={file} onChange={setFile} onPending={setPhotoPending} source={editSrc} disabled={busy} pasfoto /><span className="mt-1 block text-xs text-slate-500">Ambil dari kamera atau galeri. Otomatis: deteksi wajah, potong 3:4, latar merah, dan PNG transparan (pratinjau sebelum disimpan)</span>
          {student && srcId && !file && (
            <span className="mt-2 flex flex-wrap items-center gap-2">
              <button type="button" className="btn-secondary !py-1.5" disabled={busy || loadingSrc || photoPending} onClick={openEdit} data-testid="olah-foto">{loadingSrc ? 'Mengambil foto...' : processed ? 'Edit ulang foto tersimpan' : 'Olah foto (latar merah + PNG)'}</button>
              {!processed && <span className="text-xs font-semibold text-amber-700">Foto ini belum diolah (masih foto asli dari kamera).</span>}
            </span>
          )}
          {student && (extras.FOTO_SISWA_PNG || extras.FOTO_SISWA_ASLI) && <span className="mt-1 flex flex-wrap gap-3 text-xs">{processed && <button type="button" className="font-semibold text-brand-700 underline" onClick={() => dl('FOTO_SISWA_PNG', 'png-transparan')}>Unduh PNG transparan</button>}{extras.FOTO_SISWA_ASLI && <button type="button" className="font-semibold text-brand-700 underline" onClick={() => dl('FOTO_SISWA_ASLI', 'foto-asli')}>Unduh foto asli</button>}</span>}</div>
      </div>
    </Modal>
  )
}

function QrModal({ s, onClose, onChanged }) {
  const toast = useToast()
  const { role } = useAuth()
  const [src, setSrc] = useState('')
  const [enabled, setEnabled] = useState(s.qr_login_enabled !== false)
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState(false)
  useEffect(() => { QRCode.toDataURL(qrLink(s.qr_id), { width: 320, margin: 2 }).then(setSrc) }, [s])
  const toggle = async (v) => {
    setBusy(true)
    const { error } = await supabase.from('kedip_students').update({ qr_login_enabled: v }).eq('id', s.id)
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    setEnabled(v); toast.ok(v ? 'Login lewat QR diaktifkan' : 'Login lewat QR dimatikan untuk siswa ini'); onChanged?.()
  }
  const regen = async () => {
    setBusy(true)
    const { error } = await supabase.rpc('kedip_regenerate_qr', { p_student: s.id })
    setBusy(false); setAsk(false)
    if (error) return toast.error(errMsg(error))
    toast.ok('QR diganti. Kartu lama tidak berlaku lagi; cetak kartu baru.'); onChanged?.(); onClose()
  }
  return (
    <Modal title="QR Code Siswa" onClose={onClose}>
      <div className="text-center"><img src={src} alt="QR" className="mx-auto h-64 w-64" /><div className="mt-2 font-bold">{s.full_name}</div>
        <div className="text-xs text-slate-500">Dapat dipindai dengan kamera HP apa saja untuk masuk ke dashboard siswa.</div></div>
      <label className="mt-3 flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={enabled} disabled={busy} onChange={(e) => toggle(e.target.checked)} /> Izinkan login lewat QR untuk siswa ini</label>
      {role === 'ADMIN' && <button className="btn-secondary mt-2 w-full" disabled={busy} onClick={() => setAsk(true)}>Ganti QR (kartu hilang/bocor)</button>}
      {ask && <Confirm danger title="Ganti QR siswa" confirmText="Ganti QR" busy={busy} onCancel={() => setAsk(false)} onConfirm={regen} message="QR lama langsung tidak berlaku (presensi dan login), semua sesi siswa ini dikeluarkan, dan kartu harus dicetak ulang." />}
    </Modal>
  )
}

function ImportModal({ onClose, onDone }) {
  const toast = useToast()
  const { role } = useAuth()
  const [rows, setRows] = useState(null)
  const [fileErr, setFileErr] = useState('')
  const [update, setUpdate] = useState(false)
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)

  const pick = async (file) => {
    setFileErr(''); setRows(null); setResult(null)
    try {
      const matrix = await readSheet(file)
      const { rows, missing } = mapStudentRows(matrix)
      if (missing.length) return setFileErr(`Kolom wajib tidak ditemukan: ${missing.join(', ')}. Gunakan template.`)
      if (rows.length > 1000) return setFileErr('Maksimal 1000 baris per impor.')
      const nisns = rows.map((r) => r.nisn).filter(Boolean)
      const existing = new Set()
      for (const c of chunk(nisns, 200)) {
        const { data } = await supabase.from('kedip_students').select('nisn').in('nisn', c)
        data?.forEach((d) => existing.add(d.nisn))
      }
      const seen = new Set()
      setRows(rows.map((r) => {
        const errs = []
        if (r.full_name.length < 2) errs.push('Nama kosong')
        r.gender = r.gender.toUpperCase().startsWith('P') ? 'P' : r.gender.toUpperCase().startsWith('L') ? 'L' : r.gender
        if (!['L', 'P'].includes(r.gender)) errs.push('Jenis kelamin harus L/P')
        if (r.nisn && !/^[0-9]{5,12}$/.test(r.nisn)) errs.push('NISN tidak valid')
        if (r.nisn && seen.has(r.nisn)) errs.push('NISN ganda dalam file')
        if (r.nisn) seen.add(r.nisn)
        const wa = r.parent_wa ? normalizeWa(r.parent_wa) : ''
        if (r.parent_wa && !wa) errs.push('No. WA tidak valid')
        const bd = parseTanggal(r.birth_date)
        if (bd === null) errs.push('Tanggal lahir tidak valid (contoh 15/08/2016)')
        return { ...r, birth_date: bd || '', parent_wa: wa || '', exists: !!r.nisn && existing.has(r.nisn), errs }
      }))
    } catch (e) { setFileErr('Gagal membaca file: ' + errMsg(e)) }
  }
  const valid = rows?.filter((r) => !r.errs.length) || []
  const run = async () => {
    setBusy(true)
    const payload = valid.map(({ nisn, full_name, gender, class_name, address, parent_wa, rfid_uid, birth_place, birth_date }) => ({ nisn, full_name, gender, class_name, address, parent_wa, rfid_uid, birth_place, birth_date }))
    const { data, error } = await supabase.rpc('kedip_import_students', { p_rows: payload, p_update: update })
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    let acct = null
    if (role === 'ADMIN') {
      try {
        const nisns = payload.map((r) => r.nisn).filter(Boolean); const ids = []
        for (const c of chunk(nisns, 200)) { const { data: ss } = await supabase.from('kedip_students').select('id').in('nisn', c); ss?.forEach((x) => ids.push(x.id)) }
        let made = 0; const skipped = []
        for (const c of chunk(ids, 100)) { const r = await ensureAccounts(c); made += r.created; skipped.push(...r.skipped) }
        acct = { made, skipped }
      } catch (e) { acct = { made: 0, skipped: [errMsg(e)] } }
    }
    setResult({ ...data, acct }); onDone()
  }
  return (
    <Modal wide title="Impor Data Siswa" onClose={onClose} footer={result ? <button className="btn-primary" onClick={onClose}>Selesai</button> : <>
      <button className="btn-secondary" onClick={onClose}>Batal</button>
      <button className="btn-primary" disabled={!valid.length || busy} onClick={run}>{busy && <Spinner />} Impor {valid.length} baris valid</button></>}>
      <div className="mb-3 flex flex-wrap gap-2">
        <button className="btn-secondary" onClick={() => downloadStudentTemplate().catch((e) => toast.error('Gagal mengunduh template: ' + errMsg(e)))}><FileSpreadsheet size={16} /> Unduh template Excel</button>
        <button className="btn-secondary" onClick={() => downloadStudentTemplateCsv().catch((e) => toast.error('Gagal mengunduh template: ' + errMsg(e)))}><FileSpreadsheet size={16} /> Template CSV</button>
        <input type="file" accept=".xlsx,.csv" className="input !w-auto !py-2" onChange={(e) => e.target.files?.[0] && pick(e.target.files[0])} />
      </div>
      {fileErr && <div className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{fileErr}</div>}
      {rows && !result && (
        <>
          <label className="mb-3 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-sm"><input type="checkbox" className="mt-1" checked={update} onChange={(e) => setUpdate(e.target.checked)} />
            <span>Perbarui data siswa yang NISN-nya sudah ada (nama, jenis kelamin, kelas, alamat, WA). Jika tidak dicentang, baris dengan NISN yang sudah ada <b>dilewati</b> dan data lama tidak berubah. UID RFID dan QR tidak pernah ditimpa.</span></label>
          <p className="mb-2 text-sm"><b>{rows.length}</b> baris · <span className="text-emerald-700">{valid.length} valid</span> · <span className="text-red-700">{rows.length - valid.length} bermasalah</span> · <span className="text-amber-700">{rows.filter((r) => r.exists).length} NISN sudah ada</span></p>
          <div className="max-h-72 overflow-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[560px] text-sm"><thead className="sticky top-0 bg-slate-50"><tr><th className="th">Baris</th><th className="th">NISN</th><th className="th">Nama</th><th className="th">JK</th><th className="th">Kelas</th><th className="th">Keterangan</th></tr></thead>
              <tbody>{rows.slice(0, 300).map((r) => (
                <tr key={r._line} className={r.errs.length ? 'bg-red-50' : r.exists ? 'bg-amber-50' : ''}><td className="td">{r._line}</td><td className="td">{r.nisn}</td><td className="td">{r.full_name}</td><td className="td">{r.gender}</td><td className="td">{r.class_name}</td>
                  <td className="td text-xs">{r.errs.length ? <span className="text-red-700">{r.errs.join('; ')}</span> : r.exists ? (update ? 'Akan diperbarui' : 'Dilewati (sudah ada)') : 'Baru'}</td></tr>))}</tbody></table>
          </div>
          {rows.length > 300 && <p className="mt-1 text-xs text-slate-500">Menampilkan 300 baris pertama; seluruh baris valid tetap diimpor.</p>}
        </>
      )}
      {result && (
        <div className="space-y-2 text-sm"><div className="rounded-xl bg-emerald-50 p-3 text-emerald-800">Ditambahkan: <b>{result.inserted}</b> · Diperbarui: <b>{result.updated}</b> · Dilewati: <b>{result.skipped}</b></div>{result.acct && <div className="mt-2 rounded-xl bg-sky-50 p-3 text-sky-800">Akun login siswa dibuat: <b>{result.acct.made}</b>{result.acct.skipped.length > 0 && <span className="block text-xs">Tidak dibuat: {result.acct.skipped.slice(0, 5).join('; ')}{result.acct.skipped.length > 5 ? ' ...' : ''}</span>}</div>}
          {result.errors?.length > 0 && <div className="rounded-xl bg-red-50 p-3 text-red-700"><b>Kesalahan pada server:</b><ul className="list-disc pl-5">{result.errors.map((e, i) => <li key={i}>Baris valid ke-{e.row}: {e.error}</li>)}</ul></div>}</div>
      )}
    </Modal>
  )
}

export default function Siswa() {
  const { can, role } = useAuth()
  const toast = useToast()
  const { classes } = useClasses({ activeOnly: false })
  const canEdit = can('siswa')
  const [q, setQ] = useState('')
  const [cls, setCls] = useState('')
  const [status, setStatus] = useState('AKTIF')
  const [page, setPage] = useState(0)
  const [rows, setRows] = useState([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [edit, setEdit] = useState(null)
  const [qr, setQr] = useState(null)
  const [del, setDel] = useState(null)
  const [imp, setImp] = useState(false)
  const [busy, setBusy] = useState(false)
  const debounce = useRef()

  const load = useCallback(async () => {
    setLoading(true)
    let query = supabase.from('kedip_students').select('*, kedip_classes(name)', { count: 'exact' }).eq('status', status).order('full_name').range(page * PAGE, page * PAGE + PAGE - 1)
    if (cls) query = query.eq('class_id', cls)
    if (q.trim()) { const t = q.trim().replace(/[%,()]/g, ' '); query = query.or(`full_name.ilike.%${t}%,nisn.ilike.%${t}%`) }
    const { data, count, error } = await query
    if (error) setError(errMsg(error)); else { setRows(data); setTotal(count || 0); setError(null) }
    setLoading(false)
  }, [q, cls, status, page])
  useEffect(() => { clearTimeout(debounce.current); debounce.current = setTimeout(load, 250); return () => clearTimeout(debounce.current) }, [load])
  useEffect(() => { setPage(0) }, [q, cls, status])

  const toggleActive = async (s) => {
    const { error } = await supabase.from('kedip_students').update({ status: s.status === 'AKTIF' ? 'NONAKTIF' : 'AKTIF' }).eq('id', s.id)
    if (error) return toast.error(errMsg(error)); toast.ok(s.status === 'AKTIF' ? 'Siswa dinonaktifkan' : 'Siswa diaktifkan'); load()
  }
  const doDelete = async () => {
    setBusy(true)
    const extra = Object.values(await studentPhotoExtras(del.id).catch(() => ({}))) // foto asli & PNG ikut dibersihkan
    const { error } = await supabase.from('kedip_students').delete().eq('id', del.id)
    if (!error) for (const fid of extra) await driveDelete(fid).catch(() => {})
    if (!error && del.photo_path) await supabase.storage.from('kedip-photos').remove([del.photo_path])
    if (!error && del.photo_file_id) await driveDelete(del.photo_file_id).catch(() => {}) // best-effort
    setBusy(false); setDel(null)
    if (error) return toast.error(errMsg(error)); toast.ok('Siswa dihapus'); load()
  }
  const exportAll = async () => {
    try {
      const all = await fetchAll(() => { let b = supabase.from('kedip_students').select('*, kedip_classes(name)').eq('status', status).order('full_name'); if (cls) b = b.eq('class_id', cls); return b })
      await writeXlsx(all, [
        { header: 'NISN', value: 'nisn' }, { header: 'Nama Lengkap', value: 'full_name', width: 28 }, { header: 'Jenis Kelamin', value: 'gender' },
        { header: 'Kelas', value: (r) => r.kedip_classes?.name || '' }, { header: 'Status', value: 'status' }, { header: 'UID RFID', value: 'rfid_uid' },
        { header: 'Alamat', value: 'address', width: 30 }, { header: 'WhatsApp Orang Tua', value: 'parent_wa', width: 18 },
      ], `data-siswa-${status.toLowerCase()}.xlsx`, 'Siswa')
    } catch (e) { toast.error(errMsg(e)) }
  }

  return (
    <div>
      <PageTitle title={status === 'LULUS' ? 'Arsip Lulusan' : 'Data Siswa'} subtitle={`${total} siswa`} actions={<>
        {canEdit && <button className="btn-primary" onClick={() => setEdit({})}><Plus size={18} /> Tambah</button>}
        {canEdit && <button className="btn-secondary" onClick={() => setImp(true)}><Upload size={18} /> Impor</button>}
        <button className="btn-secondary" onClick={exportAll}><Download size={18} /> Ekspor</button>
        <Link className="btn-secondary" to={`/kartu${cls ? `?kelas=${cls}` : ''}`}><Printer size={18} /> Cetak Kartu</Link>
      </>} />
      <div className="card mb-3 grid gap-2 sm:grid-cols-3">
        <div className="relative"><Search size={16} className="absolute left-3 top-3.5 text-slate-400" /><input className="input pl-9" placeholder="Cari nama atau NISN" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <select className="input" value={cls} onChange={(e) => setCls(e.target.value)} aria-label="Filter kelas"><option value="">Semua kelas</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        <select className="input" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="AKTIF">Aktif</option><option value="NONAKTIF">Nonaktif</option><option value="LULUS">Lulusan (arsip)</option></select>
      </div>
      <ErrorBox error={error} onRetry={load} />
      <div className="card !p-0">
        {loading ? <Loading /> : rows.length === 0 ? <Empty>Tidak ada data siswa.</Empty> : rows.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3 last:border-0">
            <Avatar path={s.photo_path} fileId={s.photo_file_id} name={s.full_name} size={44} />
            <div className="min-w-0 flex-1 basis-40">
              <div className="truncate font-semibold">{s.full_name}</div>
              <div className="text-xs text-slate-500">NISN {s.nisn || '-'} · {s.gender === 'L' ? 'L' : 'P'} · Kelas {s.kedip_classes?.name || (s.graduated_year ? `Lulus ${s.graduated_year}` : '-')}{s.rfid_uid ? ' · RFID ✓' : ''}</div>
            </div>
            <div className="flex gap-1">
              <button className="btn-ghost !px-2" title="QR Code" onClick={() => setQr(s)}><QrCode size={18} /></button>
              <Link className="btn-ghost !px-2" title="Cetak kartu" to={`/kartu?ids=${s.id}`}><CreditCard size={18} /></Link>
              {canEdit && <button className="btn-ghost !px-2" title="Edit" onClick={() => setEdit(s)}><Pencil size={18} /></button>}
              {canEdit && s.status !== 'LULUS' && <button className="btn-ghost !px-2" title={s.status === 'AKTIF' ? 'Nonaktifkan' : 'Aktifkan'} onClick={() => toggleActive(s)}><Power size={18} className={s.status === 'AKTIF' ? 'text-emerald-600' : 'text-slate-400'} /></button>}
              {role === 'ADMIN' && <button className="btn-ghost !px-2 text-red-600" title="Hapus" onClick={() => setDel(s)}><Trash2 size={18} /></button>}
            </div>
          </div>
        ))}
        <Pager page={page} pageSize={PAGE} total={total} onPage={setPage} />
      </div>
      {edit && <StudentForm student={edit.id ? edit : null} classes={classes.filter((c) => c.active)} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load() }} />}
      {qr && <QrModal s={qr} onClose={() => setQr(null)} onChanged={load} />}
      {imp && <ImportModal onClose={() => setImp(false)} onDone={load} />}
      {del && <Confirm danger title="Hapus siswa" confirmText="Hapus permanen" busy={busy} onCancel={() => setDel(null)} onConfirm={doDelete}
        message={<>Hapus <b>{del.full_name}</b> beserta <b>seluruh riwayat presensinya</b> secara permanen? Tindakan ini tidak dapat dibatalkan. Untuk menyimpan data, gunakan <b>Nonaktifkan</b>.</>} />}
    </div>
  )
}
