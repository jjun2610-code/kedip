// Klien Google Drive v3 minimal (REST + fetch). Tanpa dependensi, dapat diuji di Node dan berjalan di Deno.
// Hanya memakai scope drive.file. Kredensial berasal dari secret server; tidak pernah dicatat ke log/pesan galat.
// CATATAN: berkas ini identik di drive-files/ dan backup-run/ (dijaga oleh tes).

const API = "https://www.googleapis.com/drive/v3";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3";
const FOLDER = "application/vnd.google-apps.folder";
const ID = /^[A-Za-z0-9_-]{5,200}$/;
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/'/g, "\\'");

export class DriveAuthError extends Error { name = "DriveAuthError"; }
export class DriveError extends Error {
  status: number;
  constructor(msg: string, status: number) { super(msg); this.status = status; }
}

export interface DriveCfg {
  clientId: string; clientSecret: string; refreshToken: string;
  fetch?: typeof fetch; now?: () => number;
}
export interface Uploaded { id: string; size: number; md5: string | null }

export function checkId(id: string): string {
  if (!ID.test(id)) throw new DriveError("ID Drive tidak valid", 400);
  return id;
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export class Drive {
  cfg: DriveCfg; f: typeof fetch; now: () => number; tok: string | null = null; exp = 0;
  constructor(cfg: DriveCfg) { this.cfg = cfg; this.f = cfg.fetch ?? fetch; this.now = cfg.now ?? Date.now; }

  async token(): Promise<string> {
    if (this.tok && this.now() < this.exp - 60_000) return this.tok;
    const r = await this.f("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: this.cfg.clientId, client_secret: this.cfg.clientSecret,
        refresh_token: this.cfg.refreshToken, grant_type: "refresh_token",
      }),
    });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) {
      const e = String(j.error ?? r.status);
      if (["invalid_grant", "invalid_client", "unauthorized_client"].includes(e)) {
        throw new DriveAuthError("Otorisasi Google tidak berlaku (token dicabut/kedaluwarsa). Buat ulang refresh token.");
      }
      throw new DriveError(`Gagal meminta token Google: ${e}`, r.status);
    }
    this.tok = j.access_token; this.exp = this.now() + Number(j.expires_in ?? 3600) * 1000;
    return this.tok!;
  }

  async req(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
    const t = await this.token();
    const r = await this.f(url, { ...init, headers: { ...((init.headers as Record<string, string>) ?? {}), Authorization: `Bearer ${t}` } });
    if (r.status === 401 && retry) { this.tok = null; return this.req(url, init, false); }
    if (!r.ok) {
      let m = "";
      try { m = (await r.json())?.error?.message ?? ""; } catch { /* abaikan */ }
      throw new DriveError(`Drive ${r.status}: ${String(m).slice(0, 200)}`, r.status);
    }
    return r;
  }

  async ensureFolder(name: string, parent: string | null): Promise<string> {
    if (parent) checkId(parent);
    const qs = `name='${esc(name)}' and mimeType='${FOLDER}' and trashed=false and '${parent ?? "root"}' in parents`;
    const l = await this.req(`${API}/files?q=${encodeURIComponent(qs)}&fields=files(id)&pageSize=1&spaces=drive`);
    const found = (await l.json()).files?.[0]?.id;
    if (found) return found;
    const c = await this.req(`${API}/files?fields=id`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, mimeType: FOLDER, ...(parent ? { parents: [parent] } : {}) }),
    });
    return (await c.json()).id;
  }

  async upload(name: string, mime: string, bytes: Uint8Array, parent: string): Promise<Uploaded> {
    checkId(parent);
    const b = "kedip" + crypto.randomUUID().replace(/-/g, "");
    const enc = new TextEncoder();
    const head = enc.encode(`--${b}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({ name, parents: [parent] })}\r\n--${b}\r\nContent-Type: ${mime}\r\n\r\n`);
    const tail = enc.encode(`\r\n--${b}--`);
    const body = new Uint8Array(head.length + bytes.length + tail.length);
    body.set(head, 0); body.set(bytes, head.length); body.set(tail, head.length + bytes.length);
    const r = await this.req(`${UPLOAD}/files?uploadType=multipart&fields=id,size,md5Checksum`, {
      method: "POST", headers: { "Content-Type": `multipart/related; boundary=${b}` }, body,
    });
    const j = await r.json();
    return { id: j.id, size: Number(j.size ?? bytes.length), md5: j.md5Checksum ?? null };
  }

  async download(id: string): Promise<Uint8Array> {
    const r = await this.req(`${API}/files/${checkId(id)}?alt=media`);
    return new Uint8Array(await r.arrayBuffer());
  }

  async trash(id: string): Promise<void> {
    await this.req(`${API}/files/${checkId(id)}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }),
    });
  }

  async remove(id: string): Promise<void> {
    await this.req(`${API}/files/${checkId(id)}`, { method: "DELETE" });
  }
}
