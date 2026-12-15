// qr-login: masuk sebagai siswa dengan memindai QR kartu (tautan /q#<qr_id>).
// Tidak ada password/token di dalam QR. Server memverifikasi qr_id, lalu membuat sesi biasa lewat Admin API.
// Pembatas laju per IP hanya menghitung kegagalan; tidak ada akun yang bisa dikunci lewat jalur ini.
import { createClient } from "npm:@supabase/supabase-js@2";
import { clientIp, getPepper, ipHash, waitText } from "./pwguard.ts";
import { normalizeQr } from "./qr.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, ...h, "Content-Type": "application/json" } });
const BAD = "QR tidak dikenali atau belum bisa dipakai. Silakan login dengan NISN dan password.";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Metode tidak diizinkan" }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const pepper = await getPepper(admin);
    const ipH = await ipHash(pepper, clientIp(req));

    const { data: gate, error: ge } = await admin.rpc("kedip_qr_gate", { p_ip: ipH });
    if (ge || !gate) throw new Error("gate");
    if (!gate.ok) {
      const s = gate.retry_after ?? 60;
      return json({ error: `Terlalu banyak percobaan. Coba lagi dalam ${waitText(s)}.`, retry_after: s }, 429, { "Retry-After": String(s) });
    }
    const fail = async (why: string) => { console.log("qr-login ditolak:", why); await admin.rpc("kedip_qr_fail", { p_ip: ipH }); return json({ error: BAD }, 401); };

    const id = normalizeQr(body?.code);
    if (!id) return await fail("format");
    const { data: r, error: re } = await admin.rpc("kedip_qr_resolve", { p_code: id });
    if (re || !r) throw new Error("resolve");
    if (!r.ok) return await fail(String(r.reason));

    // Sesi tanpa password: tautan sekali pakai dibuat server dan langsung ditukar di sini (tidak pernah dikirim ke klien)
    const { data: lk, error: le } = await admin.auth.admin.generateLink({ type: "magiclink", email: `${r.username}@kedip.local` });
    const th = lk?.properties?.hashed_token;
    if (le || !th) throw new Error("link");
    const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });
    const { data: v, error: ve } = await anon.auth.verifyOtp({ token_hash: th, type: "magiclink" });
    if (ve || !v?.session || v.user?.id !== r.uid) throw new Error("verify");

    await admin.from("kedip_activity_logs").insert({ user_id: r.uid, action: "QR_LOGIN", entity: "auth", entity_id: r.uid, detail: { must_change_password: !!r.must_change_password } });
    return json({ ok: true, must_change_password: !!r.must_change_password, session: { access_token: v.session.access_token, refresh_token: v.session.refresh_token } });
  } catch (e) {
    console.error("qr-login", e instanceof Error ? e.message.slice(0, 80) : "error");
    return json({ error: "Gagal memproses login QR. Coba lagi atau gunakan NISN dan password." }, 500);
  }
});
