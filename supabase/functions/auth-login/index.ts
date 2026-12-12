import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const MAX_FAILS = 5;
const LOCK_MIN = 15;
const BAD = "Username atau password salah.";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Metode tidak diizinkan" }, 405);
  try {
    const { username: raw, password } = await req.json();
    const username = String(raw ?? "").trim().toLowerCase().replace(/@kedip\.local$/, "");
    if (!username || username.length > 60 || typeof password !== "string" || !password || password.length > 200) return json({ error: BAD }, 400);
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

    const { data: att } = await admin.from("kedip_login_attempts").select("*").eq("username", username).maybeSingle();
    const now = Date.now();
    if (att?.locked_until && new Date(att.locked_until).getTime() > now) {
      const mins = Math.ceil((new Date(att.locked_until).getTime() - now) / 60000);
      return json({ error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${mins} menit atau minta Admin mereset akun.`, locked: true }, 429);
    }

    const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });
    const email = username.includes("@") ? username : `${username}@kedip.local`;
    const { data, error } = await anon.auth.signInWithPassword({ email, password });
    if (error || !data.session) {
      const fails = (att && att.locked_until && new Date(att.locked_until).getTime() <= now ? 0 : att?.fails ?? 0) + 1;
      const lock = fails >= MAX_FAILS;
      await admin.from("kedip_login_attempts").upsert({
        username, fails: lock ? 0 : fails, last_fail: new Date().toISOString(),
        locked_until: lock ? new Date(now + LOCK_MIN * 60000).toISOString() : null,
      });
      if (lock) return json({ error: `Terlalu banyak percobaan gagal. Akun dikunci ${LOCK_MIN} menit.`, locked: true }, 429);
      return json({ error: BAD, remaining: MAX_FAILS - fails }, 401);
    }

    const { data: p } = await admin.from("kedip_profiles").select("active, must_change_password").eq("id", data.user.id).maybeSingle();
    if (!p || !p.active) {
      await admin.auth.admin.signOut(data.session.access_token).catch(() => {});
      return json({ error: "Akun tidak aktif atau belum terdaftar di KEDIP. Hubungi Admin." }, 403);
    }
    await admin.from("kedip_login_attempts").delete().eq("username", username);
    return json({
      ok: true, must_change_password: p.must_change_password,
      session: { access_token: data.session.access_token, refresh_token: data.session.refresh_token },
    });
  } catch (e) {
    return json({ error: "Gagal memproses login" }, 500);
  }
});
