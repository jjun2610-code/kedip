import { createClient } from "npm:@supabase/supabase-js@2";
import { derivePw, gateReset, getPepper, markPeppered } from "./pwguard.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const ROLES = ["ADMIN", "GURU", "TU", "SISWA"];
const PERMS = ["siswa", "kelas", "presensi"];
const USERNAME = /^[a-z0-9._-]{3,40}$/;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Metode tidak diizinkan" }, 405);
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /i, "");
    const { data: u, error: ue } = await admin.auth.getUser(token);
    if (ue || !u?.user) return json({ error: "Sesi tidak valid" }, 401);
    const { data: me } = await admin.from("kedip_profiles").select("role, active").eq("id", u.user.id).maybeSingle();
    if (!me || !me.active || me.role !== "ADMIN") return json({ error: "Hanya Admin" }, 403);

    const body = await req.json();
    const pepper = await getPepper(admin);
    const email = (name: string) => `${name}@kedip.local`;

    if (body.action === "create") {
      const username = String(body.username ?? "").toLowerCase().trim();
      const role = String(body.role ?? "");
      const password = String(body.password ?? "");
      if (!USERNAME.test(username)) return json({ error: "Username 3-40 karakter: huruf kecil, angka, titik, strip, garis bawah" }, 400);
      if (!ROLES.includes(role)) return json({ error: "Peran tidak valid" }, 400);
      if (password.length < 8) return json({ error: "Password minimal 8 karakter" }, 400);
      const full_name = String(body.full_name ?? "").trim();
      if (full_name.length < 2) return json({ error: "Nama wajib diisi" }, 400);
      const permissions = (Array.isArray(body.permissions) ? body.permissions : []).filter((p: string) => PERMS.includes(p));
      const { data: cu, error: ce } = await admin.auth.admin.createUser({ email: email(username), password: await derivePw(pepper, password), email_confirm: true });
      if (ce || !cu.user) return json({ error: ce?.message ?? "Gagal membuat akun" }, 400);
      await markPeppered(admin, cu.user.id);
      const { error: pe } = await admin.from("kedip_profiles").insert({
        id: cu.user.id, username, full_name, role, nip: body.nip || null, phone: body.phone || null,
        permissions: role === "TU" ? permissions : [], student_id: role === "SISWA" ? body.student_id || null : null, must_change_password: role === "SISWA",
      });
      if (pe) { await admin.auth.admin.deleteUser(cu.user.id); return json({ error: pe.message }, 400); }
      return json({ ok: true, id: cu.user.id });
    }

    if (body.action === "reset_password") {
      const password = String(body.password ?? "");
      if (password.length < 8) return json({ error: "Password minimal 8 karakter" }, 400);
      const { error } = await admin.auth.admin.updateUserById(body.id, { password: await derivePw(pepper, password) });
      if (error) return json({ error: error.message }, 400);
      await markPeppered(admin, body.id);
      await admin.auth.admin.signOut(body.id, "global").catch(() => {});
      const { data: tp } = await admin.from("kedip_profiles").select("username, role").eq("id", body.id).maybeSingle();
      if (tp) {
        await gateReset(admin, tp.username);
        if (tp.role === "SISWA") await admin.from("kedip_profiles").update({ must_change_password: true }).eq("id", body.id);
      }
      return json({ ok: true });
    }

    if (body.action === "set_active") {
      if (body.id === u.user.id) return json({ error: "Tidak dapat menonaktifkan akun sendiri" }, 400);
      const { error } = await admin.from("kedip_profiles").update({ active: !!body.active }).eq("id", body.id);
      if (error) return json({ error: error.message }, 400);
      if (!body.active) await admin.auth.admin.signOut(body.id, "global").catch(() => {});
      return json({ ok: true });
    }

    if (body.action === "delete") {
      if (body.id === u.user.id) return json({ error: "Tidak dapat menghapus akun sendiri" }, 400);
      const { error } = await admin.auth.admin.deleteUser(body.id);
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true });
    }

    if (body.action === "bulk_student_accounts") {
      const ids: string[] = (Array.isArray(body.student_ids) ? body.student_ids : []).slice(0, 300);
      const { data: studs } = await admin.from("kedip_students").select("id, nisn, full_name").in("id", ids).eq("status", "AKTIF");
      const { data: existing } = await admin.from("kedip_profiles").select("student_id").in("student_id", ids);
      const have = new Set((existing ?? []).map((e) => e.student_id));
      let created = 0;
      const skipped: string[] = [];
      for (const s of studs ?? []) {
        if (have.has(s.id)) continue;
        if (!s.nisn || !/^[0-9]{10}$/.test(s.nisn)) { skipped.push(`${s.full_name} (NISN harus 10 digit)`); continue; }
        const username = s.nisn;
        const { data: cu, error: ce } = await admin.auth.admin.createUser({ email: email(username), password: await derivePw(pepper, s.nisn), email_confirm: true });
        if (ce || !cu.user) { skipped.push(`${s.full_name} (${ce?.message})`); continue; }
        await markPeppered(admin, cu.user.id);
        const { error: pe } = await admin.from("kedip_profiles").insert({ id: cu.user.id, username, full_name: s.full_name, role: "SISWA", student_id: s.id, must_change_password: true });
        if (pe) { await admin.auth.admin.deleteUser(cu.user.id); skipped.push(`${s.full_name} (${pe.message})`); continue; }
        created++;
      }
      return json({ ok: true, created, skipped });
    }

    if (body.action === "reset_student_password") {
      const { data: p } = await admin.from("kedip_profiles").select("id, role, student_id").eq("id", body.id).maybeSingle();
      if (!p || p.role !== "SISWA" || !p.student_id) return json({ error: "Bukan akun siswa" }, 400);
      const { data: s } = await admin.from("kedip_students").select("nisn").eq("id", p.student_id).maybeSingle();
      if (!s?.nisn || !/^[0-9]{10}$/.test(s.nisn)) return json({ error: "NISN siswa tidak valid" }, 400);
      const { error } = await admin.auth.admin.updateUserById(p.id, { password: await derivePw(pepper, s.nisn) });
      if (error) return json({ error: error.message }, 400);
      await markPeppered(admin, p.id);
      await admin.from("kedip_profiles").update({ must_change_password: true }).eq("id", p.id);
      await gateReset(admin, s.nisn);
      await admin.auth.admin.signOut(p.id, "global").catch(() => {});
      return json({ ok: true });
    }

    if (body.action === "unlock") {
      // Pemulihan: hapus pembatasan login satu akun tanpa mengubah sandinya
      const uname = String(body.username ?? "").toLowerCase().trim();
      if (!USERNAME.test(uname)) return json({ error: "Username tidak valid" }, 400);
      await gateReset(admin, uname);
      return json({ ok: true });
    }

    return json({ error: "Aksi tidak dikenal" }, 400);
  } catch (e) {
    return json({ error: String((e as Error).message ?? e) }, 500);
  }
});
