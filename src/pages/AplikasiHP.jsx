import { useEffect, useState } from 'react'
import { Download, RefreshCw, ArrowUpCircle, CheckCircle2, AlertTriangle, Smartphone, History } from 'lucide-react'
import { useUpdate } from '../lib/useUpdate'
import { KedipUpdater, isNative } from '../lib/native'
import { useAuth } from '../lib/auth'
import { publicUrl } from '../lib/supabase'
import { fmtDate, fmtBytes, cx } from '../lib/utils'
import { PageTitle, Loading, Modal, Spinner } from '../components/ui'

function Row({ k, v }) { return <div className="flex justify-between gap-3 border-b border-slate-100 py-2 text-sm last:border-0"><span className="text-slate-500">{k}</span><span className="text-right font-semibold">{v}</span></div> }

export default function AplikasiHP() {
  const { settings } = useAuth()
  const u = useUpdate()
  const [checkMsg, setCheckMsg] = useState(null)
  const [modal, setModal] = useState(false)
  const [dl, setDl] = useState({ phase: 'idle', percent: 0, error: '', needPerm: false })

  useEffect(() => {
    if (!isNative) return
    let h
    KedipUpdater.addListener('progress', (e) => setDl((d) => ({ ...d, phase: 'downloading', percent: e.percent }))).then((x) => { h = x })
    const onVis = () => { if (!document.hidden) u.check() }
    document.addEventListener('visibilitychange', onVis)
    return () => { h?.remove(); document.removeEventListener('visibilitychange', onVis) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const m = u.manifest, ins = u.installed
  const apkVer = m?.apkVersion || m?.latestVersion
  const released = !!m?.apkUrl
  const status = !ins ? '...' : !isNative ? (released ? 'Versi web (selalu terbaru)' : 'APK belum dirilis') : u.forced ? 'Wajib diperbarui' : u.apkUpdate ? 'Pembaruan tersedia' : 'Sudah versi terbaru'
  const tone = u.forced ? 'text-red-600' : u.apkUpdate ? 'text-amber-600' : 'text-emerald-700'

  const doCheck = async () => {
    setCheckMsg(null)
    await u.check()
    setCheckMsg('done')
  }
  const startInstall = async () => {
    setDl({ phase: 'downloading', percent: 0, error: '', needPerm: false })
    try {
      const r = await KedipUpdater.downloadAndInstall({ url: m.apkUrl, sha256: m.apkSha256 })
      setDl({ phase: 'installer', percent: 100, error: '', needPerm: false, r })
    } catch (e) {
      const code = e?.code || ''
      setDl({ phase: 'error', percent: 0, needPerm: code === 'NEED_PERMISSION', error: e?.message || 'Gagal memperbarui' })
    }
  }

  const history = m?.history || []
  return (
    <div>
      <PageTitle title="Aplikasi HP" subtitle="Unduh dan perbarui aplikasi Android KEDIP" />
      <div className="card mb-3 text-center">
        <img src={publicUrl(settings?.logo_path) || '/icon.svg'} alt="Logo KEDIP" className="mx-auto h-20 w-20 rounded-2xl object-contain" />
        <h2 className="mt-2 text-2xl font-extrabold text-brand-800">KEDIP</h2>
        <p className="text-sm text-slate-500">Kehadiran Digital dan Informasi Presensi</p>
      </div>
      {u.loading && !m ? <Loading /> : (
        <div className="card mb-3">
          <Row k="Versi terpasang" v={ins ? (ins.native ? `${ins.versionName} (kode ${ins.versionCode})` : `Web ${__APP_VERSION__}`) : '-'} />
          <Row k="Versi terbaru" v={m ? `${apkVer}${m.apkVersionCode ? ` (kode ${m.apkVersionCode})` : ''}` : '-'} />
          <Row k="Tanggal pembaruan terakhir" v={m ? fmtDate(m.releaseDate) : '-'} />
          <Row k="Status aplikasi" v={<span className={tone}>{status}</span>} />
          {released && m.apkSize > 0 && <Row k="Ukuran APK" v={fmtBytes(m.apkSize)} />}
        </div>
      )}
      {u.error && <div className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-700">{u.error}. Periksa koneksi internet.</div>}
      {u.webStale && <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-sky-50 p-3 text-sm text-sky-900">Tampilan KEDIP versi baru tersedia (tanpa pasang ulang). <button className="btn-primary !min-h-[36px]" onClick={() => location.reload()}>Muat ulang sekarang</button></div>}

      <div className="grid gap-2 sm:grid-cols-3">
        {released ? (isNative
          ? <button className="btn-primary" onClick={() => (u.apkUpdate ? setModal(true) : null)} disabled={!u.apkUpdate}><Download size={18} /> Download Aplikasi</button>
          : <a className="btn-primary" href={m.apkUrl} rel="noopener"><Download size={18} /> Download Aplikasi (APK)</a>)
          : <button className="btn-primary" disabled><Download size={18} /> APK belum tersedia</button>}
        <button className="btn-secondary" onClick={doCheck} disabled={u.loading}>{u.loading ? <Spinner /> : <RefreshCw size={18} />} Periksa Pembaruan</button>
        <button className="btn-secondary" onClick={() => setModal(true)} disabled={!u.apkUpdate}><ArrowUpCircle size={18} /> Perbarui Aplikasi</button>
      </div>
      {isNative && !u.apkUpdate && released && <p className="mt-1 text-xs text-slate-500">Tombol Download aktif saat ada versi baru; aplikasi ini sudah terpasang.</p>}
      {!isNative && released && <p className="mt-1 text-xs text-slate-500">Pasang APK di HP Android: izinkan "Pasang aplikasi tidak dikenal" saat diminta. Pembaruan berikutnya dilakukan dari dalam aplikasi ini tanpa menghapus aplikasi lama.</p>}

      {checkMsg && !u.loading && !u.error && (
        <div className={cx('mt-3 rounded-xl p-3 text-sm', u.apkUpdate || u.webStale ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-800')}>
          {u.apkUpdate || u.webStale ? <><b className="flex items-center gap-1"><AlertTriangle size={16} /> Pembaruan tersedia: versi {u.apkUpdate ? apkVer : m.latestVersion}</b>
            <ul className="mt-1 list-disc pl-5">{(m.releaseNotes || []).map((n, i) => <li key={i}>{n}</li>)}</ul>
            {u.apkUpdate && <p className="mt-1">Tekan <b>Perbarui Aplikasi</b> untuk memasang di atas aplikasi lama.</p>}</>
            : <b className="flex items-center gap-1"><CheckCircle2 size={16} /> Aplikasi sudah menggunakan versi terbaru.</b>}
        </div>
      )}

      <div className="card mt-4 !p-0"><h2 className="flex items-center gap-2 p-4 pb-2 font-bold"><History size={18} /> Riwayat pembaruan</h2>
        {history.length === 0 && (m?.releaseNotes || []).length === 0 ? <p className="p-4 pt-0 text-sm text-slate-500">Belum ada riwayat.</p> : (
          (history.length ? history : [{ version: m.latestVersion, date: m.releaseDate, type: 'rilis', notes: m.releaseNotes }]).map((h) => (
            <div key={h.version + h.type} className="border-t border-slate-100 p-4 text-sm"><div className="flex justify-between"><b>Versi {h.version}</b><span className="text-slate-500">{fmtDate(h.date, false)} · {h.type}</span></div>
              <ul className="mt-1 list-disc pl-5 text-slate-600">{(h.notes || []).map((n, i) => <li key={i}>{n}</li>)}</ul></div>)))}
      </div>

      {modal && (
        <Modal title={`Perbarui ke versi ${apkVer}`} onClose={() => dl.phase !== 'downloading' && (setModal(false), setDl({ phase: 'idle', percent: 0, error: '', needPerm: false }))}
          footer={dl.phase === 'idle' || dl.phase === 'error' ? <><button className="btn-secondary" onClick={() => setModal(false)}>Nanti</button>
            {dl.needPerm ? <button className="btn-primary" onClick={() => KedipUpdater.openInstallSettings()}>Buka pengaturan izin</button> : <button className="btn-primary" onClick={startInstall}><ArrowUpCircle size={18} /> Unduh & pasang</button>}</>
            : dl.phase === 'installer' ? <button className="btn-primary" onClick={() => { setModal(false); u.check() }}>Tutup</button> : null}>
          <p className="mb-2 text-sm">Pembaruan dipasang <b>di atas aplikasi lama</b>. Data dan akun Anda tidak dihapus. Sumber unduhan: GitHub Releases (HTTPS), file diverifikasi dengan SHA-256 sebelum dipasang.</p>
          <ul className="mb-3 list-disc pl-5 text-sm text-slate-700">{(m.releaseNotes || []).map((n, i) => <li key={i}>{n}</li>)}</ul>
          {dl.phase === 'downloading' && <div><div className="mb-1 text-sm">Mengunduh... {dl.percent}%</div><div className="h-3 rounded-full bg-slate-200"><div className="h-3 rounded-full bg-brand-600 transition-all" style={{ width: `${dl.percent}%` }} /></div></div>}
          {dl.phase === 'installer' && <div className="rounded-xl bg-sky-50 p-3 text-sm text-sky-900"><b>Berkas terverifikasi. Penginstal Android dibuka.</b> Tekan "Perbarui/Pasang" pada layar Android. Pembaruan baru dianggap berhasil setelah versi terpasang berubah; buka kembali KEDIP lalu tekan Periksa Pembaruan.</div>}
          {dl.phase === 'error' && <div className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{dl.error}</div>}
        </Modal>
      )}
      <p className="mt-4 flex items-center gap-1 text-xs text-slate-400"><Smartphone size={12} /> Paket: {ins?.packageName || '-'}</p>
    </div>
  )
}
