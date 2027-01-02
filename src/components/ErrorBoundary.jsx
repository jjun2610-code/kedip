import { Component } from 'react'

// Penangkap galat tampilan: mencegah layar putih. Galat muat berkas setelah pembaruan aplikasi
// (berkas lama sudah diganti) ditangani dengan memuat ulang satu kali.
const isChunkError = (e) => /Loading chunk|dynamically imported module|Importing a module script failed|error loading dynamically/i.test(String(e?.message || e))

export default class ErrorBoundary extends Component {
  state = { error: null }
  static getDerivedStateFromError(error) { return { error } }
  componentDidCatch(error) {
    if (isChunkError(error)) {
      let done = false
      try { done = sessionStorage.getItem('kedip-reload-once') === '1'; sessionStorage.setItem('kedip-reload-once', '1') } catch { /* abaikan */ }
      if (!done) window.location.reload()
    }
  }
  render() {
    if (!this.state.error) return this.props.children
    return (
      <div role="alert" className="flex min-h-[100dvh] items-center justify-center bg-surface p-6">
        <div className="w-full max-w-sm rounded-2xl border border-red-200 bg-white p-6 text-center shadow-soft">
          <h1 className="mb-2 text-lg font-bold text-slate-800">Terjadi kesalahan pada tampilan</h1>
          <p className="mb-4 text-sm text-slate-600">Data Anda aman. Muat ulang halaman untuk melanjutkan. Bila terus berulang, hubungi Admin sekolah.</p>
          <div className="flex gap-2">
            <button className="btn-primary flex-1" onClick={() => window.location.reload()}>Muat ulang</button>
            <button className="btn-secondary flex-1" onClick={() => { window.location.href = '/' }}>Ke beranda</button>
          </div>
        </div>
      </div>
    )
  }
}
