import { useEffect, useState, useCallback } from 'react'
import KartuSettings from '../components/KartuSettings'
import { Save, Plus, Trash2, Copy, Cpu, HardDrive, DatabaseBackup, ScrollText, School, Clock, CalendarOff, MessageCircle } from 'lucide-react'
import { supabase, SUPABASE_URL, publicUrl, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { fmtBytes, fmtDate, fmtDateTime, downloadBlob, normalizeWa, cx, todayStr } from '../lib/utils'
import { fetchAll } from '../lib/hooks'
import { expandRange, groupHolidays, MAKS_HARI_LIBUR } from '../lib/holidays'
import BackupDrive from '../components/BackupDrive'
import HapusRiwayat from '../components/HapusRiwayat'
import KopSettings from '../components/KopSettings'
import { PageTitle, Loading, ErrorBox, Empty, Modal, Field, Confirm, Pager, useToast, Spinner } from '../components/ui'

const TABS = [['sekolah', 'Sekolah', School], ['presensi', 'Presensi', Clock], ['libur', 'Hari Libur', CalendarOff], ['wa', 'WhatsApp', MessageCircle], ['rfid', 'Perangkat RFID', Cpu], ['kuota', 'Kuota & Backup', HardDrive], ['log', 'Log Aktivitas', ScrollText]]
const DAYS = [[1, 'Senin'], [2, 'Selasa'], [3, 'Rabu'], [4, 'Kamis'], [5, 'Jumat'], [6, 'Sabtu'], [7, 'Minggu']]

function SettingsForm({ keys, children }) {
  const { settings, refreshSettings } = useAuth()
  const toast = useToast()
  const [f, setF] = useState(() => Object.fromEntries(keys.map((k) => [k, settings[k]])))
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    const patch = { ...f }
    if ('wa_help' in patch && patch.wa_help) { const n = normalizeWa(patch.wa_help); if (!n) { setBusy(false); return toast.error('Nomor WhatsApp bantuan tidak valid') } patch.wa_help = n }
    const { error } = await supabase.from('kedip_settings').update(patch).eq('id', 1)
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    await refreshSettings(); toast.ok('Pengaturan disimpan')
  }
  return (
    <div className="card"><div className="grid gap-3 sm:grid-cols-2">{children(f, (k, v) => setF((x) => ({ ...x, [k]: v })))}</div>
      <button className="btn-primary mt-4" disabled={busy} onClick={save}>{busy ? <Spinner /> : <Save size={18} />} Simpan</button></div>
  )
}

function Sekolah() {
  const { settings, refreshSettings } = useAuth()
  const toast = useToast()
  const [busy, setBusy] = useState(false)
  const upload = async (file) => {
    if (!file) return
    if (file.size > 2 * 1024 * 1024) return toast.error('Logo maksimal 2 MB')
    setBusy(true)
    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
    const path = `logo-${Date.now()}.${ext}`
    const { error } = await supabase.storage.from('kedip-public').upload(path, file, { contentType: file.type })
    if (error) { setBusy(false); return toast.error(errMsg(error)) }
    const old = settings.logo_path
    await supabase.from('kedip_settings').update({ logo_path: path }).eq('id', 1)
    if (old) await supabase.storage.from('kedip-public').remove([old])
    await refreshSettings(); setBusy(false); toast.ok('Logo diperbarui')
  }
  return (
    <div className="space-y-3">
      <div className="card flex flex-wrap items-center gap-4"><img src={publicUrl(settings.logo_path) || '/icon-512.png'} alt="Logo" className="h-20 w-20 rounded-xl border object-contain" />
        <div className="min-w-0 max-w-full"><div className="label">Logo sekolah (PNG/JPG, maks 2 MB)</div><input type="file" className="block w-full max-w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-100 file:px-3 file:py-2 file:font-semibold file:text-brand-800" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(e) => upload(e.target.files?.[0])} /></div></div>
      <SettingsForm keys={['school_name', 'school_address', 'principal_name', 'principal_nip', 'academic_year', 'semester']}>
        {(f, set) => <>
          <Field label="Nama sekolah"><input className="input" value={f.school_name} onChange={(e) => set('school_name', e.target.value)} /></Field>
          <Field label="Alamat sekolah"><input className="input" value={f.school_address} onChange={(e) => set('school_address', e.target.value)} /></Field>
          <Field label="Nama kepala sekolah"><input className="input" value={f.principal_name} onChange={(e) => set('principal_name', e.target.value)} /></Field>
          <Field label="NIP kepala sekolah"><input className="input" value={f.principal_nip} onChange={(e) => set('principal_nip', e.target.value)} /></Field>
          <Field label="Tahun ajaran" hint="Format 2026/2027"><input className="input" value={f.academic_year} onChange={(e) => set('academic_year', e.target.value)} pattern="[0-9]{4}/[0-9]{4}" /></Field>
          <Field label="Semester"><select className="input" value={f.semester} onChange={(e) => set('semester', Number(e.target.value))}><option value={1}>1 (Ganjil)</option><option value={2}>2 (Genap)</option></select></Field>
        </>}
      </SettingsForm>
      <KopSettings />
      <KartuSettings />
    </div>
  )
}

