// Endpoint presensi RFID untuk ESP32. Autentikasi perangkat: header x-device-key.
import { createClient } from "npm:@supabase/supabase-js@2";

const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ ok: false, code: "METODE", message: "Gunakan POST" }, 405);
  const key = req.headers.get("x-device-key") ?? "";
  if (key.length < 20 || key.length > 128) return json({ ok: false, code: "DEVICE_TIDAK_SAH", message: "Perangkat tidak sah" }, 401);
  let uid = "";
  try { uid = String((await req.json()).uid ?? "").toUpperCase().replace(/[^0-9A-F]/g, ""); } catch { /* ignore */ }
  if (uid.length < 4 || uid.length > 20) return json({ ok: false, code: "UID_TIDAK_VALID", message: "UID tidak valid" }, 400);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
  const { data, error } = await admin.rpc("kedip_scan_device", { p_key: key, p_uid: uid });
  if (error) return json({ ok: false, code: "SERVER", message: "Gagal menyimpan, ulangi" }, 500);
  const status = data?.code === "DEVICE_TIDAK_SAH" ? 401 : 200;
  // Kunci salah: tahan 1 detik agar banjir percobaan tidak menguras sumber daya (kunci asli 192 bit, tidak bisa ditebak).
  if (status === 401) await new Promise((r) => setTimeout(r, 1000));
  // hanya kirim data minimal ke perangkat
  return json({ ok: data.ok, code: data.code, message: data.message, name: data.student?.full_name ?? null, status: data.status ?? null }, status);
});
