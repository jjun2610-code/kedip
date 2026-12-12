import { useEffect, useState, useCallback, useMemo } from 'react'
import { Plus, Pencil, Trash2, ArrowRightLeft, GraduationCap, History } from 'lucide-react'
import { supabase, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useClasses, useTeachers } from '../lib/hooks'
import { PageTitle, Loading, ErrorBox, Empty, Modal, Field, Confirm, useToast, Spinner, Avatar } from '../components/ui'

function ClassForm({ cls, teachers, year, onClose, onSaved }) {
  const toast = useToast()
  const [f, setF] = useState({ name: cls?.name || '', grade: cls?.grade || 1, homeroom_teacher_id: cls?.homeroom_teacher_id || '', active: cls?.active ?? true })
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!f.name.trim()) return toast.error('Nama kelas wajib diisi')
    setBusy(true)
    const row = { name: f.name.trim(), grade: Number(f.grade), homeroom_teacher_id: f.homeroom_teacher_id || null, active: f.active }
    const { error } = cls ? await supabase.from('kedip_classes').update(row).eq('id', cls.id) : await supabase.from('kedip_classes').insert({ ...row, academic_year: year })
    setBusy(false)
    if (error) return toast.error(/duplicate/.test(error.message) ? 'Nama kelas sudah ada' : errMsg(error))
    toast.ok('Kelas disimpan'); onSaved()
  }
  return (
    <Modal title={cls ? 'Edit Kelas' : 'Tambah Kelas'} onClose={onClose} footer={<><button className="btn-secondary" onClick={onClose}>Batal</button><button className="btn-primary" disabled={busy} onClick={save}>{busy && <Spinner />} Simpan</button></>}>
      <div className="grid gap-3">
        <Field label="Nama kelas" hint="Contoh: 1A, 2B"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={20} /></Field>
        <Field label="Tingkat"><select className="input" value={f.grade} onChange={(e) => setF({ ...f, grade: e.target.value })}>{[1, 2, 3, 4, 5, 6].map((g) => <option key={g} value={g}>Kelas {g}</option>)}</select></Field>
        <Field label="Wali kelas"><select className="input" value={f.homeroom_teacher_id} onChange={(e) => setF({ ...f, homeroom_teacher_id: e.target.value })}><option value="">- belum ditentukan -</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}</select></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Kelas aktif</label>
      </div>
    </Modal>
  )
}

