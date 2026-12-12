import { useEffect, useState, useCallback } from 'react'
import { Plus, KeyRound, Trash2, Power, Pencil, UsersRound, Printer } from 'lucide-react'
import { supabase, callFunction, errMsg } from '../lib/supabase'
import { useClasses } from '../lib/hooks'
import { PageTitle, Loading, ErrorBox, Empty, Modal, Field, Confirm, useToast, Spinner } from '../components/ui'
import { cx } from '../lib/utils'

const ROLES = [['GURU', 'Guru'], ['TU', 'TU'], ['ADMIN', 'Admin'], ['SISWA', 'Siswa']]
const PERMS = [['siswa', 'Kelola data siswa'], ['kelas', 'Kelola kelas'], ['presensi', 'Kelola presensi & hari libur']]

function UserForm({ user, onClose, onSaved }) {
  const toast = useToast()
  const [f, setF] = useState({ username: user?.username || '', full_name: user?.full_name || '', role: user?.role || 'GURU', nip: user?.nip || '', phone: user?.phone || '', password: '', permissions: user?.permissions || [], student_id: user?.student_id || '' })
  const [busy, setBusy] = useState(false)
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }))
  const save = async () => {
    setBusy(true)
    try {
      if (user) {
        const { error } = await supabase.from('kedip_profiles').update({ full_name: f.full_name.trim(), nip: f.nip || null, phone: f.phone || null, permissions: f.role === 'TU' ? f.permissions : [], role: f.role }).eq('id', user.id)
        if (error) throw error
      } else {
        await callFunction('admin-users', { action: 'create', ...f, username: f.username.trim().toLowerCase() })
      }
      toast.ok('Akun disimpan'); onSaved()
    } catch (e) { toast.error(errMsg(e)) } finally { setBusy(false) }
  }
  return (
    <Modal title={user ? 'Edit Akun' : 'Tambah Akun'} onClose={onClose} footer={<><button className="btn-secondary" onClick={onClose}>Batal</button><button className="btn-primary" disabled={busy} onClick={save}>{busy && <Spinner />} Simpan</button></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Nama lengkap *"><input className="input" value={f.full_name} onChange={(e) => set('full_name', e.target.value)} /></Field>
        <Field label="Username *" hint="Huruf kecil, angka, titik, strip"><input className="input" disabled={!!user} value={f.username} onChange={(e) => set('username', e.target.value.toLowerCase())} autoCapitalize="none" /></Field>
        <Field label="Peran"><select className="input" value={f.role} disabled={!!user && user.role === 'SISWA'} onChange={(e) => set('role', e.target.value)}>{ROLES.filter(([k]) => user || k !== 'SISWA').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
        {!user && <Field label="Password awal *" hint="Minimal 8 karakter"><input className="input" type="text" value={f.password} onChange={(e) => set('password', e.target.value)} autoComplete="off" /></Field>}
        <Field label="NIP"><input className="input" value={f.nip} onChange={(e) => set('nip', e.target.value)} /></Field>
        <Field label="No. telepon"><input className="input" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
        {f.role === 'TU' && (
          <div className="sm:col-span-2"><span className="label">Kewenangan TU (ditentukan Admin)</span>
            {PERMS.map(([k, l]) => <label key={k} className="flex min-h-[40px] items-center gap-2 text-sm"><input type="checkbox" checked={f.permissions.includes(k)} onChange={(e) => set('permissions', e.target.checked ? [...f.permissions, k] : f.permissions.filter((x) => x !== k))} /> {l}</label>)}</div>
        )}
      </div>
    </Modal>
  )
}

export default function Guru() {
  const toast = useToast()
  const { classes } = useClasses()
  const [tab, setTab] = useState('GURU')
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [form, setForm] = useState(null)
  const [pw, setPw] = useState(null)
  const [newPw, setNewPw] = useState('')
  const [del, setDel] = useState(null)
  const [busy, setBusy] = useState(false)
  const [bulkClass, setBulkClass] = useState('')
  const [creds, setCreds] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase.from('kedip_profiles').select('*').eq('role', tab).order('full_name').limit(500)
    if (error) setError(errMsg(error)); else { setRows(data); setError(null) }
    setLoading(false)
  }, [tab])
  useEffect(() => { load() }, [load])

  const act = async (fn, okMsg) => { setBusy(true); try { await fn(); toast.ok(okMsg); load() } catch (e) { toast.error(errMsg(e)) } finally { setBusy(false); setPw(null); setDel(null) } }
  const bulk = async () => {
    setBusy(true)
    try {
      const { data: studs, error } = await supabase.from('kedip_students').select('id').eq('class_id', bulkClass).eq('status', 'AKTIF')
      if (error) throw error
      const r = await callFunction('admin-users', { action: 'bulk_student_accounts', student_ids: studs.map((s) => s.id) })
      setCreds(r); load()
    } catch (e) { toast.error(errMsg(e)) } finally { setBusy(false) }
  }

  return (
    <div>
      <PageTitle title="Data Guru & Akun" subtitle="Kelola akun Admin, Guru, TU, dan Siswa" actions={tab !== 'SISWA' && <button className="btn-primary" onClick={() => setForm({})}><Plus size={18} /> Tambah akun</button>} />
      <div className="mb-3 flex gap-1 overflow-x-auto">{ROLES.map(([k, v]) => <button key={k} onClick={() => setTab(k)} className={cx('btn !min-h-[40px]', tab === k ? 'bg-brand-700 text-white' : 'bg-white text-slate-600 border border-slate-300')}>{v}</button>)}</div>
      {tab === 'SISWA' && (
        <div className="card mb-3">
          <p className="mb-2 text-sm text-slate-600">Buat akun siswa massal untuk satu kelas. Username = NISN, password acak dibuat otomatis dan hanya ditampilkan sekali (dapat dicetak).</p>
          <div className="flex gap-2"><select className="input" value={bulkClass} onChange={(e) => setBulkClass(e.target.value)}><option value="">- pilih kelas -</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
            <button className="btn-primary" disabled={!bulkClass || busy} onClick={bulk}>{busy ? <Spinner /> : <UsersRound size={18} />} Buat akun</button></div>
        </div>
      )}
      <ErrorBox error={error} onRetry={load} />
      <div className="card !p-0">
        {loading ? <Loading /> : rows.length === 0 ? <Empty>Belum ada akun.</Empty> : rows.map((u) => (
          <div key={u.id} className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-3 last:border-0">
            <div className="min-w-0 flex-1 basis-48"><div className="truncate font-semibold">{u.full_name} {!u.active && <span className="ml-1 rounded bg-slate-200 px-1.5 text-xs">nonaktif</span>}</div>
              <div className="text-xs text-slate-500">@{u.username}{u.nip ? ` · NIP ${u.nip}` : ''}{u.role === 'TU' ? ` · izin: ${(u.permissions || []).join(', ') || 'tidak ada'}` : ''}</div></div>
            <div className="flex gap-1">
              {tab !== 'SISWA' && <button className="btn-ghost !px-2" title="Edit" onClick={() => setForm(u)}><Pencil size={18} /></button>}
              <button className="btn-ghost !px-2" title="Reset password" onClick={() => { setPw(u); setNewPw('') }}><KeyRound size={18} /></button>
              <button className="btn-ghost !px-2" title={u.active ? 'Nonaktifkan' : 'Aktifkan'} onClick={() => act(() => callFunction('admin-users', { action: 'set_active', id: u.id, active: !u.active }), 'Status akun diubah')}><Power size={18} className={u.active ? 'text-emerald-600' : 'text-slate-400'} /></button>
              <button className="btn-ghost !px-2 text-red-600" title="Hapus" onClick={() => setDel(u)}><Trash2 size={18} /></button>
            </div>
          </div>
        ))}
      </div>
      {form && <UserForm user={form.id ? form : null} onClose={() => setForm(null)} onSaved={() => { setForm(null); load() }} />}
      {pw && <Modal title={`Reset password: ${pw.full_name}`} onClose={() => setPw(null)} footer={<><button className="btn-secondary" onClick={() => setPw(null)}>Batal</button><button className="btn-primary" disabled={newPw.length < 8 || busy} onClick={() => act(() => callFunction('admin-users', { action: 'reset_password', id: pw.id, password: newPw }), 'Password diubah; pengguna keluar dari semua perangkat')}>Simpan</button></>}>
        <Field label="Password baru" hint="Minimal 8 karakter"><input className="input" value={newPw} onChange={(e) => setNewPw(e.target.value)} autoComplete="off" /></Field></Modal>}
      {del && <Confirm danger confirmText="Hapus akun" busy={busy} onCancel={() => setDel(null)} onConfirm={() => act(() => callFunction('admin-users', { action: 'delete', id: del.id }), 'Akun dihapus')} message={<>Hapus akun <b>{del.full_name}</b>? Pengguna tidak dapat masuk lagi. Data siswa/presensi tidak ikut terhapus.</>} />}
      {creds && (
        <Modal wide title="Akun siswa dibuat" onClose={() => setCreds(null)} footer={<><button className="btn-secondary" onClick={() => window.print()}><Printer size={16} /> Cetak</button><button className="btn-primary" onClick={() => setCreds(null)}>Tutup</button></>}>
          <p className="mb-2 rounded-xl bg-amber-50 p-2 text-sm text-amber-800">Simpan/cetak sekarang. Password tidak dapat dilihat lagi.</p>
          <table className="w-full text-sm"><thead><tr><th className="th">Nama</th><th className="th">Username</th><th className="th">Password</th></tr></thead><tbody>{creds.created.map((c) => <tr key={c.username} className="border-t"><td className="td">{c.nama}</td><td className="td font-mono">{c.username}</td><td className="td font-mono">{c.password}</td></tr>)}</tbody></table>
          {creds.skipped.length > 0 && <p className="mt-2 text-xs text-slate-500">Dilewati: {creds.skipped.join('; ')}</p>}
        </Modal>
      )}
    </div>
  )
}
