// Identitas login. Admin/Guru/TU baru memakai alamat email (mis. Gmail) sebagai username; akun lama (huruf kecil/angka/titik/strip)
// dan akun siswa (NISN) tetap berlaku. Salinan file ini harus identik di admin-users/ dan auth-login/ (dijaga oleh tes).
export const MAX_IDENTITY = 100;
const LEGACY = /^[a-z0-9._-]{3,40}$/;
const EMAIL = /^[a-z0-9._+-]{1,64}@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;

// Huruf besar/kecil tidak dipersoalkan (seperti Gmail): semua disamakan ke huruf kecil dan spasi tepi dibuang.
export function normalizeIdentity(raw: unknown): string {
  return String(raw ?? "").normalize("NFKC").trim().toLowerCase().replace(/@kedip\.local$/, "");
}
export const isEmailIdentity = (u: string) => u.length <= MAX_IDENTITY && EMAIL.test(u);
export const isLegacyIdentity = (u: string) => LEGACY.test(u);
export const validIdentity = (u: string) => isEmailIdentity(u) || isLegacyIdentity(u);

// Akun baru: peran staf wajib email; siswa tetap NISN/legacy.
export function newUsernameError(role: string, u: string): string | null {
  if (role === "SISWA") return isLegacyIdentity(u) ? null : "Username siswa tidak valid";
  return isEmailIdentity(u) ? null : "Username harus berupa alamat email (contoh: nama@gmail.com)";
}
// Alamat di Supabase Auth: email asli bila username sudah email, selain itu alamat internal.
export const authEmail = (u: string) => (u.includes("@") ? u : `${u}@kedip.local`);