function Presensi() {
  return (
    <SettingsForm keys={['start_time', 'late_tolerance_min', 'attendance_mode', 'school_days', 'timezone', 'qr_login_enabled']}>
      {(f, set) => <>
        <Field label="Jam masuk"><input type="time" className="input" value={f.start_time.slice(0, 5)} onChange={(e) => set('start_time', e.target.value)} /></Field>
        <Field label="Batas keterlambatan (menit)" hint="Scan setelah jam masuk + batas ini dicatat Terlambat"><input type="number" min={0} max={240} className="input" value={f.late_tolerance_min} onChange={(e) => set('late_tolerance_min', Number(e.target.value))} /></Field>
        <Field label="Mode presensi"><select className="input" value={f.attendance_mode} onChange={(e) => set('attendance_mode', e.target.value)}><option value="QR">QR Code saja</option><option value="RFID">RFID saja</option><option value="GABUNGAN">Gabungan QR + RFID</option></select></Field>
        <Field label="Zona waktu"><select className="input" value={f.timezone} onChange={(e) => set('timezone', e.target.value)}><option value="Asia/Jakarta">WIB (Asia/Jakarta)</option><option value="Asia/Makassar">WITA (Asia/Makassar)</option><option value="Asia/Jayapura">WIT (Asia/Jayapura)</option></select></Field>
        <label className="flex min-h-[44px] items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={f.qr_login_enabled !== false} onChange={(e) => set('qr_login_enabled', e.target.checked)} /> Izinkan siswa masuk dengan memindai QR kartu (kamera HP). Matikan bila ada kartu yang bocor atau hilang massal.</label>
        <div className="sm:col-span-2"><span className="label">Hari sekolah (akhir pekan = tidak dicentang)</span><div className="flex flex-wrap gap-3">{DAYS.map(([n, l]) => <label key={n} className="flex min-h-[40px] items-center gap-1.5 text-sm"><input type="checkbox" checked={f.school_days.includes(n)} onChange={(e) => set('school_days', e.target.checked ? [...f.school_days, n].sort() : f.school_days.filter((x) => x !== n))} /> {l}</label>)}</div></div>
      </>}
    </SettingsForm>
  )
}

