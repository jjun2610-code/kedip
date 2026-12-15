// Sandi berlapis server + pembatas login (H1). Salinan IDENTIK ada di auth-login, change-password, admin-users,
// dan backup-run (dijaga oleh tes). Pepper hanya dibaca dari tabel kedip_secrets lewat service_role.
//
// Sandi yang tersimpan di Supabase Auth = base64url(HMAC-SHA256(pepper, sandi_pengguna)). Endpoint Auth langsung
// (/auth/v1/token) tidak mengenal pepper, sehingga tebakan sandi di sana tidak pernah cocok untuk akun berpepper.
// deno-lint-ignore-file no-explicit-any
const enc = new TextEncoder();
let pepperCache: string | null = null;

export async function getPepper(db: any): Promise<string> {
  if (pepperCache) return pepperCache;
  const { data, error } = await db.from("kedip_secrets").select("value").eq("key", "AUTH_PEPPER").maybeSingle();
  if (error || !data?.value || String(data.value).length < 32) throw new Error("PEPPER_TIDAK_ADA");
  return (pepperCache = String(data.value));
}

async function hmac(key: string, msg: string): Promise<Uint8Array> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, enc.encode(msg)));
}
const b64url = (b: Uint8Array) => btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const hex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, "0")).join("");

export async function derivePw(pepper: string, password: string): Promise<string> { return b64url(await hmac(pepper, "pw:" + password)); }
export async function ipHash(pepper: string, ip: string): Promise<string> { return hex(await hmac(pepper, "ip:" + ip)).slice(0, 32); }

// IP klien dari header yang dipasang platform (bukan header buatan klien). Tidak ada IP -> "unknown".
export function clientIp(req: Request): string {
  const ok = (v: string | null) => (v && /^[0-9a-fA-F:.]{3,45}$/.test(v.trim()) ? v.trim() : null);
  return ok(req.headers.get("cf-connecting-ip")) ?? ok(req.headers.get("x-real-ip")) ?? "unknown";
}

export async function isPeppered(db: any, userId: string | null): Promise<boolean> {
  if (!userId) return true; // akun tidak dikenal: perlakukan seperti berpepper (tebakan pasti gagal)
  const { data } = await db.from("kedip_auth_pw").select("user_id").eq("user_id", userId).maybeSingle();
  return !!data;
}
export async function markPeppered(db: any, userId: string): Promise<void> {
  const { error } = await db.from("kedip_auth_pw").upsert({ user_id: userId });
  if (error) throw new Error("Gagal menandai sandi berpepper");
}

// Masuk dengan sandi pengguna. Akun berpepper: hanya sandi terderivasi. Akun belum bertanda: sandi mentah dulu, lalu terderivasi
// (menutup kasus tanda terhapus padahal sandi tersimpan sudah berpepper, mis. hash dihitung ulang oleh Auth).
export async function signInPw(anon: any, email: string, password: string, pepper: string, peppered: boolean): Promise<{ data: any; error: any; derived: boolean }> {
  const d = await derivePw(pepper, password);
  if (peppered) { const r = await anon.auth.signInWithPassword({ email, password: d }); return { ...r, derived: true }; }
  const r1 = await anon.auth.signInWithPassword({ email, password });
  if (!r1.error && r1.data?.session) return { ...r1, derived: false };
  const r2 = await anon.auth.signInWithPassword({ email, password: d });
  return { ...r2, derived: true };
}

export interface Gate { ok: boolean; retry_after?: number; remaining?: number; reason?: string }
export async function gateBegin(db: any, uname: string, ipH: string): Promise<Gate> {
  const { data, error } = await db.rpc("kedip_login_begin", { p_user: uname, p_ip: ipH });
  if (error || !data) throw new Error("Gagal memeriksa pembatas login"); // gagal-aman: tanpa pembatas, tidak ada login
  return data as Gate;
}
export async function gateOk(db: any, uname: string, ipH: string): Promise<void> { await db.rpc("kedip_login_ok", { p_user: uname, p_ip: ipH }); }
export async function gateReset(db: any, uname: string): Promise<void> { await db.rpc("kedip_login_reset", { p_user: uname }); }

export function waitText(sec: number): string { return sec >= 120 ? `${Math.ceil(sec / 60)} menit` : `${sec} detik`; }
