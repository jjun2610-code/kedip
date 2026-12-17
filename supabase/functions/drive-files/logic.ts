// Logika murni drive-files: otorisasi, validasi, alur unggah/ambil/hapus. Semua I/O lewat "ports" supaya bisa diuji.
import { sha256Hex } from "./drive.ts";

export const PHOTO_MAX = 300 * 1024;
export const ASSET_MAX = 2 * 1024 * 1024;
export type Kind = "FOTO_SISWA" | "FOTO_SISWA_ASLI" | "FOTO_SISWA_PNG" | "FOTO_GURU" | "LOGO" | "TEMPLATE_KARTU" | "TANDA_TANGAN" | "STEMPEL";
export const KIND_INFO: Record<Kind, { owner: "STUDENT" | "PROFILE" | "SCHOOL"; folder: string; max: number; mimes?: string[]; keepOld?: boolean }> = {
  // FOTO_SISWA = pasfoto latar merah; dipakai kartu/avatar lewat kedip_students.photo_file_id.
  // FOTO_SISWA_ASLI (foto asli) dan FOTO_SISWA_PNG (latar transparan) hanya terhubung lewat owner_id = ID siswa.
  // keepOld: berkas lama TIDAK dibuang dari Drive saat diganti (baris lama hanya diberi deleted_at = riwayat).
  FOTO_SISWA: { owner: "STUDENT", folder: "DATA_SISWA", max: PHOTO_MAX, keepOld: true },
  FOTO_SISWA_ASLI: { owner: "STUDENT", folder: "DATA_SISWA", max: ASSET_MAX, keepOld: true },
  FOTO_SISWA_PNG: { owner: "STUDENT", folder: "DATA_SISWA", max: ASSET_MAX, mimes: ["image/png"], keepOld: true },
  FOTO_GURU: { owner: "PROFILE", folder: "DATA_GURU", max: PHOTO_MAX },
  LOGO: { owner: "SCHOOL", folder: "LOGO_SEKOLAH", max: ASSET_MAX },
  TEMPLATE_KARTU: { owner: "SCHOOL", folder: "TEMPLATE_KARTU", max: ASSET_MAX },
  TANDA_TANGAN: { owner: "SCHOOL", folder: "TANDA_TANGAN", max: ASSET_MAX },
  STEMPEL: { owner: "SCHOOL", folder: "STEMPEL", max: ASSET_MAX },
};
export const FOLDERS = ["DATA_SISWA", "DATA_GURU", "LOGO_SEKOLAH", "TEMPLATE_KARTU", "TANDA_TANGAN", "STEMPEL", "DOKUMEN_PENDUKUNG", "BACKUP_DATABASE", "BACKUP_MANUAL"];
const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export interface Actor { id: string; role: string; active: boolean; must_change_password: boolean; permissions: string[]; student_id: string | null }
export interface FileRow { id: string; drive_file_id: string; kind: Kind; owner_type: string; owner_id: string | null; mime: string; size_bytes: number; sha256: string | null; deleted_at: string | null }
export interface Ports {
  getActor(token: string): Promise<Actor | null>;
  getStudentClass(id: string): Promise<{ exists: boolean; class_id: string | null }>;
  profileExists(id: string): Promise<boolean>;
  isHomeroom(userId: string, classId: string): Promise<boolean>;
  getFile(id: string): Promise<FileRow | null>;
  activeFile(kind: Kind, ownerId: string | null): Promise<FileRow | null>;
  getFolders(): Promise<Record<string, string>>;
  saveFolder(key: string, driveId: string): Promise<void>;
  insertFile(row: Record<string, unknown>): Promise<FileRow>;
  softDelete(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  setPointer(kind: Kind, ownerId: string | null, fileId: string | null): Promise<void>;
  log(entry: { user_id: string; action: string; entity_id: string; detail: Record<string, unknown> }): Promise<void>;
  drive: { ensureFolder(n: string, p: string | null): Promise<string>; upload(n: string, m: string, b: Uint8Array, p: string): Promise<{ id: string }>; download(id: string): Promise<Uint8Array>; trash(id: string): Promise<void> };
}
export type Out = { status: number; body?: unknown; bytes?: Uint8Array; headers?: Record<string, string> };
const err = (status: number, error: string): Out => ({ status, body: { error } });

// Deteksi tipe dari isi berkas (bukan dari klaim klien)
export function sniff(b: Uint8Array): string | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}

// Aturan akses. Dievaluasi di server; ID dari klien tidak pernah dipercaya.
export async function authorize(p: Ports, a: Actor, op: "read" | "write", kind: Kind, ownerId: string | null): Promise<boolean> {
  if (!a.active || a.must_change_password) return false;
  if (a.role === "ADMIN") return true;
  const info = KIND_INFO[kind];
  if (info.owner === "SCHOOL") return op === "read"; // logo/template/ttd/stempel: semua pengguna aktif boleh melihat, hanya Admin mengubah
  if (!ownerId) return false;
  if (info.owner === "PROFILE") return op === "read" && a.id === ownerId; // foto guru: Admin atau pemilik (baca)
  // FOTO_SISWA
  const s = await p.getStudentClass(ownerId);
  if (!s.exists) return false;
  if (a.role === "TU") return op === "read" || a.permissions.includes("siswa"); // TU: perilaku lama (kedip_has_perm('siswa'))
  // Guru: melihat foto semua siswa (dibutuhkan untuk verifikasi wajah di layar Scan; kedip_scan sudah
  // memberi nama & foto_file_id kepada semua guru). Mengubah/menghapus tetap hanya wali kelas.
  if (a.role === "GURU") return op === "read" || (!!s.class_id && await p.isHomeroom(a.id, s.class_id));
  if (a.role === "SISWA") return op === "read" && a.student_id === ownerId;
  return false;
}

