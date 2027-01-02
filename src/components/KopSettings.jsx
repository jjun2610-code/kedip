import { useState } from 'react'
import { Save, Upload, RotateCcw, Trash2 } from 'lucide-react'
import { supabase, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Field, Spinner, useToast } from './ui'
import { getKop, KOP_DEFAULT, kopLogoUrl, kopLines, kopIds } from '../lib/kop'

const FIELDS = [
  ['l1', 'Baris 1 (instansi)'], ['l2', 'Baris 2 (dinas)'],
  ['l3', 'Baris 3 (tebal)'], ['l4', 'Baris 4 (nama sekolah, tebal)'], ['l5', 'Baris 5 (kecamatan/lokasi, tebal)'],
  ['address', 'Alamat'], ['email', 'Email'],
  ['npsn', 'NPSN'], ['nss', 'NSS'], ['nis', 'NIS'],
]

export default function KopSettings() {
  const { settings, refreshSettings } = useAuth()
  const toast = useToast()
  const [f, setF] = useState(() => getKop(settings))
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }))
  const logo = kopLogoUrl(settings)

  const save = async () => {
    setBusy(true)
    const clean = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]))
    const { error } = await supabase.from('kedip_settings').update({ kop: clean }).eq('id', 1)
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    await refreshSettings(); toast.ok('Kop surat disimpan')
  }
  const upload = async (file) => {
    if (!file) return
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return toast.error('Pilih gambar PNG, JPG, atau WebP')
    if (file.size > 2 * 1024 * 1024) return toast.error('Logo maksimal 2 MB')
    setBusy(true)
    try {
      const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
      const path = `kop-logo-${Date.now()}.${ext}`
      const up = await supabase.storage.from('kedip-public').upload(path, file, { contentType: file.type })
      if (up.error) throw up.error
      const old = settings.kop_logo_path
      const { error } = await supabase.from('kedip_settings').update({ kop_logo_path: path }).eq('id', 1)
      if (error) throw error
      if (old) await supabase.storage.from('kedip-public').remove([old])
      await refreshSettings(); toast.ok('Logo kop diperbarui')
    } catch (e) { toast.error(errMsg(e)) } finally { setBusy(false) }
  }
  const useDefaultLogo = async () => {
    setBusy(true)
    try {
      const old = settings.kop_logo_path
      const { error } = await supabase.from('kedip_settings').update({ kop_logo_path: null }).eq('id', 1)
      if (error) throw error
      if (old) await supabase.storage.from('kedip-public').remove([old])
      await refreshSettings(); toast.ok('Memakai logo bawaan')
    } catch (e) { toast.error(errMsg(e)) } finally { setBusy(false) }
  }

  const lines = kopLines(f), ids = kopIds(f)
  return (
    <div className="card">
      <h2 className="mb-1 font-bold">Kop surat laporan</h2>
      <p className="mb-3 text-xs text-slate-500">Dipakai di semua laporan PDF (Rekap dan Absensi bulanan). Kosongkan kolom yang tidak diperlukan, barisnya otomatis dilewati.</p>

      <div className="mb-4 overflow-x-auto rounded-xl border border-slate-300 bg-white p-3" aria-label="Pratinjau kop surat">
        <div className={`relative mx-auto max-w-[560px] text-center leading-tight text-black ${f.show_logo !== false ? 'pl-[4.25rem]' : ''}`}>
          {f.show_logo !== false && <img src={logo} alt="" className="absolute left-0 top-1 h-14 w-auto object-contain" />}
          {lines.map(([t, bold, size], i) => <div key={i} style={{ fontSize: `${Math.max(8, Math.round(size * 0.85))}px`, fontWeight: bold ? 700 : 400 }}>{t}</div>)}
          {ids.length > 0 && <div className="mt-1 flex justify-end"><div className="flex w-full border border-dashed border-slate-500 text-[9px]">{ids.map((t) => <div key={t} className="flex-1 whitespace-nowrap border-r border-dashed border-slate-500 py-0.5 last:border-r-0">{t}</div>)}</div></div>}
          <div className="mt-1 border-t-[3px] border-black" /><div className="mt-[2px] border-t border-black" />
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {FIELDS.map(([k, label]) => <Field key={k} label={label}><input className="input" value={f[k] || ''} onChange={(e) => set(k, e.target.value)} maxLength={120} /></Field>)}
      </div>
      <label className="mt-3 flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" checked={f.show_logo !== false} onChange={(e) => set('show_logo', e.target.checked)} /> Tampilkan logo di kop</label>

      <div className="mt-2 flex flex-wrap items-center gap-2">
        <img src={logo} alt="Logo kop" className="h-14 w-auto rounded-lg border border-slate-200 bg-white object-contain p-1" />
        <label className="btn-secondary cursor-pointer !min-h-[36px] text-xs">{busy ? <Spinner /> : <Upload size={14} />} Ganti logo kop<input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = '' }} /></label>
        {settings.kop_logo_path && <button className="btn-secondary !min-h-[36px] text-xs" disabled={busy} onClick={useDefaultLogo}><Trash2 size={14} /> Pakai logo bawaan</button>}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button className="btn-primary" disabled={busy} onClick={save}>{busy ? <Spinner /> : <Save size={18} />} Simpan kop surat</button>
        <button className="btn-secondary" disabled={busy} onClick={() => { setF({ ...KOP_DEFAULT }); toast.ok('Isian dikembalikan ke bawaan. Tekan Simpan untuk menerapkan.') }}><RotateCcw size={16} /> Isian bawaan</button>
      </div>
    </div>
  )
}
