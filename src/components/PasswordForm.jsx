import { useState } from 'react'
import { KeyRound, CheckCircle2, Circle } from 'lucide-react'
import { callFunction, errMsg } from '../lib/supabase'
import { Field, Spinner, useToast } from './ui'

export const pwRules = (pw, username = '', nisn = '') => [
  { ok: pw.length >= 8, text: 'Minimal 8 karakter' },
  { ok: /[A-Za-z]/.test(pw) && /[0-9]/.test(pw), text: 'Mengandung huruf dan angka' },
  { ok: !!pw && pw.toLowerCase() !== String(username).toLowerCase() && !(nisn && pw.includes(nisn)), text: 'Tidak sama dengan username/NISN' },
]

export default function PasswordForm({ username, onDone, submitText = 'Simpan password' }) {
  const toast = useToast()
  const [cur, setCur] = useState(''); const [n1, setN1] = useState(''); const [n2, setN2] = useState('')
  const [busy, setBusy] = useState(false)
  const rules = pwRules(n1, username, username)
  const submit = async (e) => {
    e.preventDefault()
    if (!rules.every((r) => r.ok)) return toast.error('Password baru belum memenuhi ketentuan')
    if (n1 !== n2) return toast.error('Konfirmasi password tidak sama')
    setBusy(true)
    try {
      await callFunction('change-password', { current_password: cur, new_password: n1 })
      toast.ok('Password berhasil diganti'); setCur(''); setN1(''); setN2(''); await onDone?.()
    } catch (x) { toast.error(errMsg(x)) } finally { setBusy(false) }
  }
  return (
    <form onSubmit={submit} className="grid gap-3">
      <Field label="Password saat ini"><input type="password" className="input" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" required /></Field>
      <Field label="Password baru"><input type="password" className="input" value={n1} onChange={(e) => setN1(e.target.value)} autoComplete="new-password" required /></Field>
      <ul className="grid gap-1 text-xs">{rules.map((r) => <li key={r.text} className={r.ok ? 'flex items-center gap-1.5 text-emerald-700' : 'flex items-center gap-1.5 text-slate-500'}>{r.ok ? <CheckCircle2 size={14} /> : <Circle size={14} />}{r.text}</li>)}</ul>
      <Field label="Ulangi password baru"><input type="password" className="input" value={n2} onChange={(e) => setN2(e.target.value)} autoComplete="new-password" required /></Field>
      <button className="btn-primary" disabled={busy}>{busy ? <Spinner /> : <KeyRound size={18} />} {submitText}</button>
    </form>
  )
}