function Libur() {
  const toast = useToast()
  const [rows, setRows] = useState([]); const [d, setD] = useState(''); const [d2, setD2] = useState(''); const [n, setN] = useState(''); const [busy, setBusy] = useState(false)
  const load = useCallback(async () => { const { data } = await supabase.from('kedip_holidays').select('*').order('att_date', { ascending: false }).limit(500); setRows(data || []) }, [])
  useEffect(() => { load() }, [load])
  const groups = groupHolidays(rows)
  // Tanggal akhir kosong = libur satu hari. Diisi = libur berentang (mis. libur semester), satu baris per tanggal.
  const add = async () => {
    // Cukup satu tanggal terisi (kolom mana pun) = libur satu hari. Dua tanggal = rentang; bila terbalik, ditukar otomatis.
    let a = d || d2, z = d2 || d
    if (!a) return toast.error('Pilih tanggal libur terlebih dahulu')
    if (!n.trim()) return toast.error('Isi keterangan libur, mis. Libur Natal')
    if (z < a) [a, z] = [z, a]
    const dates = expandRange(a, z)
    if (dates.length === 0) return toast.error('Tanggal tidak valid')
    if (dates.length > MAKS_HARI_LIBUR) return toast.error(`Rentang terlalu panjang (maksimal ${MAKS_HARI_LIBUR} hari)`)
    setBusy(true)
    const { error } = await supabase.from('kedip_holidays').upsert(dates.map((x) => ({ att_date: x, name: n.trim() })))
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    toast.ok(dates.length > 1 ? `${dates.length} hari libur ditambahkan` : 'Hari libur ditambahkan')
    setD(''); setD2(''); setN(''); load()
  }
  const del = async (g) => {
    if (g.days > 1 && !window.confirm(`Hapus "${g.name}" (${g.days} hari, ${fmtDate(g.from, false)} sampai ${fmtDate(g.to, false)})?`)) return
    const { error } = await supabase.from('kedip_holidays').delete().gte('att_date', g.from).lte('att_date', g.to).eq('name', g.name)
    if (error) toast.error(errMsg(error)); else load()
  }
  return (
    <div className="card">
      <div className="mb-1 grid gap-2 sm:grid-cols-2">
        <label className="text-sm font-medium text-slate-600">Tanggal libur<input type="date" className="input mt-1" value={d} onChange={(e) => setD(e.target.value)} /></label>
        <label className="text-sm font-medium text-slate-600">Sampai tanggal <span className="font-normal text-slate-400">(hanya untuk libur beberapa hari, mis. libur semester)</span><input type="date" className="input mt-1" value={d2} onChange={(e) => setD2(e.target.value)} /></label>
      </div>
      <div className="mb-1 flex flex-wrap gap-2">
        <input className="input !w-auto flex-1" placeholder="Keterangan, mis. Libur Semester Ganjil" value={n} onChange={(e) => setN(e.target.value)} />
        <button className="btn-primary" onClick={add} disabled={busy}>{busy ? <Spinner /> : <Plus size={18} />} Tambah</button>
      </div>
      <div className="mb-3 flex flex-wrap gap-1.5 text-xs">
        {['Libur Semester Ganjil', 'Libur Semester Genap', 'Libur Kenaikan Kelas'].map((x) => <button key={x} type="button" className="rounded-full border border-brand-200 bg-brand-50 px-2.5 py-1 text-brand-800" onClick={() => setN(x)}>{x}</button>)}
      </div>
      {groups.length === 0 ? <Empty>Belum ada hari libur.</Empty> : groups.map((g) => (
        <div key={g.from + g.name} className="flex items-center justify-between border-t border-slate-100 py-2 text-sm">
          <span><b>{g.days > 1 ? `${fmtDate(g.from, false)} sampai ${fmtDate(g.to, false)}` : fmtDate(g.from)}</b> · {g.name}{g.days > 1 && <span className="ml-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">{g.days} hari</span>}</span>
          <button className="btn-ghost !px-2 text-red-600" onClick={() => del(g)} aria-label="Hapus"><Trash2 size={18} /></button>
        </div>
      ))}
    </div>
  )
}

function GatewayCred() {
  const toast = useToast()
  const [info, setInfo] = useState(null); const [url, setUrl] = useState(''); const [token, setToken] = useState(''); const [busy, setBusy] = useState(false); const [err, setErr] = useState(null)
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('kedip_wa_gateway_get')
    if (error) return setErr(errMsg(error))
    setInfo(data); setUrl(data.url || ''); setToken('')
  }, [])
  useEffect(() => { load() }, [load])
  const save = async () => {
    setBusy(true)
    const { error } = await supabase.rpc('kedip_wa_gateway_set', { p_url: url, p_token: token, p_clear: false })
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    toast.ok('Kredensial gateway disimpan'); load()
  }
  const clear = async () => {
    if (!window.confirm('Hapus URL dan token gateway dari aplikasi?')) return
    const { error } = await supabase.rpc('kedip_wa_gateway_set', { p_url: '', p_token: '', p_clear: true })
    if (error) return toast.error(errMsg(error)); toast.ok('Kredensial dihapus'); load()
  }
  if (err) return <ErrorBox error={err} />
  if (!info) return <Loading />
  return (
    <div className="card mt-3">
      <h2 className="mb-1 font-bold">Kredensial Gateway WhatsApp</h2>
      <p className="mb-3 text-sm text-slate-600">Tempel URL API dan token dari penyedia gateway di sini. Admin tidak perlu membuka database atau dashboard Supabase. Token disimpan di server, hanya dibaca fungsi pengirim, dan <b>tidak pernah ditampilkan kembali</b>.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="URL API gateway" hint="Harus diawali https://"><input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://api.penyedia.com/send" autoComplete="off" autoCapitalize="none" /></Field>
        <Field label="Token / API key" hint={info.token_set ? `Tersimpan (${info.token_hint || '••••'}). Kosongkan untuk tetap memakai token lama.` : 'Belum diisi'}><input className="input font-mono" type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder={info.token_set ? 'Token tersimpan' : 'Tempel token di sini'} autoComplete="new-password" /></Field>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button className="btn-primary" onClick={save} disabled={busy || !url.trim() || (!token.trim() && !info.token_set)}>{busy ? <Spinner /> : null} Simpan kredensial</button>
        {info.token_set && <button className="btn-secondary" onClick={clear}><Trash2 size={16} /> Hapus</button>}
        <span className={cx('text-sm', info.token_set && info.url ? 'text-green-700' : 'text-slate-500')}>{info.token_set && info.url ? '● Kredensial terisi' : '○ Belum lengkap'}</span>
      </div>
      <p className="mt-2 text-xs text-slate-500">Pengiriman otomatis baru berjalan bila Mode = GATEWAY dan kotak "Setujui pengiriman via Gateway" dicentang dan disimpan. Layanan gateway umumnya berbayar; itu keputusan sekolah.</p>
    </div>
  )
}

