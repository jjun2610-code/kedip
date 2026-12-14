// backup-run: backup database KEDIP ke Google Drive (privat) + verifikasi + rotasi.
// Pemicu: Admin (JWT) = MANUAL, atau penjadwal database (pg_cron) dengan token sekali pakai x-backup-token = OTOMATIS.
// Token dibuat oleh database (tabel kedip_backup_triggers, tidak bisa ditulis klien), berlaku 5 menit, dihapus saat dipakai.
import { clientIp, derivePw, gateBegin, gateOk, getPepper, ipHash, isPeppered, waitText } from "./pwguard.ts";
import { createClient } from "npm:@supabase/supabase-js@2";
import { Drive } from "./drive.ts";
import { runBackup, type BPorts, type BackupRow, type Kind } from "./backup.ts";
import { restoreFlow, type RPorts } from "./restore.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-backup-token",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const must = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data; };
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Metode tidak diizinkan" }, 405);
  try {
    const cid = Deno.env.get("GOOGLE_CLIENT_ID"), sec = Deno.env.get("GOOGLE_CLIENT_SECRET"), rt = Deno.env.get("GOOGLE_REFRESH_TOKEN");
    if (!cid || !sec || !rt) return json({ error: "Google Drive belum dikonfigurasi di server" }, 503);
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

    // Otorisasi
    let kind: Kind, userId: string | null = null, adminEmail: string | null = null;
    const trig = req.headers.get("x-backup-token");
    if (trig) {
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(trig)) return json({ error: "Tidak berhak" }, 403);
      // atomik: hapus-dan-kembalikan, sehingga token hanya bisa dipakai sekali
      const { data: used } = await db.from("kedip_backup_triggers").delete().eq("token", trig).gt("created_at", new Date(Date.now() - 5 * 60_000).toISOString()).select("token");
      if (!used || used.length !== 1) return json({ error: "Tidak berhak" }, 403);
      kind = "OTOMATIS";
    } else {
      const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /i, "");
      const { data: u, error } = await db.auth.getUser(token);
      if (error || !u?.user) return json({ error: "Sesi tidak valid" }, 401);
      const { data: me } = await db.from("kedip_profiles").select("role, active, must_change_password").eq("id", u.user.id).maybeSingle();
      if (!me || !me.active || me.must_change_password || me.role !== "ADMIN") return json({ error: "Hanya Admin" }, 403);
      kind = "MANUAL"; userId = u.user.id;
      adminEmail = u.user.email ?? null;
    }

    const ports: BPorts = {
      async readTable(name, from, to) {
        const { data, error } = await db.from(name).select("*").order("created_at", { ascending: true, nullsFirst: true }).range(from, to);
        if (error) { // tabel tanpa created_at (mis. settings, drive_folders)
          const r = await db.from(name).select("*").range(from, to);
          if (r.error) throw new Error(`${name}: ${r.error.message}`);
          return r.data ?? [];
        }
        return data ?? [];
      },
      async running() {
        const cutoff = new Date(Date.now() - 10 * 60_000).toISOString();
        must(await db.from("kedip_backups").update({ status: "GAGAL", error: "Terhenti (melebihi 10 menit)", finished_at: new Date().toISOString() }).eq("status", "BERJALAN").lt("started_at", cutoff));
        const rows = must(await db.from("kedip_backups").select("id").eq("status", "BERJALAN").limit(1));
        return (rows ?? []).length > 0;
      },
      async startRow(k, uid) { return must(await db.from("kedip_backups").insert({ kind: k, status: "BERJALAN", created_by: uid }).select("id").single()).id; },
      async finishOk(id, v) {
        const now = new Date().toISOString();
        must(await db.from("kedip_backups").update({ status: "BERHASIL", file_id: v.file_id, size_bytes: v.size_bytes, sha256: v.sha256, row_counts: v.row_counts, verified_at: now, finished_at: now, error: null }).eq("id", id));
      },
      async finishFail(id, error) { must(await db.from("kedip_backups").update({ status: "GAGAL", error: error.slice(0, 900), finished_at: new Date().toISOString() }).eq("id", id)); },
      async insertFile(row) { return must(await db.from("kedip_files").insert(row).select("id, drive_file_id").single()); },
      async getFolders() {
        const rows = must(await db.from("kedip_drive_folders").select("key, drive_folder_id")) ?? [];
        return Object.fromEntries(rows.map((r: { key: string; drive_folder_id: string }) => [r.key, r.drive_folder_id]));
      },
      async saveFolder(key, driveId) { must(await db.from("kedip_drive_folders").upsert({ key, drive_folder_id: driveId, updated_at: new Date().toISOString() })); },
      async listRotatable() {
        const rows = must(await db.from("kedip_backups").select("id, kind, status, started_at, rotated_at, file_id, kedip_files(drive_file_id)").eq("kind", "OTOMATIS").eq("status", "BERHASIL").is("rotated_at", null).order("started_at", { ascending: false })) ?? [];
        return rows.map((r: any): BackupRow & { drive_file_id: string | null } => ({ id: r.id, kind: r.kind, status: r.status, started_at: r.started_at, rotated_at: r.rotated_at, file_id: r.file_id, drive_file_id: r.kedip_files?.drive_file_id ?? null }));
      },
      async markRotated(backupId, fileId) {
        must(await db.from("kedip_backups").update({ rotated_at: new Date().toISOString() }).eq("id", backupId));
        must(await db.from("kedip_files").update({ deleted_at: new Date().toISOString() }).eq("id", fileId));
      },
      async log(action, detail) { must(await db.from("kedip_activity_logs").insert({ user_id: userId, action, entity: "kedip_backups", entity_id: String(detail.backup_id ?? ""), detail })); },
      drive: new Drive({ clientId: cid, clientSecret: sec, refreshToken: rt }),
      now: () => new Date(),
    };
    // Pemulihan (restore): hanya lewat jalur Admin (JWT), tidak pernah lewat token jadwal
    let body: any = {};
    try { body = await req.json(); } catch { /* badan kosong = backup biasa */ }
    if (body?.action === "restore") {
      if (kind !== "MANUAL" || !userId) return json({ error: "Tidak berhak" }, 403);
      const rports: RPorts = {
        ...ports,
        async getBackup(id) {
          const { data } = await db.from("kedip_backups").select("id,status,verified_at,sha256,size_bytes,row_counts,kedip_files(drive_file_id)").eq("id", id).maybeSingle();
          if (!data) return null;
          return { id: data.id, status: data.status, verified_at: data.verified_at, sha256: data.sha256, size_bytes: data.size_bytes, row_counts: data.row_counts, drive_file_id: (data as any).kedip_files?.drive_file_id ?? null };
        },
        async checkPassword(pw) {
          if (!adminEmail) return false;
          // Pembatas yang sama dengan login (kunci: username admin + IP) agar kata sandi tidak bisa ditebak lewat jalur restore
          const pepper = await getPepper(db);
          const uname = adminEmail.replace(/@kedip\.local$/, "");
          const ipH = await ipHash(pepper, clientIp(req));
          const gate = await gateBegin(db, uname, ipH);
          if (!gate.ok) throw new Error(`Terlalu banyak percobaan. Coba lagi dalam ${waitText(gate.retry_after ?? 60)}.`);
          const anon = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
          const peppered = await isPeppered(db, userId);
          const { data, error } = await anon.auth.signInWithPassword({ email: adminEmail, password: peppered ? await derivePw(pepper, pw) : pw });
          const ok = !error && data?.user?.id === userId;
          if (ok) await gateOk(db, uname, ipH);
          return ok;
        },
        async restoreRpc(snapshot, apply) {
          const { data, error } = await db.rpc("kedip_restore", { p_snapshot: snapshot, p_apply: apply });
          if (error) throw new Error(error.message);
          return data as Record<string, unknown>;
        },
      };
      const rr = await restoreFlow(rports, body, userId);
      return json(rr.ok ? { ok: true, result: rr.result, pre_restore_backup_id: rr.pre_restore_backup_id } : { ok: false, error: rr.error, pre_restore_backup_id: rr.pre_restore_backup_id }, rr.status);
    }
    const r = await runBackup(ports, kind, userId);
    return json(r, r.ok ? 200 : (r.backup_id ? 500 : 409));
  } catch (e) {
    console.error("backup-run", e instanceof Error ? e.name + ": " + e.message.slice(0, 200) : "error");
    return json({ error: "Terjadi kesalahan server" }, 500);
  }
});
