import { useEffect, useState } from 'react'
import { Download } from 'lucide-react'
import { loadAssets, renderStudent, toBlob } from '../lib/cardRender'
import { download, safeName } from '../lib/cardExport'

// Pratinjau depan/belakang satu siswa (resolusi layar) + unduh JPG resolusi cetak (300 dpi)
export default function CardImages({ student, settings, urls, shared }) {
  const [img, setImg] = useState(null)
  useEffect(() => {
    let alive = true, a = null, b = null
    ;(async () => {
      const r = await renderStudent(student, shared, 6)
      const [f, k] = await Promise.all([toBlob(r.front, 0.85), toBlob(r.back, 0.85)])
      a = URL.createObjectURL(f); b = URL.createObjectURL(k)
      if (alive) setImg({ front: a, back: b })
    })()
    return () => { alive = false; if (a) URL.revokeObjectURL(a); if (b) URL.revokeObjectURL(b) }
  }, [student, shared])
  const save = async (side) => {
    const r = await renderStudent(student, shared, 11.81)
    download(await toBlob(side === 'front' ? r.front : r.back, 0.95), `Kartu_${safeName(student.nisn || student.full_name)}_${side === 'front' ? 'depan' : 'belakang'}.jpg`)
  }
  return (
    <div className="card !p-3">
      <div className="mb-2 truncate text-sm font-semibold">{student.full_name}</div>
      <div className="grid gap-2 sm:grid-cols-2">
        {['front', 'back'].map((s) => (
          <div key={s}>
            {img ? <img src={img[s]} alt={s === 'front' ? 'Kartu depan' : 'Kartu belakang'} className="w-full rounded-lg border border-slate-300 shadow-sm" style={{ aspectRatio: '85.6 / 53.98' }} /> : <div className="w-full animate-pulse rounded-lg bg-brand-50" style={{ aspectRatio: '85.6 / 53.98' }} />}
            <button className="btn-secondary mt-1 w-full !min-h-[36px] text-xs" onClick={() => save(s)}><Download size={14} /> JPG {s === 'front' ? 'depan' : 'belakang'}</button>
          </div>
        ))}
      </div>
    </div>
  )
}
