import { useCallback, useEffect, useState } from 'react'
import { CloudUpload, RefreshCw, ShieldCheck, AlertTriangle } from 'lucide-react'
import { supabase, callFunction, errMsg } from '../lib/supabase'
import { fmtBytes, fmtDateTime, cx } from '../lib/utils'
import { Loading, ErrorBox, Empty, useToast, Spinner } from './ui'

const KIND = { MANUAL: 'Manual', OTOMATIS: 'Otomatis', PRA_RESTORE: 'Sebelum restore' }
const TONE = { BERHASIL: 'border-green-200 bg-green-50 text-green-800', GAGAL: 'border-red-200 bg-red-50 text-red-800', BERJALAN: 'border-brand-200 bg-brand-50 text-brand-800' }

export default function BackupDrive() {
  const toast = useToast()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('kedip_backups')
      .select('id, kind, status, size_bytes, verified_at, started_at, finished_at, error, rotated_at, row_counts')
      .order('started_at', { ascending: false }).limit(15)
    if (error) setError(errMsg(error)); else { setRows(data || []); setError(null) }
  }, [])
  useEffect(() => { load() }, [load])

  const run = async () => {
    setBusy(true)
    try {
      const r = await callFunction('backup-run', {})
      toast.ok(`Backup berhasil dan terverifikasi dari Drive (${fmtBytes(r.size_bytes)}).`)
    } catch (e) { toast.error('Backup GAGAL: ' + errMsg(e)) }
    finally { setBusy(false); load() }
  }

  const last = (rows || []).find((r) => r.status === 'BERHASIL')
  const days = last ? Math.floor((Date.now() - new Date(last.verified_at || last.started_at)) / 86400000) : null
  const stale = !last || days > 2

  return (
    <div className="card">
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">Backup ke Google Drive</h2>
        <button className="btn-secondary !min-h-[36px] !px-3" onClick={load} aria-label="Muat ulang riwayat"><RefreshCw size={16} /></button>
      </div>
      <p className="mb-3 text-sm text-slate-600">
        Setiap backup diunggah ke Drive privat, lalu <b>diunduh ulang dan diperiksa</b> (ukuran, hash, isi, jumlah baris) sebelum dinyatakan berhasil.
        Backup otomatis berjalan setiap hari pukul 02:00 WIB (14 harian, 8 mingguan, 12 bulanan disimpan); backup manual tidak pernah dihapus otomatis. Pemulihan (restore) belum tersedia.
      </p>
      {rows && (stale
        ? <p className="mb-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2 text-sm font-semibold text-amber-800"><AlertTriangle size={18} className="mt-0.5 shrink-0" />{last ? `Backup berhasil terakhir ${days} hari lalu. Segera buat backup baru.` : 'Belum ada backup berhasil di Drive.'}</p>
        : <p className="mb-3 flex items-start gap-2 text-sm text-green-800"><ShieldCheck size={18} className="mt-0.5 shrink-0" />Backup berhasil terakhir: {fmtDateTime(last.verified_at || last.started_at)} ({days === 0 ? 'hari ini' : `${days} hari lalu`}).</p>)}
      <button className="btn-primary" disabled={busy} onClick={run}>{busy ? <Spinner /> : <CloudUpload size={18} />} {busy ? 'Membuat & memverifikasi…' : 'Backup sekarang'}</button>
      <ErrorBox error={error} />
      <div className="mt-4">
        {!rows ? <Loading /> : rows.length === 0 ? <Empty>Belum ada riwayat backup.</Empty> : (
          <ul className="divide-y divide-brand-100">
            {rows.map((r) => (
              <li key={r.id} className="py-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className={cx('inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold', TONE[r.status] || TONE.BERJALAN)}>{r.status}</span>
                  <span className="font-semibold">{KIND[r.kind] || r.kind}</span>
                  <span className="text-slate-500">{fmtDateTime(r.started_at)}</span>
                  {r.size_bytes != null && <span className="text-slate-500">· {fmtBytes(r.size_bytes)}</span>}
                  {r.rotated_at && <span className="text-xs text-slate-400">dirotasi</span>}
                </div>
                {r.status === 'BERHASIL' && r.row_counts && <div className="mt-0.5 text-xs text-slate-500">Terverifikasi · {r.row_counts.kedip_students ?? 0} siswa · {r.row_counts.kedip_attendance ?? 0} presensi · {r.row_counts.kedip_profiles ?? 0} akun</div>}
                {r.status === 'GAGAL' && r.error && <div className="mt-0.5 break-words text-xs text-red-700">{r.error}</div>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
