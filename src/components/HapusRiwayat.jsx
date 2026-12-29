import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { supabase, errMsg } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { Confirm, useToast } from './ui'

// Tombol "Hapus riwayat" (khusus Admin). Penghapusan dilakukan fungsi database kedip_clear_history yang memeriksa peran Admin lagi.
// kind: 'activity' | 'wa' | 'backup_fail'
export default function HapusRiwayat({ kind, label = 'Hapus riwayat', message, onDone, disabled }) {
  const { role } = useAuth()
  const toast = useToast()
  const [ask, setAsk] = useState(false)
  const [busy, setBusy] = useState(false)
  if (role !== 'ADMIN') return null
  const go = async () => {
    setBusy(true)
    try {
      const { data, error } = await supabase.rpc('kedip_clear_history', { p_kind: kind })
      if (error) throw error
      toast.ok(`${data ?? 0} baris riwayat dihapus.`)
      setAsk(false); onDone?.()
    } catch (e) { toast.error('Gagal menghapus riwayat: ' + errMsg(e)) }
    finally { setBusy(false) }
  }
  return (
    <>
      <button type="button" className="btn-secondary !min-h-[36px] !px-3 !py-1.5 text-red-700" disabled={disabled} onClick={() => setAsk(true)} data-testid={`hapus-riwayat-${kind}`}><Trash2 size={16} /> {label}</button>
      {ask && <Confirm title={label} message={message} confirmText="Ya, hapus" danger busy={busy} onConfirm={go} onCancel={() => setAsk(false)} />}
    </>
  )
}
