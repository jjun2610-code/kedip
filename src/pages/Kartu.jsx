import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { Printer } from 'lucide-react'
import { supabase, publicUrl, photoUrl, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useClasses } from '../lib/hooks'
import { PageTitle, Loading, ErrorBox } from '../components/ui'

export default function Kartu() {
  const [sp, setSp] = useSearchParams()
  const { settings } = useAuth()
  const { classes } = useClasses()
  const [cards, setCards] = useState([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const ids = sp.get('ids'), kelas = sp.get('kelas') || ''

  useEffect(() => {
    if (!ids && !kelas) { setCards([]); return }
    let alive = true
    ;(async () => {
      setLoading(true)
      let q = supabase.from('kedip_students').select('id, full_name, nisn, qr_id, photo_path, kedip_classes(name)').eq('status', 'AKTIF').order('full_name').limit(300)
      if (ids) q = q.in('id', ids.split(',').slice(0, 100)); else q = q.eq('class_id', kelas)
      const { data, error } = await q
      if (error) { setError(errMsg(error)); setLoading(false); return }
      const out = await Promise.all(data.map(async (s) => ({ ...s, qr: await QRCode.toDataURL('KEDIP:' + s.qr_id, { width: 220, margin: 1 }), photo: await photoUrl(s.photo_path) })))
      if (alive) { setCards(out); setLoading(false) }
    })()
    return () => { alive = false }
  }, [ids, kelas])

  const logo = publicUrl(settings?.logo_path)
  return (
    <div>
      <PageTitle title="Cetak Kartu Siswa" subtitle="Ukuran kartu 85,6 x 54 mm (CR80), 8 kartu per lembar A4" actions={<button className="btn-primary" disabled={!cards.length} onClick={() => window.print()}><Printer size={18} /> Cetak</button>} />
      <div className="no-print card mb-3">
        <label className="label">Pilih kelas</label>
        <select className="input" value={kelas} onChange={(e) => setSp(e.target.value ? { kelas: e.target.value } : {})}><option value="">- pilih kelas -</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      </div>
      <ErrorBox error={error} />
      {loading && <Loading text="Menyiapkan kartu..." />}
      <style>{`@media print { @page { size: A4; margin: 8mm; } main { padding: 0 !important; } }`}</style>
      <div className="flex flex-wrap gap-[4mm] print:gap-[3mm]">
        {cards.map((c) => (
          <div key={c.id} className="relative overflow-hidden rounded-[3mm] border border-slate-400 bg-white" style={{ width: '85.6mm', height: '54mm', breakInside: 'avoid' }}>
            <div className="flex items-center gap-2 bg-brand-700 px-3 py-1.5 text-white">
              <img src={logo || '/icon.svg'} alt="" className="h-7 w-7 rounded bg-white/90 object-contain p-0.5" />
              <div className="leading-tight"><div className="text-[10px] font-bold uppercase">Kartu Presensi Siswa</div><div className="text-[9px]">{settings?.school_name}</div></div>
            </div>
            <div className="flex gap-2 p-2.5">
              <div className="h-[22mm] w-[17mm] shrink-0 overflow-hidden rounded bg-slate-100">{c.photo ? <img src={c.photo} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-[8px] text-slate-400">Foto</div>}</div>
              <div className="min-w-0 flex-1 text-[10px] leading-snug">
                <div className="truncate text-[12px] font-extrabold uppercase text-slate-900">{c.full_name}</div>
                <div>NISN: <b>{c.nisn || '-'}</b></div>
                <div>Kelas: <b>{c.kedip_classes?.name || '-'}</b></div>
                <div className="mt-0.5 text-[8px] text-slate-500">Tahun ajaran {settings?.academic_year}</div>
              </div>
              <img src={c.qr} alt="QR" className="h-[24mm] w-[24mm] shrink-0 self-end" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