function WA() {
  return (<>
    <SettingsForm keys={['wa_mode', 'wa_gateway_enabled', 'wa_template', 'wa_help']}>
      {(f, set) => <>
        <Field label="Mode notifikasi"><select className="input" value={f.wa_mode} onChange={(e) => set('wa_mode', e.target.value)}><option value="LINK">LINK - buka WhatsApp, kirim manual</option><option value="GATEWAY">GATEWAY - API pihak ketiga</option></select></Field>
        <Field label="Nomor WhatsApp bantuan" hint="Tampil di halaman login"><input className="input" value={f.wa_help} onChange={(e) => set('wa_help', e.target.value)} inputMode="tel" /></Field>
        <div className="sm:col-span-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><label className="flex items-start gap-2"><input type="checkbox" className="mt-1" checked={f.wa_gateway_enabled} onChange={(e) => set('wa_gateway_enabled', e.target.checked)} />
          <span><b>Setujui pengiriman via Gateway.</b> Layanan gateway pihak ketiga umumnya berbayar. Isi URL dan token pada kartu "Kredensial Gateway WhatsApp" di bawah. Tidak aktif sebelum Anda menyetujui dan mengisi kredensial.</span></label></div>
        <div className="sm:col-span-2"><Field label="Templat pesan" hint="Variabel: {nama} {kelas} {tanggal} {status} {jam} {sekolah}"><textarea rows={3} className="input" value={f.wa_template} onChange={(e) => set('wa_template', e.target.value)} /></Field></div>
      </>}
    </SettingsForm>
    <GatewayCred />
  </>)
}

