import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { Printer } from 'lucide-react'
import { supabase, publicUrl, studentPhotoSrc, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useClasses } from '../lib/hooks'
import { PageTitle, Loading, ErrorBox } from '../components/ui'
import StudentCard from '../components/StudentCard'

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
      let q = supabase.from('kedip_students').select('id, full_name, nisn, qr_id, photo_path, photo_file_id, kedip_classes(name)').eq('status', 'AKTIF').order('full_name').limit(300)
      if (ids) q = q.in('id', ids.split(',').slice(0, 100)); else q = q.eq('class_id', kelas)
      const { data, error } = await q
      if (error) { setError(errMsg(error)); setLoading(false); return }
      const out = await Promise.all(data.map(async (s) => ({ ...s, qr: await QRCode.toDataURL('KEDIP:' + s.qr_id, { width: 220, margin: 1 }), photo: await studentPhotoSrc(s) })))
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
        {cards.map((c) => <StudentCard key={c.id} c={c} settings={settings} logo={logo} />)}
      </div>
    </div>
  )
}