function Members({ cls, classes, onClose, onChanged }) {
  const toast = useToast()
  const { can } = useAuth()
  const [students, setStudents] = useState([])
  const [sel, setSel] = useState(new Set())
  const [to, setTo] = useState('')
  const [hist, setHist] = useState(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => { const { data } = await supabase.from('kedip_students').select('id, full_name, nisn, photo_path, photo_file_id').eq('class_id', cls.id).eq('status', 'AKTIF').order('full_name'); setStudents(data || []) }, [cls.id])
  useEffect(() => { load() }, [load])
  const move = async () => {
    setBusy(true)
    const { data, error } = await supabase.rpc('kedip_move_students', { p_ids: [...sel], p_to: to, p_note: '' })
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    toast.ok(`${data} siswa dipindahkan`); setSel(new Set()); load(); onChanged()
  }
  const showHist = async (s) => {
    const { data } = await supabase.from('kedip_class_history').select('*').eq('student_id', s.id).order('created_at', { ascending: false })
    setHist({ s, rows: data || [] })
  }
  return (
    <Modal wide title={`Siswa kelas ${cls.name} (${students.length})`} onClose={onClose}>
      {can('siswa') && (
        <div className="mb-3 flex flex-wrap gap-2">
          <select className="input !w-auto" value={to} onChange={(e) => setTo(e.target.value)}><option value="">Pindahkan ke...</option>{classes.filter((c) => c.id !== cls.id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <button className="btn-primary" disabled={!sel.size || !to || busy} onClick={move}><ArrowRightLeft size={16} /> Pindahkan {sel.size || ''} siswa</button>
        </div>
      )}
      {students.length === 0 ? <Empty>Belum ada siswa.</Empty> : students.map((s) => (
        <div key={s.id} className="flex items-center gap-3 border-b border-slate-100 py-2 last:border-0">
          {can('siswa') && <input type="checkbox" className="h-5 w-5" checked={sel.has(s.id)} onChange={(e) => { const n = new Set(sel); e.target.checked ? n.add(s.id) : n.delete(s.id); setSel(n) }} aria-label={`Pilih ${s.full_name}`} />}
          <Avatar path={s.photo_path} fileId={s.photo_file_id} name={s.full_name} size={32} /><div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{s.full_name}</div><div className="text-xs text-slate-500">{s.nisn || '-'}</div></div>
          <button className="btn-ghost !px-2" title="Riwayat kelas" onClick={() => showHist(s)}><History size={18} /></button>
        </div>
      ))}
      {hist && <Modal title={`Riwayat kelas: ${hist.s.full_name}`} onClose={() => setHist(null)}>{hist.rows.length === 0 ? <Empty>Belum ada riwayat perpindahan.</Empty> : hist.rows.map((h) => <div key={h.id} className="border-b border-slate-100 py-2 text-sm"><b>{h.class_name}</b> ({h.academic_year || '-'}) - {h.note}<div className="text-xs text-slate-500">{new Date(h.created_at).toLocaleDateString('id-ID')}</div></div>)}</Modal>}
    </Modal>
  )
}

function Promote({ classes, year, onClose, onDone }) {
  const toast = useToast()
  const [counts, setCounts] = useState(null)
  const [map, setMap] = useState({})
  const [newYear, setNewYear] = useState(() => { const [a] = year.split('/'); return `${Number(a) + 1}/${Number(a) + 2}` })
  const [confirm, setConfirm] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState(null)
  const active = useMemo(() => classes.filter((c) => c.active), [classes])

  useEffect(() => {
    (async () => {
      const { data } = await supabase.from('kedip_students').select('class_id').eq('status', 'AKTIF').not('class_id', 'is', null).limit(5000)
      const c = {}; data?.forEach((r) => { c[r.class_id] = (c[r.class_id] || 0) + 1 }); setCounts(c)
    })()
    const m = {}
    active.forEach((c) => {
      if (c.grade >= 6) { m[c.id] = null; return }
      const letter = c.name.replace(/^\d+/, '')
      const t = active.find((x) => x.grade === c.grade + 1 && x.name.replace(/^\d+/, '') === letter) || active.find((x) => x.grade === c.grade + 1)
      m[c.id] = t ? t.id : undefined
    })
    setMap(m)
  }, [active])

  const rows = active.map((c) => ({ c, n: counts?.[c.id] || 0, to: map[c.id] })).filter((r) => r.n > 0 || true)
  const bad = rows.filter((r) => r.n > 0 && r.to === undefined)
  const total = rows.reduce((a, r) => a + r.n, 0)
  const run = async () => {
    setBusy(true)
    const payload = rows.filter((r) => r.n > 0).map((r) => ({ from: r.c.id, to: r.to || null }))
    const { data, error } = await supabase.rpc('kedip_promote_apply', { p_map: payload, p_new_year: newYear })
    setBusy(false)
    if (error) return toast.error(errMsg(error))
    setResult(data); onDone()
  }
  // urutan penting: proses dari kelas tertinggi agar siswa yang baru naik tidak ikut naik dua kali
  return (
    <Modal wide title="Kenaikan Kelas Massal" onClose={onClose} footer={result ? <button className="btn-primary" onClick={onClose}>Selesai</button> : <><button className="btn-secondary" onClick={onClose}>Batal</button><button className="btn-danger" disabled={!!bad.length || !total || !counts} onClick={() => setConfirm(true)}>Proses kenaikan kelas</button></>}>
      {result ? <div className="rounded-xl bg-emerald-50 p-4 text-emerald-800">Selesai. Naik kelas: <b>{result.moved}</b> siswa · Lulus (diarsipkan): <b>{result.graduated}</b> siswa. Tahun ajaran diubah ke {newYear}.</div> : (
        <>
          <Field label="Tahun ajaran baru"><input className="input" value={newYear} onChange={(e) => setNewYear(e.target.value)} placeholder="2027/2028" /></Field>
          <h3 className="mb-1 mt-3 font-bold">Pratinjau (belum ada perubahan data)</h3>
          {!counts ? <Loading /> : (
            <table className="w-full text-sm"><thead><tr><th className="th">Kelas asal</th><th className="th">Siswa</th><th className="th">Tujuan</th></tr></thead>
              <tbody>{rows.map((r) => (
                <tr key={r.c.id} className="border-t border-slate-100"><td className="td font-semibold">{r.c.name}</td><td className="td">{r.n}</td>
                  <td className="td"><select className="input !min-h-[36px]" value={r.to === null ? 'LULUS' : r.to || ''} onChange={(e) => setMap({ ...map, [r.c.id]: e.target.value === 'LULUS' ? null : e.target.value || undefined })}>
                    <option value="">- pilih tujuan -</option><option value="LULUS">LULUS (arsip lulusan)</option>{active.filter((x) => x.id !== r.c.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></td></tr>))}</tbody></table>
          )}
          {bad.length > 0 && <p className="mt-2 text-sm text-red-700">Kelas {bad.map((b) => b.c.name).join(', ')} belum memiliki tujuan. Buat kelas tingkat berikutnya atau pilih tujuan manual.</p>}
          <p className="mt-2 text-xs text-slate-500">Setiap siswa dicatat di riwayat kelas. Data presensi lama tidak berubah. Pastikan semua kelas tujuan sudah dibuat sebelum memproses.</p>
        </>
      )}
      {confirm && !result && (
        <Modal title="Konfirmasi kenaikan kelas" onClose={() => setConfirm(false)} footer={<><button className="btn-secondary" onClick={() => setConfirm(false)}>Batal</button><button className="btn-danger" disabled={typed !== 'NAIK' || busy} onClick={() => { setConfirm(false); run() }}>Ya, proses {total} siswa</button></>}>
          <p className="mb-2 text-sm">Anda akan memproses <b>{total} siswa</b> ke tahun ajaran <b>{newYear}</b>. Ketik <b>NAIK</b> untuk melanjutkan.</p>
          <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </Modal>
      )}
    </Modal>
  )
}

export default function Kelas() {
  const { settings, can } = useAuth()
  const toast = useToast()
  const { classes, loading, error, reload } = useClasses({ activeOnly: false })
  const teachers = useTeachers()
  const [form, setForm] = useState(null)
  const [members, setMembers] = useState(null)
  const [del, setDel] = useState(null)
  const [promote, setPromote] = useState(false)
  const [counts, setCounts] = useState({})
  const { role } = useAuth()
  const loadCounts = useCallback(async () => {
    const { data } = await supabase.from('kedip_students').select('class_id').eq('status', 'AKTIF').not('class_id', 'is', null).limit(5000)
    const c = {}; data?.forEach((r) => { c[r.class_id] = (c[r.class_id] || 0) + 1 }); setCounts(c)
  }, [])
  useEffect(() => { loadCounts() }, [loadCounts, classes])
  const tName = (id) => teachers.find((t) => t.id === id)?.full_name

  const doDel = async () => {
    const { error } = await supabase.from('kedip_classes').delete().eq('id', del.id)
    setDel(null)
    if (error) return toast.error(errMsg(error)); toast.ok('Kelas dihapus'); reload()
  }
  return (
    <div>
      <PageTitle title="Kelas" subtitle={`Tahun ajaran ${settings?.academic_year}`} actions={<>
        {can('kelas') && <button className="btn-primary" onClick={() => setForm({})}><Plus size={18} /> Tambah kelas</button>}
        {role === 'ADMIN' && <button className="btn-secondary" onClick={() => setPromote(true)}><GraduationCap size={18} /> Kenaikan kelas</button>}
      </>} />
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Loading /> : classes.length === 0 ? <Empty>Belum ada kelas.</Empty> : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {classes.map((c) => (
            <div key={c.id} className="card">
              <div className="flex items-start justify-between"><div><div className="text-xl font-extrabold">Kelas {c.name}</div><div className="text-sm text-slate-500">Wali: {tName(c.homeroom_teacher_id) || '-'}</div></div>{!c.active && <span className="rounded bg-slate-200 px-2 text-xs">nonaktif</span>}</div>
              <div className="mt-2 text-sm">{counts[c.id] || 0} siswa aktif</div>
              <div className="mt-3 flex gap-1">
                <button className="btn-secondary !min-h-[40px] flex-1" onClick={() => setMembers(c)}>Siswa</button>
                {can('kelas') && <button className="btn-ghost !px-2" onClick={() => setForm(c)} title="Edit"><Pencil size={18} /></button>}
                {can('kelas') && <button className="btn-ghost !px-2 text-red-600" onClick={() => setDel(c)} title="Hapus"><Trash2 size={18} /></button>}
              </div>
            </div>
          ))}
        </div>
      )}
      {form && <ClassForm cls={form.id ? form : null} teachers={teachers} year={settings?.academic_year || ''} onClose={() => setForm(null)} onSaved={() => { setForm(null); reload() }} />}
      {members && <Members cls={members} classes={classes.filter((c) => c.active)} onClose={() => setMembers(null)} onChanged={loadCounts} />}
      {promote && <Promote classes={classes} year={settings?.academic_year || '2026/2027'} onClose={() => setPromote(false)} onDone={() => { reload(); loadCounts() }} />}
      {del && <Confirm danger confirmText="Hapus kelas" onCancel={() => setDel(null)} onConfirm={doDel} message={<>Hapus kelas <b>{del.name}</b>? Siswa di kelas ini menjadi <b>tanpa kelas</b> (data siswa dan presensi tetap ada). Pertimbangkan menonaktifkan kelas sebagai gantinya.</>} />}
    </div>
  )
}
