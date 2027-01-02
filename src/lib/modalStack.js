// Tumpukan dialog yang sedang terbuka. Tombol kembali Android menutup dialog teratas lebih dulu
// sebelum berpindah halaman.
const stack = []
export const pushModal = (close) => { const e = { close }; stack.push(e); return () => { const i = stack.indexOf(e); if (i >= 0) stack.splice(i, 1) } }
export const closeTopModal = () => { const e = stack[stack.length - 1]; if (!e) return false; e.close?.(); return true }
export const modalCount = () => stack.length
