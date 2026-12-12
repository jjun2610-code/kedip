import { useEffect, useState, useCallback } from 'react'
import { getInstalledInfo } from './native'
import { cmpVersion } from './utils'

export async function fetchManifest() {
  const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' })
  if (!res.ok) throw new Error('Gagal membaca informasi versi')
  return res.json()
}

// Hasil: installed, manifest, webStale (bundle web lama), apkUpdate (ada APK lebih baru), forced
export function evaluate(installed, m) {
  const webStale = !!m && cmpVersion(m.latestVersion, __APP_VERSION__) > 0
  const apkUpdate = !!(installed?.native && m?.apkUrl && Number(m.apkVersionCode) > Number(installed.versionCode))
  const forced = !!(installed?.native && m && cmpVersion(installed.versionName, m.minimumSupportedVersion) < 0)
  return { webStale, apkUpdate, forced }
}

export function useUpdate() {
  const [state, setState] = useState({ loading: true, installed: null, manifest: null, error: null, webStale: false, apkUpdate: false, forced: false, checkedAt: null })
  const check = useCallback(async () => {
    setState((s) => ({ ...s, loading: true, error: null }))
    try {
      const [installed, manifest] = await Promise.all([getInstalledInfo(), fetchManifest()])
      setState({ loading: false, installed, manifest, error: null, checkedAt: new Date(), ...evaluate(installed, manifest) })
    } catch (e) {
      setState((s) => ({ ...s, loading: false, error: e.message }))
    }
  }, [])
  useEffect(() => { check() }, [check])
  return { ...state, check }
}
