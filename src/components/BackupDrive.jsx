import { useCallback, useEffect, useState } from 'react'
import { CloudUpload, RefreshCw, ShieldCheck, AlertTriangle, History } from 'lucide-react'
import { supabase, callFunction, errMsg } from '../lib/supabase'
import { fmtBytes, fmtDateTime, cx } from '../lib/utils'
import HapusRiwayat from './HapusRiwayat'
import { Loading, ErrorBox, Empty, useToast, Spinner, Modal, Field } from './ui'

const KIND = { MANUAL: 'Manual', OTOMATIS: 'Otomatis', PRA_RESTORE: 'Sebelum restore' }
const TONE = { BERHASIL: 'border-green-200 bg-green-50 text-green-800', GAGAL: 'border-red-200 bg-red-50 text-red-800', BERJALAN: 'border-brand-200 bg-brand-50 text-brand-800' }

const LBL = { kedip_students: 'Siswa', kedip_attendance: 'Presensi', kedip_classes: 'Kelas', kedip_profiles: 'Akun', kedip_class_history: 'Riwayat kelas', kedip_wa_logs: 'Log WA', kedip_files: 'Berkas', kedip_holidays: 'Hari libur', kedip_devices: 'Perangkat', kedip_settings: 'Pengaturan' }

function RestoreDialog({ backup, onClose, onDone }) {
  const toast = useToast()
  const [prev, setPrev] = useState(null)
  const [err, setErr] = useState(null)
  const [pw, setPw] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    callFunction('backup-run', { action: 'restore', mode: 'preview', backup_id: backup.id })
      .then((r) => setPrev(r.result)).catch((e) => setErr(errMsg(e)))
  }, [backup.id])
  const go = async () => {
    setBusy(true); setErr(null)
    try {
      const r = await callFunction('backup-run', { action: 'restore', mode: 'apply', backup_id: backup.id, password: pw, confirm })
      toast.ok('Pemulihan selesai. Backup pengaman sebelum pemulihan sudah dibuat.')
      onDone(r)
    } catch (e) { setErr(errMsg(e)); setBusy(false) }
  }
  const ok = prev && pw && confirm === 'PULIHKAN' && !busy
  return (
    <Modal title="Pulihkan dari backup" onClose={busy ? () => {} : onClose} footer={
      <>
        <button className="btn-secondary" onClick={onClose} disabled={busy}>Batal</button>
        <button className="btn-primary !bg-red-600" onClick={go} disabled={!ok}>{busy ? <Spinner /> : <History size={18} />} {busy ? 'Memulihkan…' : 'Pulihkan sekarang'}</button>
      </>}>
      <p className="mb-2 text-sm">Backup <b>{KIND[backup.kind] || backup.kind}</b> · {fmtDateTime(backup.started_at)}</p>
      <p className="mb-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2 text-sm text-amber-900"><AlertTriangle size={18} className="mt-0.5 shrink-0" />Data siswa, kelas, presensi, dan pengaturan akan <b>diganti</b> sesuai isi backup ini. Backup pengaman dibuat otomatis lebih dulu. Akun login dan kata sandi <b>tidak diubah</b>; log aktivitas dan riwayat backup tetap.</p>
      {!prev && !err && <Loading text="Memeriksa backup di Drive…" />}
      {prev && (
        <table className="mb-3 w-full text-sm">
          <thead><tr className="text-left text-xs text-slate-500"><th>Data</th><th className="text-right">Sekarang</th><th className="text-right">Setelah pulih</th></tr></thead>
          <tbody>{Object.keys(LBL).map((k) => <tr key={k} className="border-t border-brand-100"><td>{LBL[k]}</td><td className="text-right">{prev.current?.[k] ?? 0}</td><td className="text-right font-semibold">{prev.snapshot?.[k] ?? 0}</td></tr>)}</tbody>
        </table>
      )}
      {prev?.profiles_skipped_no_login > 0 && <p className="mb-3 text-xs text-amber-800">{prev.profiles_skipped_no_login} akun di backup sudah tidak punya login, tidak dipulihkan.</p>}
      <ErrorBox error={err} />
      {prev && (
        <div className="space-y-3">
          <Field label="Kata sandi Admin Anda"><input className="input" type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Field label="Ketik PULIHKAN untuk konfirmasi"><input className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoCapitalize="characters" /></Field>
        </div>
      )}
    </Modal>
  )
}

export default function BackupDrive() {
  const toast = useToast()
  const [rows, setRows] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [restoring, setRestoring] = useState(null)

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
        Backup otomatis berjalan setiap hari pukul 02:00 WIB (14 harian, 8 mingguan, 12 bulanan disimpan); backup manual tidak pernah dihapus otomatis. Pemulihan dari backup tersedia lewat tombol Pulihkan (khusus Admin).
      </p>
      {rows && (stale
        ? <p className="mb-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-2 text-sm font-semibold text-amber-800"><AlertTriangle size={18} className="mt-0.5 shrink-0" />{last ? `Backup berhasil terakhir ${days} hari lalu. Segera buat backup baru.` : 'Belum ada backup berhasil di Drive.'}</p>
        : <p className="mb-3 flex items-start gap-2 text-sm text-green-800"><ShieldCheck size={18} className="mt-0.5 shrink-0" />Backup berhasil terakhir: {fmtDateTime(last.verified_at || last.started_at)} ({days === 0 ? 'hari ini' : `${days} hari lalu`}).</p>)}
      <button className="btn-primary" disabled={busy} onClick={run}>{busy ? <Spinner /> : <CloudUpload size={18} />} {busy ? 'Membuat & memverifikasi…' : 'Backup sekarang'}</button>
      <ErrorBox error={error} />
      {restoring && <RestoreDialog backup={restoring} onClose={() => setRestoring(null)} onDone={() => { setRestoring(null); load() }} />}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">Riwayat backup yang gagal dihapus otomatis setelah 7 hari. Backup yang berhasil tidak ikut dihapus.</p>
        <HapusRiwayat kind="backup_fail" label="Hapus riwayat gagal" message="Semua catatan backup yang GAGAL akan dihapus. Backup yang berhasil (titik pemulihan di Drive) tidak terpengaruh." onDone={load} disabled={!rows || !rows.some((r) => r.status === 'GAGAL')} />
      </div>
      <div className="mt-2">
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
                {r.status === 'BERHASIL' && !r.rotated_at && <button className="btn-secondary mt-1 !min-h-[32px] !px-3 text-xs" onClick={() => setRestoring(r)}><History size={14} /> Pulihkan</button>}
                {r.status === 'GAGAL' && r.error && <div className="mt-0.5 break-words text-xs text-red-700">{r.error}</div>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
