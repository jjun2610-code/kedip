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
  npsn: '20233479', nss: '101021909071', nis: '108740',
  show_logo: true,
}

export const KOP_DEFAULT_LOGO = '/kop-logo-default.png'

export function getKop(settings) {
  const k = settings?.kop && typeof settings.kop === 'object' ? settings.kop : {}
  return { ...KOP_DEFAULT, ...k }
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

export function kopIds(k) {
  return [['NPSN', k.npsn], ['NSS', k.nss], ['NIS', k.nis]].filter(([, v]) => String(v || '').trim()).map(([a, v]) => `${a} : ${v}`)
}