function Rfid() {
  const toast = useToast()
  const [rows, setRows] = useState([]); const [name, setName] = useState(''); const [created, setCreated] = useState(null); const [del, setDel] = useState(null)
  const load = useCallback(async () => { const { data } = await supabase.from('kedip_devices').select('id, name, active, last_seen, created_at').order('created_at'); setRows(data || []) }, [])
  useEffect(() => { load() }, [load])
  const create = async () => { if (!name.trim()) return; const { data, error } = await supabase.rpc('kedip_create_device', { p_name: name }); if (error) return toast.error(errMsg(error)); setCreated(data); setName(''); load() }
  const toggle = async (r) => { await supabase.from('kedip_devices').update({ active: !r.active }).eq('id', r.id); load() }
  const remove = async () => { await supabase.from('kedip_devices').delete().eq('id', del.id); setDel(null); load() }
  const endpoint = `${SUPABASE_URL}/functions/v1/rfid-scan`
  return (
    <div className="space-y-3">
      <div className="card"><p className="mb-2 text-sm text-slate-600">Setiap ESP32 memiliki kunci perangkat sendiri. Kunci hanya tampil sekali saat dibuat. Endpoint: <code className="break-all rounded bg-slate-100 px-1">{endpoint}</code></p>
        <div className="flex gap-2"><input className="input" placeholder="Nama perangkat, mis. Gerbang Utama" value={name} onChange={(e) => setName(e.target.value)} /><button className="btn-primary" onClick={create}><Plus size={18} /> Buat</button></div></div>
      <div className="card !p-0">{rows.length === 0 ? <Empty>Belum ada perangkat.</Empty> : rows.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 last:border-0"><div className="min-w-0 flex-1"><div className="font-semibold">{r.name} {!r.active && <span className="rounded bg-slate-200 px-1.5 text-xs">nonaktif</span>}</div><div className="text-xs text-slate-500">Terakhir terlihat: {r.last_seen ? fmtDateTime(r.last_seen) : 'belum pernah'}</div></div>
          <button className="btn-secondary !min-h-[40px]" onClick={() => toggle(r)}>{r.active ? 'Nonaktifkan' : 'Aktifkan'}</button><button className="btn-ghost !px-2 text-red-600" onClick={() => setDel(r)}><Trash2 size={18} /></button></div>))}</div>
      {created && <Modal title="Kunci perangkat dibuat" onClose={() => setCreated(null)} footer={<button className="btn-primary" onClick={() => setCreated(null)}>Saya sudah menyimpannya</button>}>
        <p className="mb-2 text-sm text-red-700">Salin kunci ini sekarang dan masukkan ke firmware ESP32. Kunci tidak dapat dilihat lagi.</p>
        <div className="flex items-center gap-2 rounded-xl bg-slate-100 p-3"><code className="min-w-0 flex-1 break-all text-sm">{created.key}</code><button className="btn-secondary !min-h-[36px]" onClick={() => { navigator.clipboard?.writeText(created.key); toast.ok('Disalin') }}><Copy size={16} /></button></div></Modal>}
      {del && <Confirm danger confirmText="Hapus perangkat" onCancel={() => setDel(null)} onConfirm={remove} message={<>Hapus perangkat <b>{del.name}</b>? ESP32 dengan kunci ini tidak dapat lagi mengirim presensi.</>} />}
    </div>
  )
}

function Kuota() {
  const toast = useToast()
  const [u, setU] = useState(null); const [error, setError] = useState(null); const [busy, setBusy] = useState(false)
  const [last, setLast] = useState(() => { try { return localStorage.getItem('kedip-last-backup') } catch { return null } })
  useEffect(() => { supabase.rpc('kedip_db_usage').then(({ data, error }) => error ? setError(errMsg(error)) : setU(data)) }, [])
  const LIM_DB = 500 * 1024 * 1024, LIM_ST = 1024 * 1024 * 1024
  const bar = (v, lim, label, note) => { const p = Math.min(100, (v / lim) * 100); return (
    <div className="mb-4"><div className="mb-1 flex justify-between text-sm"><b>{label}</b><span>{fmtBytes(v)} / {fmtBytes(lim)} ({p.toFixed(1)}%)</span></div><div className="h-3 rounded-full bg-slate-200"><div className={cx('h-3 rounded-full', p > 90 ? 'bg-red-600' : p > 70 ? 'bg-amber-500' : 'bg-emerald-600')} style={{ width: `${p}%` }} /></div>
      {p > 70 && <p className={cx('mt-1 text-sm font-semibold', p > 90 ? 'text-red-700' : 'text-amber-700')}>{p > 90 ? 'KRITIS: ' : 'Peringatan: '}kuota hampir penuh. Segera unduh backup dan kurangi data. Data lama tidak dihapus otomatis.</p>}
      {note && <p className="mt-1 text-xs text-slate-500">{note}</p>}</div>) }
  const backup = async () => {
    setBusy(true)
    try {
      // Kolom urut per tabel: kedip_settings & kedip_holidays tidak punya created_at.
      const ORDER_COL = { kedip_settings: 'id', kedip_holidays: 'att_date' }
      const tables = ['kedip_settings', 'kedip_classes', 'kedip_students', 'kedip_profiles', 'kedip_class_history', 'kedip_attendance', 'kedip_holidays', 'kedip_wa_logs']
      const out = { app: 'KEDIP', exported_at: new Date().toISOString(), version: __APP_VERSION__, tables: {} }
      for (const t of tables) out.tables[t] = await fetchAll(() => supabase.from(t).select('*').order(ORDER_COL[t] || 'created_at', { ascending: true, nullsFirst: true }))
      await downloadBlob(new Blob([JSON.stringify(out)], { type: 'application/json' }), `kedip-backup-${todayStr()}.json`)
      const now = new Date().toISOString(); try { localStorage.setItem('kedip-last-backup', now) } catch { /* abaikan */ } setLast(now)
      toast.ok('Backup diunduh. Simpan di tempat aman (Google Drive/flashdisk).')
    } catch (e) { toast.error('Backup gagal: ' + errMsg(e)) } finally { setBusy(false) }
  }
  const days = last ? Math.floor((Date.now() - new Date(last)) / 86400000) : null
  return (
    <div className="space-y-3">
      <ErrorBox error={error} />
      <div className="card"><h2 className="mb-3 font-bold">Pemantauan kuota Supabase Free Plan</h2>
        {!u ? <Loading /> : <>
          {bar(u.db_bytes, LIM_DB, 'Database (seluruh proyek)', `Termasuk aplikasi lain pada proyek yang sama. Data KEDIP saja: ${fmtBytes(u.kedip_bytes)}. Melebihi 500 MB membuat database read-only.`)}
          {bar(u.storage_bytes, LIM_ST, 'Storage foto & logo (KEDIP)', 'Foto dikompres otomatis sebelum diunggah.')}
          <p className="text-sm text-slate-600">Baris data: {u.rows.students} siswa · {u.rows.attendance} presensi · {u.rows.logs} log. Bandwidth (egress, batas 5 GB/bulan) dan 500.000 pemanggilan Edge Function dipantau di dashboard Supabase (Organization → Usage).</p></>}
      </div>
      <BackupDrive />
      <div className="card"><h2 className="mb-1 font-bold">Unduh backup ke perangkat (cadangan terakhir)</h2>
        <p className="mb-3 text-sm text-slate-600">Paket Free tidak menyediakan backup otomatis yang dapat dipulihkan sendiri. Unduh backup lengkap (JSON) secara berkala, minimal seminggu sekali. {last ? <>Backup terakhir dari perangkat ini: <b>{fmtDateTime(last)}</b>{days > 7 && <span className="font-semibold text-red-600"> ({days} hari lalu - segera cadangkan!)</span>}.</> : <b className="text-red-600">Belum pernah backup dari perangkat ini.</b>}</p>
        <button className="btn-primary" disabled={busy} onClick={backup}>{busy ? <Spinner /> : <DatabaseBackup size={18} />} Unduh backup lengkap</button></div>
    </div>
  )
}

