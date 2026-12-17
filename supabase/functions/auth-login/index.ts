import { createClient } from "npm:@supabase/supabase-js@2";
import { authEmail, MAX_IDENTITY, normalizeIdentity } from "./identity.ts";
import { clientIp, derivePw, gateBegin, gateOk, getPepper, ipHash, isPeppered, markPeppered, signInPw, waitText } from "./pwguard.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, ...h, "Content-Type": "application/json" } });
const BAD = "Username atau password salah.";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Metode tidak diizinkan" }, 405);
  try {
    const { username: raw, password } = await req.json();
    const username = normalizeIdentity(raw);
    if (!username || username.length > MAX_IDENTITY || typeof password !== "string" || !password || password.length > 200) return json({ error: BAD }, 400);
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const pepper = await getPepper(admin);

    // 1) Pembatas laju: per (akun+IP), per IP, dan perlambatan per akun. Dicatat SEBELUM sandi diperiksa.
    const ipH = await ipHash(pepper, clientIp(req));
    const gate = await gateBegin(admin, username, ipH);
    if (!gate.ok) {
      const s = gate.retry_after ?? 60;
      return json({ error: `Terlalu banyak percobaan login. Coba lagi dalam ${waitText(s)}.`, locked: true, retry_after: s }, 429, { "Retry-After": String(s) });
    }

    // 2) Verifikasi sandi. Akun berpepper: hanya sandi terderivasi. Akun lama: sandi mentah, lalu dimigrasi.
    const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });
    const { data: prof } = await admin.from("kedip_profiles").select("id, active, must_change_password").eq("username", username).maybeSingle();
    const email = authEmail(username);
    const peppered = await isPeppered(admin, prof?.id ?? null);
    const derived = await derivePw(pepper, password);
    let { data, error, derived: usedDerived } = await signInPw(anon, email, password, pepper, peppered);
    if (!error && data?.session && !peppered) {
      if (usedDerived) {
        await markPeppered(admin, data.user.id); // sandi tersimpan sudah berpepper, hanya tandanya yang hilang
      } else {
        // migrasi mulus: ganti sandi tersimpan ke bentuk berpepper, lalu login ulang untuk sesi yang pasti valid
        const mig = await admin.auth.admin.updateUserById(data.user.id, { password: derived });
        if (!mig.error) {
          await markPeppered(admin, data.user.id);
          const again = await anon.auth.signInWithPassword({ email, password: derived });
          if (!again.error && again.data?.session) { data = again.data; error = null; }
        }
      }
    }
    if (error || !data?.session) {
      return json({ error: BAD, remaining: gate.remaining ?? 0 }, 401);
    }

    if (!prof || !prof.active) {
      await admin.auth.admin.signOut(data.session.access_token).catch(() => {});
      return json({ error: "Akun tidak aktif atau belum terdaftar di KEDIP. Hubungi Admin." }, 403);
    }
    await gateOk(admin, username, ipH);
    return json({
      ok: true, must_change_password: prof.must_change_password,
      session: { access_token: data.session.access_token, refresh_token: data.session.refresh_token },
    });
  } catch (e) {
    console.error("auth-login", e instanceof Error ? e.message.slice(0, 120) : "error");
    return json({ error: "Gagal memproses login" }, 500);
  }
});
