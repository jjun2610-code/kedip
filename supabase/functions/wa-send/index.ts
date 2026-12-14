// Mode GATEWAY WhatsApp. Aktif hanya jika Admin menyalakan wa_gateway_enabled dan URL/token gateway diisi di aplikasi (Pengaturan → WhatsApp).
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const auth = req.headers.get("Authorization") ?? "";
    const userClient = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const { data: u } = await userClient.auth.getUser();
    if (!u?.user) return json({ error: "Sesi tidak valid" }, 401);
    const { data: me } = await admin.from("kedip_profiles").select("role, active").eq("id", u.user.id).maybeSingle();
    if (!me?.active || !["ADMIN", "TU", "GURU"].includes(me.role)) return json({ error: "Tidak berhak" }, 403);

    const { data: st } = await admin.from("kedip_settings").select("wa_mode, wa_gateway_enabled").eq("id", 1).single();
    if (st?.wa_mode !== "GATEWAY" || !st.wa_gateway_enabled) return json({ error: "Mode Gateway belum diaktifkan Admin" }, 409);
    // Kredensial diisi Admin lewat aplikasi (tabel kedip_secrets, hanya terbaca service_role); secret Edge Function = cadangan
    const { data: sec } = await admin.from("kedip_secrets").select("key, value").in("key", ["WA_GATEWAY_URL", "WA_GATEWAY_TOKEN"]);
    const sv = (k: string) => sec?.find((r) => r.key === k)?.value;
    const gw = sv("WA_GATEWAY_URL") || Deno.env.get("WA_GATEWAY_URL"), tk = sv("WA_GATEWAY_TOKEN") || Deno.env.get("WA_GATEWAY_TOKEN");
    if (!gw || !tk) return json({ error: "Kredensial gateway belum diisi. Admin: Pengaturan → WhatsApp." }, 409);

    const { student_id, att_date, message } = await req.json();
    // RLS pengguna menentukan apakah siswa ini boleh diakses (guru hanya kelasnya)
    const { data: stu } = await userClient.from("kedip_students").select("id, parent_wa").eq("id", student_id).maybeSingle();
    if (!stu) return json({ error: "Siswa tidak ditemukan atau tidak berhak" }, 403);
    if (!stu.parent_wa || !/^62[0-9]{8,13}$/.test(stu.parent_wa)) return json({ error: "Nomor WhatsApp orang tua tidak valid" }, 400);
    const text = String(message ?? "").slice(0, 1000);
    if (!text) return json({ error: "Pesan kosong" }, 400);

    // catat dulu: indeks unik mencegah pesan ganda
    const { data: log, error: le } = await admin.from("kedip_wa_logs").insert({
      student_id, att_date, phone: stu.parent_wa, message: text, mode: "GATEWAY", status: "DIBUKA", sent_by: u.user.id,
    }).select("id").single();
    if (le) return json({ error: le.code === "23505" ? "Pesan untuk siswa ini hari ini sudah dikirim" : le.message }, le.code === "23505" ? 409 : 400);

    const res = await fetch(gw, { method: "POST", headers: { Authorization: tk, "Content-Type": "application/json" }, body: JSON.stringify({ target: stu.parent_wa, message: text }) });
    if (!res.ok) {
      await admin.from("kedip_wa_logs").update({ status: "GAGAL", error: `HTTP ${res.status}` }).eq("id", log.id);
      return json({ error: `Gateway menolak (HTTP ${res.status})` }, 502);
    }
    await admin.from("kedip_wa_logs").update({ status: "TERKIRIM" }).eq("id", log.id);
    return json({ ok: true });
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
