// Where uploaded files (homework photos, worksheets) are kept.
//
// - R2 (binding FILES) when it is set up: free up to 10 GB, but Cloudflare asks for a card to turn it on.
// - Otherwise a second, separate D1 database (binding FILES_DB): free with no card, but each free
//   database holds at most 500 MB, so it suits a pilot. Files are stored as base64 text split into
//   parts below D1's 2 MB row limit.
//
// Reads try R2 first, then D1, so turning R2 on later needs no migration: old files keep working.

const PART = 900_000; // bytes per row before base64 (about 1.2 MB of text)
export const D1_MAX_BYTES = 4 * 1024 * 1024;

export const storageMode = (env) => (env.FILES ? 'r2' : env.FILES_DB ? 'd1' : null);

function toB64(u8) {
  if (typeof u8.toBase64 === 'function') return u8.toBase64();
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(b64) {
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(b64);
  const bin = atob(b64); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

export async function putFile(env, key, file, contentType) {
  if (env.FILES) { await env.FILES.put(key, file.stream(), { httpMetadata: { contentType } }); return; }
  if (!env.FILES_DB) throw new Error('No file storage is configured (FILES or FILES_DB).');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const stmts = [];
  for (let i = 0, part = 0; part === 0 || i < bytes.length; i += PART, part += 1) {
    stmts.push(env.FILES_DB.prepare('INSERT INTO blobs (key, part, data) VALUES (?, ?, ?)').bind(key, part, toB64(bytes.subarray(i, i + PART))));
  }
  await env.FILES_DB.batch(stmts);
}

/** Returns a body for `new Response(...)`, or null if the file is missing. */
export async function getFile(env, key) {
  if (env.FILES) { const obj = await env.FILES.get(key); if (obj) return obj.body; }
  if (env.FILES_DB) {
    const { results } = await env.FILES_DB.prepare('SELECT data FROM blobs WHERE key = ? ORDER BY part').bind(key).all();
    if (results.length) return results.length === 1 ? fromB64(results[0].data) : new Blob(results.map((r) => fromB64(r.data)));
  }
  return null;
}

export async function deleteFile(env, key) {
  if (env.FILES) await env.FILES.delete(key);
  if (env.FILES_DB) await env.FILES_DB.prepare('DELETE FROM blobs WHERE key = ?').bind(key).run();
}
