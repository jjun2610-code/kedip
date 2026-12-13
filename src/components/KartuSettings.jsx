import { useState } from 'react'
import { Save, Trash2, Upload } from 'lucide-react'
import { supabase, errMsg, driveUpload, driveDelete, callFunction } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Field, Spinner, useToast } from './ui'
import { useCardAssets } from '../lib/cardAssets'
import { fmtTanggal } from '../lib/cardRender'

const toB64 = (blob) => new Promise((r, j) => { const f = new FileReader(); f.onload = () => r(String(f.result).split(',')[1]); f.onerror = j; f.readAsDataURL(blob) })

function AssetBox({ title, hint, kind, column, fileId, url }) {
  const { refreshSettings } = useAuth()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const pick = async (file) => {
    if (!file) return
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return toast.error('Pilih gambar PNG, JPG, atau WebP')
    if (file.size > 1.5 * 1024 * 1024) return toast.error('Ukuran maksimal 1,5 MB')
    setBusy(true)
    try {
      const out = await callFunction('drive-files', { action: 'upload', kind, data_b64: await toB64(file) })
      const { error } = await supabase.from('kedip_settings').update({ [column]: out.file.id }).eq('id', 1)
      if (error) throw error
      await refreshSettings(); toast.ok(`${title} disimpan`)
    } catch (e) { toast.error(errMsg(e)) } finally { setBusy(false) }
  }
  const remove = async () => {
    setBusy(true)
    try {
      await supabase.from('kedip_settings').update({ [column]: null }).eq('id', 1)
      await driveDelete(fileId); await refreshSettings(); toast.ok(`${title} dihapus`)
    } catch (e) { toast.error(errMsg(e)) } finally { setBusy(false) }
  }
  return (
    <div>
      <span className="label">{title}</span>
      <div className="flex items-center gap-3">
        <div className="flex h-20 w-32 items-center justify-center overflow-hidden rounded-xl border border-slate-300 bg-[repeating-conic-gradient(#f1f5f9_0%_25%,#fff_0%_50%)] bg-[length:12px_12px]">
          {url ? <img src={url} alt={title} className="max-h-full max-w-full object-contain" /> : <span className="text-xs text-slate-400">Belum ada</span>}
        </div>
        <div className="flex flex-col gap-1">
          <label className="btn-secondary cursor-pointer !min-h-[36px] text-xs">{busy ? <Spinner /> : <Upload size={14} />} {fileId ? 'Ganti' : 'Unggah'}<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={busy} onChange={(e) => { pick(e.target.files?.[0]); e.target.value = '' }} /></label>
          {fileId && <button className="btn-secondary !min-h-[36px] text-xs text-red-700" disabled={busy} onClick={remove}><Trash2 size={14} /> Hapus</button>}
        </div>
      </div>
      <span className="mt-1 block text-xs text-slate-500">{hint}</span>
    </div>
  )
}

export default function KartuSettings() {
  const { settings, refreshSettings } = useAuth()
  const toast = useToast()
  const urls = useCardAssets(settings)
  const [date, setDate] = useState(settings.card_issue_date || '')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const { error } = await supabase.from('kedip_settings').update({ card_issue_date: date || null }).eq('id', 1)
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    await refreshSettings(); toast.ok('Tanggal penerbitan disimpan')
  }
  return (
    <div className="card">
      <h2 className="mb-1 font-bold">Kartu pelajar</h2>
      <p className="mb-3 text-xs text-slate-500">Nama dan NIP kepala sekolah serta logo diatur di atas. Tanda tangan dan stempel disimpan privat di Google Drive. Disarankan PNG berlatar transparan.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <AssetBox title="Tanda tangan kepala sekolah" hint="Goresan tanda tangan, latar putih/transparan." kind="TANDA_TANGAN" column="signature_file_id" fileId={settings.signature_file_id} url={urls?.signature} />
        <AssetBox title="Stempel sekolah" hint="Stempel resmi, latar putih/transparan." kind="STEMPEL" column="stamp_file_id" fileId={settings.stamp_file_id} url={urls?.stamp} />
        <Field label="Tanggal penerbitan kartu" hint={date ? `Tertulis di kartu: ${fmtTanggal(date)}` : 'Kosong = tertulis "-"'}><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></Field>
      </div>
      <button className="btn-primary mt-4" disabled={busy} onClick={save}>{busy ? <Spinner /> : <Save size={18} />} Simpan tanggal</button>
    </div>
  )
}
