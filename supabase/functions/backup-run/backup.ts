// Logika murni backup: ekspor, kompres, unggah, VERIFIKASI (unduh ulang + hash + baca + cocokkan jumlah baris), rotasi.
import { sha256Hex } from "./drive.ts";

export const TABLES = [
  "kedip_settings", "kedip_classes", "kedip_students", "kedip_profiles", "kedip_class_history", "kedip_attendance",
  "kedip_holidays", "kedip_devices", "kedip_wa_logs", "kedip_activity_logs", "kedip_files", "kedip_drive_folders",
] as const;
export const FORMAT = 1;
export type Kind = "OTOMATIS" | "MANUAL" | "PRA_RESTORE";

export interface Snapshot { app: "KEDIP"; format: number; created_at: string; counts: Record<string, number>; tables: Record<string, unknown[]> }
export interface BackupRow { id: string; kind: Kind; status: string; started_at: string; rotated_at: string | null; file_id: string | null }
export interface BPorts {
  readTable(name: string, from: number, to: number): Promise<unknown[]>; // rentang inklusif
  running(): Promise<boolean>; // true bila ada backup BERJALAN <10 menit; yang lebih lama ditandai GAGAL
  startRow(kind: Kind, userId: string | null): Promise<string>;
  finishOk(id: string, v: { file_id: string; size_bytes: number; sha256: string; row_counts: Record<string, number> }): Promise<void>;
  finishFail(id: string, error: string): Promise<void>;
  insertFile(row: Record<string, unknown>): Promise<{ id: string; drive_file_id: string }>;
  getFolders(): Promise<Record<string, string>>;
  saveFolder(key: string, driveId: string): Promise<void>;
  listRotatable(): Promise<(BackupRow & { drive_file_id: string | null })[]>;
  markRotated(backupId: string, fileId: string): Promise<void>;
  log(action: string, detail: Record<string, unknown>): Promise<void>;
  drive: { ensureFolder(n: string, p: string | null): Promise<string>; upload(n: string, m: string, b: Uint8Array, p: string): Promise<{ id: string }>; download(id: string): Promise<Uint8Array>; trash(id: string): Promise<void> };
  now(): Date;
}

