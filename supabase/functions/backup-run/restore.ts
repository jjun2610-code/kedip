// Logika pemulihan (restore): validasi backup -> backup PRA_RESTORE -> pemulihan satu transaksi (RPC) -> log.
import { FORMAT, gunzip, runBackup, verify, type BPorts, type Snapshot } from "./backup.ts";

export const CONFIRM = "PULIHKAN";
export interface BackupInfo { id: string; status: string; verified_at: string | null; sha256: string | null; size_bytes: number | null; row_counts: Record<string, number> | null; drive_file_id: string | null }
export interface RPorts extends BPorts {
  getBackup(id: string): Promise<BackupInfo | null>;
  checkPassword(password: string): Promise<boolean>;
  restoreRpc(snapshot: Snapshot, apply: boolean): Promise<Record<string, unknown>>;
}
export interface RestoreReq { backup_id?: unknown; mode?: unknown; password?: unknown; confirm?: unknown }
export interface RestoreRes { ok: boolean; status: number; error?: string; result?: Record<string, unknown>; pre_restore_backup_id?: string }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function loadSnapshot(p: RPorts, id: string): Promise<Snapshot> {
  const b = await p.getBackup(id);
  if (!b) throw new Error("Backup tidak ditemukan");
  if (b.status !== "BERHASIL" || !b.verified_at || !b.sha256 || !b.drive_file_id || !b.row_counts || b.size_bytes == null) throw new Error("Backup ini belum terverifikasi, tidak dapat dipulihkan");
  const bytes = await p.drive.download(b.drive_file_id);
  await verify(bytes, { size: b.size_bytes, sha256: b.sha256, counts: b.row_counts });
  const snap = JSON.parse(new TextDecoder().decode(await gunzip(bytes))) as Snapshot;
  if (snap.app !== "KEDIP" || snap.format !== FORMAT) throw new Error("Format backup tidak dikenal");
  return snap;
}

export async function restoreFlow(p: RPorts, req: RestoreReq, userId: string): Promise<RestoreRes> {
  const id = String(req.backup_id ?? "");
  if (!UUID.test(id)) return { ok: false, status: 400, error: "ID backup tidak valid" };
  const mode = req.mode === "apply" ? "apply" : req.mode === "preview" ? "preview" : null;
  if (!mode) return { ok: false, status: 400, error: "Mode harus preview atau apply" };

  if (mode === "preview") {
    try { return { ok: true, status: 200, result: await p.restoreRpc(await loadSnapshot(p, id), false) }; }
    catch (e) { return { ok: false, status: 422, error: String((e as Error).message).slice(0, 300) }; }
  }

  // apply
  if (req.confirm !== CONFIRM) return { ok: false, status: 400, error: `Ketik ${CONFIRM} untuk mengonfirmasi` };
  let pwOk = false;
  try { pwOk = typeof req.password === "string" && !!req.password && await p.checkPassword(req.password); }
  catch (e) { return { ok: false, status: 429, error: String((e as Error).message).slice(0, 200) }; } // dibatasi pembatas login
  if (!pwOk) {
    await p.log("RESTORE_DENIED", { backup_id: id, reason: "password" }).catch(() => {});
    return { ok: false, status: 403, error: "Kata sandi salah" };
  }
  let snap: Snapshot;
  try { snap = await loadSnapshot(p, id); } catch (e) { return { ok: false, status: 422, error: String((e as Error).message).slice(0, 300) }; }

  const pre = await runBackup(p, "PRA_RESTORE", userId);
  if (!pre.ok) {
    await p.log("RESTORE_ABORT", { backup_id: id, reason: "pra-restore gagal", error: String(pre.error).slice(0, 200) }).catch(() => {});
    return { ok: false, status: 409, error: `Pemulihan dibatalkan, data tidak diubah. Backup pengaman gagal: ${pre.error}` };
  }
  try {
    const result = await p.restoreRpc(snap, true);
    await p.log("RESTORE_OK", { backup_id: id, pre_restore_backup_id: pre.backup_id }).catch(() => {});
    return { ok: true, status: 200, result, pre_restore_backup_id: pre.backup_id };
  } catch (e) {
    const msg = String((e as Error).message ?? e).slice(0, 300);
    await p.log("RESTORE_FAIL", { backup_id: id, pre_restore_backup_id: pre.backup_id, error: msg }).catch(() => {});
    return { ok: false, status: 500, error: `Pemulihan gagal dan dibatalkan otomatis (data tidak berubah): ${msg}`, pre_restore_backup_id: pre.backup_id };
  }
}
