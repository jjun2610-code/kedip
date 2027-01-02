// Peringatan cadangan kedaluwarsa untuk Admin.
export const MAKS_UMUR_CADANGAN_JAM = 48
export function backupWarning(lastIso, now = Date.now()) {
  if (!lastIso) return 'Belum ada cadangan yang berhasil. Buka Pengaturan, tab Kuota & Backup, lalu buat cadangan sekarang.'
  const jam = (now - new Date(lastIso).getTime()) / 3600000
  if (jam <= MAKS_UMUR_CADANGAN_JAM) return null
  return `Cadangan berhasil terakhir sudah ${Math.floor(jam / 24)} hari lalu. Periksa Pengaturan, tab Kuota & Backup, atau buat cadangan sekarang.`
}