export async function gzip(b: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([b]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}
export async function gunzip(b: Uint8Array): Promise<Uint8Array> {
  const s = new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

export async function exportAll(p: BPorts, page = 1000): Promise<Snapshot> {
  const tables: Record<string, unknown[]> = {}, counts: Record<string, number> = {};
  for (const t of TABLES) {
    const all: unknown[] = [];
    for (let from = 0; ; from += page) {
      const rows = await p.readTable(t, from, from + page - 1);
      all.push(...rows);
      if (rows.length < page) break;
    }
    tables[t] = all; counts[t] = all.length;
  }
  return { app: "KEDIP", format: FORMAT, created_at: p.now().toISOString(), counts, tables };
}

// Verifikasi: hash cocok, bisa didekompres, JSON sah, format benar, jumlah baris sama dengan yang diekspor.
export async function verify(bytes: Uint8Array, exp: { size: number; sha256: string; counts: Record<string, number> }): Promise<void> {
  if (bytes.length !== exp.size) throw new Error(`Ukuran berkas di Drive (${bytes.length}) tidak sama dengan yang diunggah (${exp.size})`);
  if (await sha256Hex(bytes) !== exp.sha256) throw new Error("Hash berkas di Drive tidak cocok");
  let snap: Snapshot;
  try { snap = JSON.parse(new TextDecoder().decode(await gunzip(bytes))); } catch { throw new Error("Berkas backup tidak dapat dibaca (dekompresi/JSON gagal)"); }
  if (snap?.app !== "KEDIP" || snap.format !== FORMAT) throw new Error("Format backup tidak dikenal");
  for (const t of TABLES) {
    const n = Array.isArray(snap.tables?.[t]) ? snap.tables[t].length : -1;
    if (n !== exp.counts[t] || snap.counts?.[t] !== exp.counts[t]) throw new Error(`Jumlah baris ${t} tidak cocok (${n} vs ${exp.counts[t]})`);
  }
}

// Zona waktu WIB (UTC+7) untuk pengelompokan hari/minggu/bulan
const wib = (iso: string) => new Date(new Date(iso).getTime() + 7 * 3600_000);
const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const monthKey = (d: Date) => d.toISOString().slice(0, 7);
function weekKey(d: Date): string { // minggu ISO
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dn = t.getUTCDay() || 7; t.setUTCDate(t.getUTCDate() + 4 - dn);
  const y0 = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return `${t.getUTCFullYear()}-W${String(Math.ceil(((+t - +y0) / 86400000 + 1) / 7)).padStart(2, "0")}`;
}

// Pilih backup OTOMATIS yang boleh dirotasi. Simpan: terbaru tiap hari (14 hari), tiap minggu (8), tiap bulan (12).
// MANUAL dan PRA_RESTORE tidak pernah dirotasi. Yang terbaru selalu disimpan.
export function selectForRotation(list: BackupRow[], policy = { daily: 14, weekly: 8, monthly: 12 }): string[] {
  const c = list.filter((b) => b.kind === "OTOMATIS" && b.status === "BERHASIL" && !b.rotated_at && b.file_id)
    .sort((a, b) => b.started_at.localeCompare(a.started_at));
  const keep = new Set<string>();
  if (c[0]) keep.add(c[0].id);
  const pick = (keyFn: (d: Date) => string, n: number) => {
    const seen = new Set<string>();
    for (const b of c) { const k = keyFn(wib(b.started_at)); if (seen.has(k)) continue; if (seen.size >= n) break; seen.add(k); keep.add(b.id); }
  };
  pick(dayKey, policy.daily); pick(weekKey, policy.weekly); pick(monthKey, policy.monthly);
  return c.filter((b) => !keep.has(b.id)).map((b) => b.id);
}

async function folder(p: BPorts, key: string): Promise<string> {
  const map = await p.getFolders();
  if (map[key]) return map[key];
  let root = map.ROOT;
  if (!root) { root = await p.drive.ensureFolder("KEDIP", null); await p.saveFolder("ROOT", root); }
  const id = await p.drive.ensureFolder(key, root);
  await p.saveFolder(key, id);
  return id;
}

export interface RunResult { ok: boolean; backup_id?: string; size_bytes?: number; error?: string; rotated?: number }

export async function runBackup(p: BPorts, kind: Kind, userId: string | null): Promise<RunResult> {
  if (await p.running()) return { ok: false, error: "Backup lain sedang berjalan. Coba lagi beberapa menit." };
  const id = await p.startRow(kind, userId);
  let uploaded: string | null = null;
  try {
    const snap = await exportAll(p);
    const bytes = await gzip(new TextEncoder().encode(JSON.stringify(snap)));
    const hash = await sha256Hex(bytes);
    const f = await folder(p, kind === "MANUAL" ? "BACKUP_MANUAL" : "BACKUP_DATABASE");
    const stamp = p.now().toISOString().replace(/[:.]/g, "-");
    const name = `kedip-${kind.toLowerCase()}-${stamp}.json.gz`;
    const up = await p.drive.upload(name, "application/gzip", bytes, f);
    uploaded = up.id;
    // VERIFIKASI dari Drive, bukan dari memori
    await verify(await p.drive.download(up.id), { size: bytes.length, sha256: hash, counts: snap.counts });
    const fr = await p.insertFile({ drive_file_id: up.id, kind: "BACKUP", owner_type: "SCHOOL", owner_id: null, name, mime: "application/gzip", size_bytes: bytes.length, sha256: hash, created_by: userId });
    await p.finishOk(id, { file_id: fr.id, size_bytes: bytes.length, sha256: hash, row_counts: snap.counts });
    await p.log("BACKUP_OK", { backup_id: id, kind, size: bytes.length }).catch(() => {}); // log tidak boleh membatalkan backup yang sudah valid
    // Rotasi HANYA setelah backup baru terbukti valid; kegagalan rotasi tidak membatalkan backup
    let rotated = 0;
    if (kind === "OTOMATIS") {
      try {
        const all = await p.listRotatable();
        const del = new Set(selectForRotation(all));
        for (const b of all) {
          if (!del.has(b.id) || !b.drive_file_id || !b.file_id) continue;
          await p.drive.trash(b.drive_file_id);
          await p.markRotated(b.id, b.file_id); rotated++;
        }
      } catch (e) { await p.log("BACKUP_ROTATE_FAIL", { backup_id: id, error: String((e as Error).message).slice(0, 200) }).catch(() => {}); }
    }
    return { ok: true, backup_id: id, size_bytes: bytes.length, rotated };
  } catch (e) {
    const msg = String((e as Error).message ?? e).slice(0, 500);
    if (uploaded) await p.drive.trash(uploaded).catch(() => {}); // buang berkas yang gagal diverifikasi
    await p.finishFail(id, msg).catch(() => {});
    await p.log("BACKUP_FAIL", { backup_id: id, kind, error: msg.slice(0, 200) }).catch(() => {});
    return { ok: false, backup_id: id, error: msg };
  }
}
