// Serves the web app (bundled into the Worker by scripts/embed-assets.mjs) with security headers.
import FILES from './static.generated.js';

const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(), geolocation=()',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
};
const decoded = {};
function bodyOf(path, f) {
  if (f.text != null) return f.text;
  if (!decoded[path]) { const bin = atob(f.b64); const u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i += 1) u8[i] = bin.charCodeAt(i); decoded[path] = u8; }
  return decoded[path];
}

export function serveStatic(request) {
  let path = new URL(request.url).pathname;
  if (path === '/') path = '/index.html';
  let f = FILES[path];
  if (!f) {
    // Missing files get a 404; any other address loads the app (it routes with #/...).
    if (path.startsWith('/assets/') || /\.[a-z0-9]{2,5}$/i.test(path)) return new Response('Not found', { status: 404, headers: { ...SECURITY, 'Content-Type': 'text/plain; charset=utf-8' } });
    path = '/index.html'; f = FILES[path];
  }
  // Built files have a content hash in their name, so browsers may keep them for a year.
  const cache = path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : path === '/index.html' ? 'no-cache' : 'public, max-age=86400';
  return new Response(request.method === 'HEAD' ? null : bodyOf(path, f), { headers: { ...SECURITY, 'Content-Type': f.type, 'Cache-Control': cache } });
}
