import { publicUrl } from './supabase'

// Bawaan mengikuti kop surat SDN Tanjung Baru; semua isi dapat diubah di Pengaturan > Sekolah.
export const KOP_DEFAULT = {
  l1: 'PEMERINTAH DAERAH KABUPATEN SUBANG',
  l2: 'DINAS PENDIDIKAN DAN KEBUDAYAAN',
  l3: 'SATUAN PENDIDIKAN FORMAL',
  l4: 'SD NEGERI TANJUNG BARU',
  l5: 'BLANAKAN',
  address: 'Alamat : Dsn. Tanjung Baru Ds/Kec. Blanakan Kab. Subang 41259',
  email: 'Email : sdnegeritanjungbaru1985@gmail.com',
  show_logo: true,
}

export const KOP_DEFAULT_LOGO = '/kop-logo-default.png'

export function getKop(settings) {
  const k = settings?.kop && typeof settings.kop === 'object' ? settings.kop : {}
  // Hanya kunci yang dikenal (kunci lama seperti npsn/nss/nis diabaikan).
  return Object.fromEntries(Object.keys(KOP_DEFAULT).map((key) => [key, k[key] ?? KOP_DEFAULT[key]]))
}

export function kopLogoUrl(settings) {
  return settings?.kop_logo_path ? publicUrl(settings.kop_logo_path) : KOP_DEFAULT_LOGO
}

// Baris teks kop yang terisi, berurutan, dengan gaya: [teks, tebal, ukuranPt]
export function kopLines(k) {
  return [
    [k.l1, false, 10.5], [k.l2, false, 10.5],
    [k.l3, true, 13.5], [k.l4, true, 13.5], [k.l5, true, 13.5],
    [k.address, false, 9], [k.email, false, 9],
  ].filter(([t]) => String(t || '').trim())
}
