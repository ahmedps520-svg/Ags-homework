// Small client for the Worker API. Writes carry the X-AGS header the server requires (CSRF guard).
import { useCallback, useEffect, useRef, useState } from 'react';

export class ApiError extends Error {
  constructor(status, code, detail, body) { super(code); this.status = status; this.code = code; this.detail = detail; this.body = body; }
}

export async function api(method, path, data) {
  const opts = { method, headers: { 'X-AGS': '1' }, credentials: 'same-origin' };
  if (data instanceof FormData) opts.body = data;
  else if (data !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(data); }
  let res;
  try { res = await fetch(path, opts); } catch { throw new ApiError(0, 'network'); }
  const json = (res.headers.get('content-type') || '').includes('json') ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    if (res.status === 401 && path !== '/api/auth/login') window.dispatchEvent(new Event('ags:signed-out'));
    throw new ApiError(res.status, json?.error || 'server_error', json?.message, json);
  }
  return json;
}
export const get = (p) => api('GET', p);
export const post = (p, d = {}) => api('POST', p, d);
export const put = (p, d = {}) => api('PUT', p, d);
export const del = (p) => api('DELETE', p);

/** Load data for a screen; `reload()` fetches again. */
export function useApi(path) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const seq = useRef(0);
  const load = useCallback(async (quiet = false) => {
    if (!path) return;
    const n = ++seq.current;
    if (!quiet) setState((s) => ({ ...s, loading: true, error: null }));
    try { const data = await get(path); if (n === seq.current) setState({ data, error: null, loading: false }); }
    catch (error) { if (n === seq.current) setState({ data: null, error, loading: false }); }
  }, [path]);
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load };
}

/** Upload one file to private storage. Returns { id, name, size, type }. */
export function uploadFile(file, purpose, assignmentId, name) {
  const fd = new FormData();
  fd.append('file', file, name || file.name || 'file');
  fd.append('purpose', purpose);
  if (assignmentId) fd.append('assignmentId', assignmentId);
  return api('POST', '/api/files', fd);
}
export const fileUrl = (id) => `/api/files/${encodeURIComponent(id)}`;
// Decoded locally: the page's security policy (connect-src 'self') blocks fetch() on data: URLs.
export async function dataUrlToBlob(dataUrl) {
  const [head, b64] = dataUrl.split(',');
  const type = (head.match(/^data:([^;]+)/) || [])[1] || 'application/octet-stream';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type });
}
