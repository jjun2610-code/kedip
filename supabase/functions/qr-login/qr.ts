// Normalisasi isi QR siswa: 'KEDIP:<id>', tautan '<alamat>/q#<id>', atau '<id>' polos -> id 18 hex, selain itu null.
// Hanya mengenali bentuk; TIDAK membuktikan apa pun (verifikasi tetap di database).
const ID = /^[0-9a-f]{18}$/;
export function normalizeQr(input: unknown): string | null {
  if (typeof input !== "string") return null;
  let v = input.trim();
  if (!v || v.length > 200) return null;
  v = v.replace(/^(KEDIP:|https?:\/\/[^/#?]+\/q#)/i, "").trim().toLowerCase();
  return ID.test(v) ? v : null;
}
