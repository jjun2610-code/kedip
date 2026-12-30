import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { qrLink } from '../lib/qr'
import { FileDown } from 'lucide-react'
import { supabase, studentPhotoSrc, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { loadAssets } from '../lib/cardRender'
import { useCardAssets } from '../lib/cardAssets'
import { pdfCards, download, safeName } from '../lib/cardExport'
import { PageTitle, Loading, ErrorBox, Empty, Spinner, useToast } from '../components/ui'
import CardImages from '../components/CardImages'

export default function KartuSaya() {
  const { profile, settings } = useAuth()
  const toast = useToast()
  const [card, setCard] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [shared, setShared] = useState(null)
  const urls = useCardAssets(settings)
  useEffect(() => {
    let alive = true
    ;(async () => {
      if (!profile.student_id) { setError('Akun Anda belum terhubung ke data siswa. Hubungi admin sekolah.'); setLoading(false); return }
      const { data, error } = await supabase.from('kedip_students').select('id, full_name, nisn, qr_id, photo_path, photo_file_id, birth_place, birth_date').eq('id', profile.student_id).maybeSingle()
      if (error) { setError(errMsg(error)); setLoading(false); return }
      if (data && alive) setCard({ ...data, qr: await QRCode.toDataURL(qrLink(data.qr_id), { width: 300, margin: 1, errorCorrectionLevel: 'M' }), photo: await studentPhotoSrc(data) })
      if (alive) setLoading(false)
    })()
    return () => { alive = false }
  }, [profile.student_id])
  useEffect(() => { let a = true; setShared(null); if (urls) loadAssets(settings, urls).then((s) => a && setShared(s)); return () => { a = false } }, [urls, settings])
  const pdf = async () => {
    setBusy(true)
    try { download(await pdfCards([card], settings, urls), `Kartu_${safeName(card.nisn || card.full_name)}_2sisi.pdf`) } catch (e) { toast.error(errMsg(e)) } finally { setBusy(false) }
  }
  return (
    <div className="mx-auto max-w-3xl">
      <PageTitle title="Kartu Saya" subtitle="Tunjukkan kode QR ini saat presensi" actions={<button className="btn-primary" disabled={!card || !shared || busy} onClick={pdf}>{busy ? <Spinner /> : <FileDown size={18} />} PDF kartu</button>} />
      <ErrorBox error={error} />
      {loading || (card && !shared) ? <Loading /> : card ? <CardImages student={card} shared={shared} /> : <Empty>Data kartu tidak ditemukan.</Empty>}
    </div>
  )
}
