import { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react'
import { X, Loader2, CheckCircle2, AlertTriangle, Info } from 'lucide-react'
import { cx, STATUS } from '../lib/utils'
import { studentPhotoSrc } from '../lib/supabase'
import { pushModal } from '../lib/modalStack'

const ToastCtx = createContext(null)
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }) {
  const [items, setItems] = useState([])
  const push = useCallback((type, text) => {
    const id = Math.random().toString(36).slice(2)
    setItems((a) => [...a, { id, type, text }])
    setTimeout(() => setItems((a) => a.filter((x) => x.id !== id)), type === 'error' ? 7000 : 3500)
  }, [])
  const api = {
    ok: (t) => push('ok', t),
    error: (t) => push('error', t),
    info: (t) => push('info', t),
  }
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="no-print pointer-events-none fixed inset-x-0 top-3 z-[100] flex flex-col items-center gap-2 px-3">
        {items.map((t) => (
          <div key={t.id} role="status" className={cx('pointer-events-auto flex max-w-md items-start gap-2 rounded-xl px-4 py-3 text-sm font-medium shadow-lg',
            t.type === 'ok' && 'bg-emerald-700 text-white', t.type === 'error' && 'bg-red-600 text-white', t.type === 'info' && 'bg-brand-800 text-white')}>
            {t.type === 'ok' ? <CheckCircle2 size={18} className="mt-0.5 shrink-0" /> : t.type === 'error' ? <AlertTriangle size={18} className="mt-0.5 shrink-0" /> : <Info size={18} className="mt-0.5 shrink-0" />}
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}

export function Spinner({ className }) { return <Loader2 className={cx('animate-spin', className)} size={20} /> }

export function Loading({ text = 'Memuat data...' }) {
  return <div className="flex items-center justify-center gap-2 p-8 text-slate-500"><Spinner /> {text}</div>
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
      <span><b>Gagal:</b> {String(error)}</span>
      {onRetry && <button className="btn-secondary !min-h-[36px]" onClick={onRetry}>Coba lagi</button>}
    </div>
  )
}

export function Empty({ children }) { return <div className="p-8 text-center text-sm text-slate-500">{children}</div> }

export function PageTitle({ title, subtitle, actions }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
      <div>
        <h1 className="text-xl font-extrabold text-brand-900 sm:text-2xl">{title}</h1>
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function Modal({ title, onClose, children, wide, footer }) {
  const closeRef = useRef(onClose); closeRef.current = onClose
  useEffect(() => pushModal(() => closeRef.current?.()), [])
  useEffect(() => {
    const h = (e) => e.key === 'Escape' && onClose?.()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [onClose])
  return (
    <div className="no-print fixed inset-0 z-50 flex items-end justify-center bg-brand-900/50 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div role="dialog" aria-modal="true" className={cx('flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-xl sm:rounded-2xl', wide ? 'sm:max-w-3xl' : 'sm:max-w-lg')}>
        <div className="flex items-center justify-between border-b border-brand-100 px-4 py-3">
          <h2 className="text-lg font-bold text-brand-900">{title}</h2>
          <button className="btn-ghost !min-h-[36px] !px-2" onClick={onClose} aria-label="Tutup"><X size={20} /></button>
        </div>
        <div className="overflow-y-auto p-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-200 p-3">{footer}</div>}
      </div>
    </div>
  )
}

export function Confirm({ title = 'Konfirmasi', message, confirmText = 'Ya, lanjutkan', danger, onConfirm, onCancel, busy }) {
  return (
    <Modal title={title} onClose={onCancel} footer={<>
      <button className="btn-secondary" onClick={onCancel} disabled={busy}>Batal</button>
      <button className={danger ? 'btn-danger' : 'btn-primary'} onClick={onConfirm} disabled={busy}>{busy && <Spinner />} {confirmText}</button>
    </>}>
      <div className="text-sm text-slate-700">{message}</div>
    </Modal>
  )
}

export function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
    </label>
  )
}

export function StatusBadge({ status }) {
  const s = STATUS[status]
  if (!s) return <span className="text-slate-400">-</span>
  return <span className={cx('inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold', s.cls)}>{s.label}</span>
}

export function Avatar({ path, fileId, name, size = 40 }) {
  const [url, setUrl] = useState(null)
  useEffect(() => { let a = true; setUrl(null); studentPhotoSrc({ photo_path: path, photo_file_id: fileId }).then((u) => a && setUrl(u)).catch(() => {}); return () => { a = false } }, [path, fileId])
  const initials = (name || '?').split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()
  return url
    ? <img src={url} alt={name} width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
    : <div className="flex shrink-0 items-center justify-center rounded-full bg-brand-100 font-bold text-brand-800" style={{ width: size, height: size, fontSize: size / 2.6 }}>{initials}</div>
}

export function Pager({ page, pageSize, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / pageSize))
  return (
    <div className="flex items-center justify-between gap-2 border-t border-slate-200 p-3 text-sm text-slate-600">
      <span>{total === 0 ? '0 data' : `${page * pageSize + 1}-${Math.min(total, (page + 1) * pageSize)} dari ${total}`}</span>
      <div className="flex gap-2">
        <button className="btn-secondary !min-h-[36px]" disabled={page === 0} onClick={() => onPage(page - 1)}>Sebelumnya</button>
        <button className="btn-secondary !min-h-[36px]" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)}>Berikutnya</button>
      </div>
    </div>
  )
}

export function Stat({ label, value, tone = 'blue', icon: Icon, onClick, hint }) {
  const tones = {
    blue: ['bg-brand-100 text-brand-700', 'text-brand-900'], green: ['bg-emerald-100 text-emerald-700', 'text-emerald-700'],
    amber: ['bg-amber-100 text-amber-700', 'text-amber-600'], teal: ['bg-teal-100 text-teal-700', 'text-teal-700'],
    violet: ['bg-violet-100 text-violet-700', 'text-violet-700'], red: ['bg-red-100 text-red-700', 'text-red-600'],
    slate: ['bg-slate-100 text-slate-600', 'text-slate-900'],
  }
  const [chip, txt] = tones[tone] || tones.blue
  const body = (
    <>
      {Icon && <div className={cx('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', chip)}><Icon size={22} /></div>}
      <div className="min-w-0"><div className="text-xs font-medium leading-tight text-slate-500">{label}</div><div className={cx('text-2xl font-extrabold leading-tight', txt)}>{value ?? '-'}</div></div>
    </>
  )
  if (!onClick) return <div className="card flex items-center gap-3 !p-3">{body}</div>
  return <button type="button" onClick={onClick} title={hint} aria-label={`${label}: ${value ?? '-'}. ${hint || 'Lihat rincian'}`} className="card flex w-full items-center gap-3 !p-3 text-left transition hover:border-brand-300 hover:shadow-md active:scale-[.98] focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">{body}</button>
}
