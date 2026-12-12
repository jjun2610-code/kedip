import { useEffect, useState, useCallback } from 'react'
import { supabase, errMsg } from './supabase'

export function useClasses({ activeOnly = true } = {}) {
  const [classes, setClasses] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const reload = useCallback(async () => {
    setLoading(true)
    let q = supabase.from('kedip_classes').select('*').order('grade').order('name')
    if (activeOnly) q = q.eq('active', true)
    const { data, error } = await q
    if (error) setError(errMsg(error)); else { setClasses(data || []); setError(null) }
    setLoading(false)
  }, [activeOnly])
  useEffect(() => { reload() }, [reload])
  return { classes, loading, error, reload }
}

export function useTeachers() {
  const [teachers, setTeachers] = useState([])
  useEffect(() => { supabase.rpc('kedip_teacher_names').then(({ data }) => setTeachers(data || [])) }, [])
  return teachers
}

// Ambil semua baris dengan paginasi 1000 (batas PostgREST)
export async function fetchAll(buildQuery, pageSize = 1000) {
  const out = []
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await buildQuery().range(from, from + pageSize - 1)
    if (error) throw error
    out.push(...data)
    if (data.length < pageSize) break
  }
  return out
}