function Log() {
  const { tz } = useAuth()
  const [reload, setReload] = useState(0); const [rows, setRows] = useState([]); const [page, setPage] = useState(0); const [total, setTotal] = useState(0); const [loading, setLoading] = useState(true)
  useEffect(() => { setLoading(true); supabase.from('kedip_activity_logs').select('*', { count: 'exact' }).order('id', { ascending: false }).range(page * 25, page * 25 + 24).then(({ data, count }) => { setRows(data || []); setTotal(count || 0); setLoading(false) }) }, [page, reload])
  return <div><div className="mb-2 flex flex-wrap items-center justify-between gap-2"><p className="text-xs text-slate-500">Log lama dihapus otomatis setelah 7 hari.</p><HapusRiwayat kind="activity" label="Hapus semua log" message="Semua log aktivitas akan dihapus permanen. Data siswa, presensi, dan akun tidak terpengaruh." onDone={() => { setPage(0); setReload((x) => x + 1) }} disabled={rows.length === 0} /></div><div className="card !p-0">{loading ? <Loading /> : rows.length === 0 ? <Empty>Belum ada log.</Empty> : rows.map((r) => <div key={r.id} className="border-b border-slate-100 px-3 py-2 text-sm"><b>{r.action}</b> · {r.entity.replace('kedip_', '')} <span className="text-xs text-slate-500">· {fmtDateTime(r.created_at, tz)}</span></div>)}<Pager page={page} pageSize={25} total={total} onPage={setPage} /></div></div>
}

export default function Pengaturan() {
  const [tab, setTab] = useState('sekolah')
  const View = { sekolah: Sekolah, presensi: Presensi, libur: Libur, wa: WA, rfid: Rfid, kuota: Kuota, log: Log }[tab]
  return (
    <div>
      <PageTitle title="Pengaturan" />
      <div className="mb-3 flex gap-1 overflow-x-auto pb-1">{TABS.map(([k, l, I]) => <button key={k} onClick={() => setTab(k)} className={cx('btn !min-h-[40px] shrink-0', tab === k ? 'bg-brand-700 text-white' : 'border border-slate-300 bg-white text-slate-600')}><I size={16} /> {l}</button>)}</div>
      <View key={tab} />
    </div>
  )
}
