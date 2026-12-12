// drive-files: unggah/ambil/hapus file privat di Google Drive. Kredensial Google hanya dari secret server.
// GET  ?file=<uuid kedip_files.id>  -> isi gambar (Authorization: Bearer <JWT pengguna>)
// POST {action:"upload", kind, owner_id, data_b64} | {action:"delete", file_id}
import { createClient } from "npm:@supabase/supabase-js@2";
import { Drive } from "./drive.ts";
import { deleteFile, getFile, uploadFile, type Kind, type Ports } from "./logic.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, if-none-match",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Expose-Headers": "etag",
};
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const must = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data; };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  try {
    const cid = Deno.env.get("GOOGLE_CLIENT_ID"), sec = Deno.env.get("GOOGLE_CLIENT_SECRET"), rt = Deno.env.get("GOOGLE_REFRESH_TOKEN");
    if (!cid || !sec || !rt) return json({ error: "Google Drive belum dikonfigurasi di server" }, 503);
    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
    const drive = new Drive({ clientId: cid, clientSecret: sec, refreshToken: rt });

    const ports: Ports = {
      async getActor(token) {
        const { data: u, error } = await db.auth.getUser(token);
        if (error || !u?.user) return null;
        const { data: p } = await db.from("kedip_profiles").select("id, role, active, must_change_password, permissions, student_id").eq("id", u.user.id).maybeSingle();
        return p ? { id: p.id, role: p.role, active: p.active, must_change_password: p.must_change_password, permissions: p.permissions ?? [], student_id: p.student_id } : null;
      },
      async getStudentClass(id) {
        const { data } = await db.from("kedip_students").select("class_id").eq("id", id).maybeSingle();
        return { exists: !!data, class_id: data?.class_id ?? null };
      },
      async profileExists(id) { const { data } = await db.from("kedip_profiles").select("id").eq("id", id).maybeSingle(); return !!data; },
      async isHomeroom(userId, classId) {
        const { data } = await db.from("kedip_classes").select("id").eq("id", classId).eq("homeroom_teacher_id", userId).maybeSingle();
        return !!data;
      },
      async getFile(id) { return must(await db.from("kedip_files").select("*").eq("id", id).maybeSingle()); },
      async activeFile(kind, ownerId) {
        let q = db.from("kedip_files").select("*").eq("kind", kind).is("deleted_at", null);
        q = ownerId ? q.eq("owner_id", ownerId) : q.is("owner_id", null);
        return must(await q.limit(1).maybeSingle());
      },
      async getFolders() {
        const rows = must(await db.from("kedip_drive_folders").select("key, drive_folder_id")) ?? [];
        return Object.fromEntries(rows.map((r: { key: string; drive_folder_id: string }) => [r.key, r.drive_folder_id]));
      },
      async saveFolder(key, driveId) { must(await db.from("kedip_drive_folders").upsert({ key, drive_folder_id: driveId, updated_at: new Date().toISOString() })); },
      async insertFile(row) { return must(await db.from("kedip_files").insert(row).select("*").single()); },
      async softDelete(id) { must(await db.from("kedip_files").update({ deleted_at: new Date().toISOString() }).eq("id", id)); },
      async restore(id) { must(await db.from("kedip_files").update({ deleted_at: null }).eq("id", id)); },
      async setPointer(kind: Kind, ownerId, fileId) {
        // logo/template/ttd/stempel belum punya penunjuk di tabel lain (tahap berikutnya)
        if (kind === "FOTO_SISWA") must(await db.from("kedip_students").update({ photo_file_id: fileId }).eq("id", ownerId!));
        if (kind === "FOTO_GURU") must(await db.from("kedip_profiles").update({ photo_file_id: fileId }).eq("id", ownerId!));
      },
      async log(e) { must(await db.from("kedip_activity_logs").insert({ user_id: e.user_id, action: e.action, entity: "kedip_files", entity_id: e.entity_id, detail: e.detail })); },
      drive,
    };

    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /i, "");
    if (req.method === "GET") {
      const id = new URL(req.url).searchParams.get("file") ?? "";
      const o = await getFile(ports, token, id, req.headers.get("If-None-Match"));
      if (o.bytes) return new Response(o.bytes, { status: o.status, headers: { ...cors, ...o.headers } });
      return o.body ? json(o.body, o.status) : new Response(null, { status: o.status, headers: { ...cors, ...o.headers } });
    }
    if (req.method !== "POST") return json({ error: "Metode tidak diizinkan" }, 405);
    const body = await req.json().catch(() => ({}));
    if (body.action === "upload") { const o = await uploadFile(ports, token, body); return json(o.body, o.status); }
    if (body.action === "delete") { const o = await deleteFile(ports, token, String(body.file_id ?? "")); return json(o.body, o.status); }
    return json({ error: "Aksi tidak dikenal" }, 400);
  } catch (e) {
    // jangan membocorkan detail internal/kredensial
    console.error("drive-files", e instanceof Error ? e.name + ": " + e.message.slice(0, 200) : "error");
    const auth = e instanceof Error && e.name === "DriveAuthError";
    return json({ error: auth ? "Otorisasi Google tidak berlaku. Hubungi admin." : "Terjadi kesalahan server" }, auth ? 502 : 500);
  }
});
