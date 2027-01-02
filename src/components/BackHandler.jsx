import { useEffect, useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { isNative } from '../lib/native'
import { useAuth } from '../lib/auth'
import { useToast } from './ui'
import { decideBack } from '../lib/backNav'
import { closeTopModal } from '../lib/modalStack'

// Tombol/gestur kembali di aplikasi Android:
//  - di halaman mana pun selain beranda: kembali ke halaman sebelumnya di dalam aplikasi; jika tidak ada, ke beranda (Dasbor/Portal);
//  - di beranda: ketuk kembali dua kali dalam 2 detik untuk keluar (satu kali hanya menampilkan petunjuk).
// Hanya aktif di aplikasi Android (Capacitor); di browser perilaku bawaan tidak diubah.
export default function BackHandler() {
  const nav = useNavigate(), { pathname } = useLocation(), { role } = useAuth(), toast = useToast()
  const st = useRef({}); st.current = { nav, pathname, role, toast }
  const last = useRef(0)
  useEffect(() => {
    if (!isNative) return undefined
    let handle = null, gone = false
    import('@capacitor/app').then(({ App }) => App.addListener('backButton', () => {
      if (closeTopModal()) return // dialog terbuka: tombol kembali menutup dialog dulu
      const { nav: go, pathname: path, role: r, toast: t } = st.current
      const d = decideBack({ path, role: r, histIdx: window.history.state?.idx ?? 0, lastBackAt: last.current, now: Date.now() })
      if (d.act === 'back') go(-1)
      else if (d.act === 'home') go(d.to, { replace: true })
      else if (d.act === 'hint') { last.current = Date.now(); t.info('Ketuk kembali sekali lagi untuk keluar') }
      else App.exitApp()
    })).then((h) => { if (gone) h?.remove(); else handle = h }).catch(() => { /* plugin belum ada di APK lama: pakai perilaku bawaan */ })
    return () => { gone = true; handle?.remove() }
  }, [])
  return null
}
