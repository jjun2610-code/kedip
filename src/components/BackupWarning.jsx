import { useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { backupWarning } from '../lib/backupAge'

// Peringatan untuk Admin bila cadangan berhasil terakhir sudah lebih dari 2 hari (atau belum ada).
export default function BackupWarning() {
  const [msg, setMsg] = useState(null)
  useEffect(() => {
    let dead = false
    supabase.from('kedip_backups').select('finished_at').eq('status', 'BERHASIL').order('finished_at', { ascending: false }).limit(1)
      .then(({ data, error }) => { if (!dead && !error) setMsg(backupWarning(data?.[0]?.finished_at)) })
    return () => { dead = true }
  }, [])
  if (!msg) return null
  return <div role="alert" className="mb-3 flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle size={18} className="mt-0.5 shrink-0" />{msg}</div>
}