async function folderId(p: Ports, key: string): Promise<string> {
  const map = await p.getFolders();
  if (map[key]) return map[key];
  let root = map.ROOT;
  if (!root) { root = await p.drive.ensureFolder("KEDIP", null); await p.saveFolder("ROOT", root); }
  const id = await p.drive.ensureFolder(key, root);
  await p.saveFolder(key, id);
  return id;
}

export function decodeB64(s: string): Uint8Array | null {
  try { const bin = atob(s); const o = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) o[i] = bin.charCodeAt(i); return o; } catch { return null; }
}

export async function uploadFile(p: Ports, token: string, input: { kind?: string; owner_id?: string | null; data_b64?: string }): Promise<Out> {
  const a = await p.getActor(token);
  if (!a) return err(401, "Sesi tidak valid");
  const kind = input.kind as Kind;
  const info = KIND_INFO[kind];
  if (!info) return err(400, "Jenis file tidak dikenal");
  const ownerId = info.owner === "SCHOOL" ? null : String(input.owner_id ?? "");
  if (info.owner !== "SCHOOL" && !UUID.test(ownerId!)) return err(400, "Pemilik tidak valid");
  if (!await authorize(p, a, "write", kind, ownerId)) return err(403, "Tidak berhak");
  if (info.owner === "PROFILE" && !await p.profileExists(ownerId!)) return err(404, "Pengguna tidak ditemukan");
  const bytes = typeof input.data_b64 === "string" ? decodeB64(input.data_b64) : null;
  if (!bytes || bytes.length === 0) return err(400, "Data gambar kosong atau rusak");
  if (bytes.length > info.max) return err(413, `Ukuran maksimal ${Math.round(info.max / 1024)} KB`);
  const mime = sniff(bytes);
  if (!mime) return err(415, "Hanya JPEG, PNG, atau WebP");
  if (info.mimes && !info.mimes.includes(mime)) return err(415, "Jenis gambar tidak sesuai untuk berkas ini");
  const hash = await sha256Hex(bytes);
  const folder = await folderId(p, info.folder);
  const name = `${kind}_${ownerId ?? "sekolah"}_${Date.now()}.${EXT[mime]}`;
  const up = await p.drive.upload(name, mime, bytes, folder);

  const old = await p.activeFile(kind, ownerId);
  let created: FileRow | null = null;
  try {
    if (old) await p.softDelete(old.id);
    created = await p.insertFile({ drive_file_id: up.id, kind, owner_type: info.owner, owner_id: ownerId, name, mime, size_bytes: bytes.length, sha256: hash, created_by: a.id });
    await p.setPointer(kind, ownerId, created.id);
  } catch (e) {
    // kompensasi: kembalikan keadaan lama, buang unggahan baru
    if (created) await p.softDelete(created.id).catch(() => {});
    if (old) await p.restore(old.id).catch(() => {});
    await p.drive.trash(up.id).catch(() => {});
    return err(500, "Gagal menyimpan metadata foto; perubahan dibatalkan");
  }
  if (old && !info.keepOld) await p.drive.trash(old.drive_file_id).catch(() => {});
  await p.log({ user_id: a.id, action: old ? "FILE_REPLACE" : "FILE_UPLOAD", entity_id: created.id, detail: { kind, owner_id: ownerId, size: bytes.length } }).catch(() => {});
  return { status: 200, body: { ok: true, file: { id: created.id, kind, mime, size_bytes: bytes.length } } };
}

export async function getFile(p: Ports, token: string, fileId: string, ifNoneMatch: string | null): Promise<Out> {
  const a = await p.getActor(token);
  if (!a) return err(401, "Sesi tidak valid");
  if (!UUID.test(fileId)) return err(404, "Tidak ditemukan");
  const row = await p.getFile(fileId);
  // tidak ada / terhapus / tidak berhak -> respons sama (404) agar ID tidak bisa ditebak
  if (!row || row.deleted_at || !KIND_INFO[row.kind] || !await authorize(p, a, "read", row.kind, row.owner_id)) return err(404, "Tidak ditemukan");
  const etag = `"${row.sha256 ?? row.id}"`;
  const base = { ETag: etag, "Cache-Control": "private, max-age=3600", "X-Content-Type-Options": "nosniff", Vary: "Authorization" };
  if (ifNoneMatch === etag) return { status: 304, headers: base };
  const bytes = await p.drive.download(row.drive_file_id);
  return { status: 200, bytes, headers: { ...base, "Content-Type": row.mime } };
}

export async function deleteFile(p: Ports, token: string, fileId: string): Promise<Out> {
  const a = await p.getActor(token);
  if (!a) return err(401, "Sesi tidak valid");
  if (!UUID.test(fileId)) return err(404, "Tidak ditemukan");
  const row = await p.getFile(fileId);
  if (!row || row.deleted_at || !KIND_INFO[row.kind]) return err(404, "Tidak ditemukan");
  if (!await authorize(p, a, "write", row.kind, row.owner_id)) return err(404, "Tidak ditemukan");
  await p.softDelete(row.id);
  try { await p.setPointer(row.kind, row.owner_id, null); } catch { await p.restore(row.id).catch(() => {}); return err(500, "Gagal menghapus; dibatalkan"); }
  await p.drive.trash(row.drive_file_id).catch(() => {});
  await p.log({ user_id: a.id, action: "FILE_DELETE", entity_id: row.id, detail: { kind: row.kind, owner_id: row.owner_id } }).catch(() => {});
  return { status: 200, body: { ok: true } };
}
