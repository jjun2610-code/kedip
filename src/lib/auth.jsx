import { createContext, useContext, useEffect, useState, useCallback } from 'react'
import { supabase, errMsg, FUNCTIONS_URL } from './supabase'
const ANON = import.meta.env.VITE_SUPABASE_ANON_KEY

const Ctx = createContext(null)
export const useAuth = () => useContext(Ctx)

export function usernameToEmail(id) {
  const v = String(id || '').trim().toLowerCase()
  return v.includes('@') ? v : `${v}@kedip.local`
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null)
  const [profile, setProfile] = useState(null)
  const [settings, setSettings] = useState(null)
  const [loading, setLoading] = useState(true)

  const loadProfile = useCallback(async (uid) => {
    if (!uid) { setProfile(null); setSettings(null); return }
    const [{ data: p }, { data: s }] = await Promise.all([
      supabase.from('kedip_profiles').select('*').eq('id', uid).maybeSingle(),
      supabase.from('kedip_settings').select('*').eq('id', 1).maybeSingle(),
    ])
    if (!p || !p.active) {
      await supabase.auth.signOut()
      setProfile(null); setSettings(null)
      return
    }
    setProfile(p); setSettings(s)
  }, [])

  useEffect(() => {
    let alive = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return
      setSession(data.session)
      await loadProfile(data.session?.user?.id).catch(() => {})
      if (alive) setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((ev, s) => {
      setSession(s)
      if (!s) { setProfile(null); setSettings(null) }
      else if (ev === 'SIGNED_IN') setTimeout(() => loadProfile(s.user.id).catch(() => {}), 0)
    })
    return () => { alive = false; sub.subscription.unsubscribe() }
  }, [loadProfile])

  const signIn = async (identifier, password) => {
    let res, j
    try {
      res = await fetch(`${FUNCTIONS_URL}/auth-login`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: ANON }, body: JSON.stringify({ username: identifier, password }) })
      j = await res.json().catch(() => ({}))
    } catch (e) { throw new Error(errMsg(e)) }
    if (!res.ok || !j.session) {
      const extra = typeof j.remaining === 'number' && j.remaining <= 2 ? ` Sisa percobaan: ${j.remaining}.` : ''
      throw new Error((j.error || `Login gagal (${res.status})`) + extra)
    }
    const { error } = await supabase.auth.setSession(j.session)
    if (error) throw new Error(errMsg(error))
  }
  const refreshProfile = async () => { const { data } = await supabase.auth.getUser(); await loadProfile(data?.user?.id) }
  const signOut = async (everywhere = false) => { await supabase.auth.signOut({ scope: everywhere ? 'global' : 'local' }) }
  const refreshSettings = async () => {
    const { data } = await supabase.from('kedip_settings').select('*').eq('id', 1).maybeSingle()
    setSettings(data)
  }

  const role = profile?.role
  const can = (perm) => role === 'ADMIN' || (role === 'TU' && (profile.permissions || []).includes(perm))
  const tz = settings?.timezone || 'Asia/Jakarta'

  return (
    <Ctx.Provider value={{ session, profile, settings, role, can, tz, loading, signIn, signOut, refreshSettings, refreshProfile }}>
      {children}
    </Ctx.Provider>
  )
}
