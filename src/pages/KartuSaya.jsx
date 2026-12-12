import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { Printer } from 'lucide-react'
import { supabase, publicUrl, studentPhotoSrc, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { PageTitle, Loading, ErrorBox, Empty } from '../components/ui'
import StudentCard from '../components/StudentCard'

export default function KartuSaya() {
  const { profile, settings } = useAuth()
  const [card, setCard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  useEffect(() => {
    let alive = true
    ;(async () => {
      const { data, error } = await supabase.from('kedip_students').select('id, full_name, nisn, qr_id, photo_path, photo_file_id, kedip_classes(name)').eq('id', profile.student_id).maybeSingle()
      if (error) { setError(errMsg(error)); setLoading(false); return }
      if (data && alive) setCard({ ...data, qr: await QRCode.toDataURL('KEDIP:' + data.qr_id, { width: 220, margin: 1 }), photo: await studentPhotoSrc(data) })
      if (alive) setLoading(false)
    })()
    return () => { alive = false }
  }, [profile.student_id])
  return (
    <div>
      <PageTitle title="Kartu Saya" subtitle="Tunjukkan kode QR ini saat presensi" actions={<button className="btn-primary" disabled={!card} onClick={() => window.print()}><Printer size={18} /> Cetak</button>} />
      <ErrorBox error={error} />
      {loading ? <Loading /> : card ? <div className="overflow-x-auto pb-2"><style>{`@media print { @page { size: A4; margin: 8mm; } main { padding: 0 !important; } }`}</style><StudentCard c={card} settings={settings} logo={publicUrl(settings?.logo_path)} /></div> : <Empty>Data kartu tidak ditemukan.</Empty>}
    </div>
  )
}
