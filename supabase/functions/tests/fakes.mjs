// Drive tiruan di memori (subset API v3 yang dipakai KEDIP) + utilitas tes.
export function fakeDrive({ corruptDownloads = false, failUpload = false } = {}) {
  const files = new Map(); // id -> {name, mime, parents, bytes, trashed, folder}
  let n = 0;
  const calls = { token: 0, upload: 0, trash: [], download: 0 };
  const parseMultipart = (body, ctype) => {
    const b = /boundary=(.+)$/.exec(ctype)[1];
    const text = Buffer.from(body).toString('latin1');
    const parts = text.split(`--${b}`).filter((x) => x.trim() && x.trim() !== '--');
    const meta = JSON.parse(parts[0].split('\r\n\r\n')[1].replace(/\r\n$/, ''));
    const hdrEnd = parts[1].indexOf('\r\n\r\n') + 4;
    const mime = /Content-Type: (.+)\r\n/.exec(parts[1])[1];
    const raw = Buffer.from(parts[1].slice(hdrEnd).replace(/\r\n$/, ''), 'latin1');
    return { meta, mime, bytes: new Uint8Array(raw) };
  };
  const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { 'Content-Type': 'application/json' } });
  const fetch = async (url, init = {}) => {
    url = String(url);
    if (url.startsWith('https://oauth2.googleapis.com/token')) {
      calls.token++;
      const p = new URLSearchParams(init.body);
      if (p.get('refresh_token') !== 'RT-OK') return json({ error: 'invalid_grant' }, 400);
      return json({ access_token: 'AT-' + calls.token, expires_in: 3600 });
    }
    const auth = init.headers?.Authorization;
    if (!auth?.startsWith('Bearer AT-')) return json({ error: { message: 'unauth' } }, 401);
    const u = new URL(url);
    if (u.pathname === '/drive/v3/files' && (init.method ?? 'GET') === 'GET') {
      const q = u.searchParams.get('q');
      const name = /name='((?:\\.|[^'])*)'/.exec(q)[1].replace(/\\'/g, "'").replace(/\\\\/g, '\\');
      const par = /'([^']+)' in parents/.exec(q)[1];
      const hit = [...files].find(([, f]) => f.folder && !f.trashed && f.name === name && (f.parents[0] ?? 'root') === par);
      return json({ files: hit ? [{ id: hit[0] }] : [] });
    }
    if (u.pathname === '/drive/v3/files' && init.method === 'POST') {
      const m = JSON.parse(init.body); const id = 'FOLD' + String(++n).padStart(6, '0');
      files.set(id, { name: m.name, parents: m.parents ?? [], folder: true });
      return json({ id });
    }
    if (u.pathname === '/upload/drive/v3/files' && init.method === 'POST') {
      calls.upload++;
      if (failUpload) return json({ error: { message: 'quota' } }, 403);
      const { meta, mime, bytes } = parseMultipart(init.body, init.headers['Content-Type']);
      const id = 'FILE' + String(++n).padStart(6, '0');
      files.set(id, { name: meta.name, parents: meta.parents, mime, bytes });
      return json({ id, size: String(bytes.length), md5Checksum: 'x' });
    }
    const m = /^\/drive\/v3\/files\/([^/]+)$/.exec(u.pathname);
    if (m) {
      const f = files.get(m[1]); if (!f) return json({ error: { message: 'not found' } }, 404);
      if (init.method === 'PATCH') { f.trashed = true; calls.trash.push(m[1]); return json({ id: m[1] }); }
      if (init.method === 'DELETE') { files.delete(m[1]); return new Response(null, { status: 204 }); }
      if (u.searchParams.get('alt') === 'media') {
        calls.download++;
        let b = f.bytes; if (corruptDownloads) { b = new Uint8Array(b); b[Math.floor(b.length / 2)] ^= 0xff; }
        return new Response(b, { status: 200 });
      }
    }
    return json({ error: { message: 'unhandled ' + url } }, 500);
  };
  return { fetch, files, calls };
}

export const JPEG = (n = 2000) => { const b = new Uint8Array(n); b.set([0xff, 0xd8, 0xff, 0xe0]); for (let i = 4; i < n; i++) b[i] = (i * 7) & 255; return b; };
export const b64 = (u8) => Buffer.from(u8).toString('base64');
export const uuid = (k) => `00000000-0000-4000-8000-${String(k).padStart(12, '0')}`;
