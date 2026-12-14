import { createClient } from "npm:@supabase/supabase-js@2";
import { clientIp, derivePw, gateBegin, gateOk, getPepper, ipHash, isPeppered, markPeppered, waitText } from "./pwguard.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200, h: Record<string, string> = {}) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, ...h, "Content-Type": "application/json" } });

function policyError(pw: string, username: string, nisn: string | null): string | null {
  if (pw.length < 8) return "Password baru minimal 8 karakter.";
  if (pw.length > 72) return "Password terlalu panjang.";
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return "Password baru harus mengandung huruf dan angka.";
  const l = pw.toLowerCase();
  if (l === username.toLowerCase() || (nisn && l.includes(nisn))) return "Password baru tidak boleh sama dengan atau memuat username/NISN.";
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Metode tidak diizinkan" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /i, "");
    const { data: u, error: ue } = await admin.auth.getUser(token);
    if (ue || !u?.user) return json({ error: "Sesi tidak valid" }, 401);
    const { data: me } = await admin.from("kedip_profiles").select("username, active, student_id").eq("id", u.user.id).maybeSingle();
    if (!me || !me.active) return json({ error: "Akun tidak aktif" }, 403);

    const { current_password, new_password } = await req.json();
    if (typeof current_password !== "string" || typeof new_password !== "string") return json({ error: "Data tidak lengkap" }, 400);
    let nisn: string | null = null;
    if (me.student_id) {
      const { data: s } = await admin.from("kedip_students").select("nisn").eq("id", me.student_id).maybeSingle();
      nisn = s?.nisn ?? null;
    }
    const pe = policyError(new_password, me.username, nisn);
    if (pe) return json({ error: pe }, 400);
    if (new_password === current_password) return json({ error: "Password baru harus berbeda dari password saat ini." }, 400);

    // Pembatas yang sama dengan login: memeriksa "password saat ini" adalah jalan menebak sandi bagi pemegang sesi curian
    const pepper = await getPepper(admin);
    const ipH = await ipHash(pepper, clientIp(req));
    const gate = await gateBegin(admin, me.username, ipH);
    if (!gate.ok) { const s = gate.retry_after ?? 60; return json({ error: `Terlalu banyak percobaan. Coba lagi dalam ${waitText(s)}.`, retry_after: s }, 429, { "Retry-After": String(s) }); }

    const anon = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });
    const peppered = await isPeppered(admin, u.user.id);
    const { error: ve } = await anon.auth.signInWithPassword({ email: u.user.email!, password: peppered ? await derivePw(pepper, current_password) : current_password });
    if (ve) return json({ error: "Password saat ini salah." }, 400);
    await gateOk(admin, me.username, ipH);

    const { error } = await admin.auth.admin.updateUserById(u.user.id, { password: await derivePw(pepper, new_password) });
    if (error) return json({ error: error.message }, 400);
    await markPeppered(admin, u.user.id);
    await admin.from("kedip_profiles").update({ must_change_password: false, password_changed_at: new Date().toISOString() }).eq("id", u.user.id);
    return json({ ok: true });
  } catch (e) {
    return json({ error: "Gagal mengganti password" }, 500);
  }
});
