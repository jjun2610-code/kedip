// Aturan tombol/gestur kembali di aplikasi Android (fungsi murni agar dapat diuji).
export const homeFor = (role) => (role === 'SISWA' ? '/portal' : '/dashboard')

export function decideBack({ path, role, histIdx, lastBackAt, now }) {
  const home = homeFor(role)
  if (path === home || path === '/' || path === '/login') {
    return now - lastBackAt <= 2000 ? { act: 'exit' } : { act: 'hint' }
  }
  return histIdx > 0 ? { act: 'back' } : { act: 'home', to: home }
}
