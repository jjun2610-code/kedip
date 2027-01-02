// Bantuan untuk libur berentang (mis. libur semester). Data tetap satu baris per tanggal di kedip_holidays.
export const MAKS_HARI_LIBUR = 120

const toUtc = (s) => new Date(s + 'T00:00:00Z')
const iso = (d) => d.toISOString().slice(0, 10)

// Semua tanggal dari 'dari' sampai 'sampai' (inklusif). Mengembalikan [] bila rentang tidak valid.
export function expandRange(dari, sampai) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dari || '') || !/^\d{4}-\d{2}-\d{2}$/.test(sampai || '')) return []
  const a = toUtc(dari), b = toUtc(sampai)
  if (Number.isNaN(a.getTime()) || Number.isNaN(b.getTime()) || b < a) return []
  const out = []
  for (let d = a; d <= b && out.length <= MAKS_HARI_LIBUR; d = new Date(d.getTime() + 86400000)) out.push(iso(d))
  return out
}

// Gabungkan tanggal berurutan dengan keterangan sama menjadi satu kelompok {from,to,name,days}.
export function groupHolidays(rows) {
  const sorted = [...rows].sort((x, y) => (x.att_date < y.att_date ? -1 : 1))
  const groups = []
  for (const r of sorted) {
    const last = groups[groups.length - 1]
    if (last && last.name === r.name && toUtc(r.att_date) - toUtc(last.to) === 86400000) { last.to = r.att_date; last.days++ }
    else groups.push({ from: r.att_date, to: r.att_date, name: r.name, days: 1 })
  }
  return groups.reverse()
}
