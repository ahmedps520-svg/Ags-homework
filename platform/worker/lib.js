// Security primitives and small helpers for the Worker.

export const now = () => Date.now();
export const uuid = () => crypto.randomUUID();
export const SESSION_COOKIE = '__Host-ags_session';
export const SESSION_TTL = 14 * 24 * 60 * 60 * 1000; // 14 days, sliding

const enc = new TextEncoder();
const toB64 = (bytes) => btoa(String.fromCharCode(...bytes));
const fromB64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const toB64Url = (bytes) => toB64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Constant-time comparison of two byte arrays or strings. */
export function safeEqual(a, b) {
  const x = typeof a === 'string' ? enc.encode(a) : a;
  const y = typeof b === 'string' ? enc.encode(b) : b;
  if (x.length !== y.length) return false; // lengths here are fixed (hashes, tokens), so this leaks nothing useful
  let diff = 0;
  for (let i = 0; i < x.length; i += 1) diff |= x[i] ^ y[i];
  return diff === 0;
}

/*
 * Passwords. Sized for the Workers free plan (10 ms CPU per request):
 * - people's own passwords: PBKDF2-SHA256 (20,000 rounds by default, PBKDF2_ITERATIONS) over an HMAC with a secret
 *   "pepper" (PASSWORD_PEPPER) kept in Cloudflare's secret store, not in the database, so a leaked database copy alone
 *   cannot be cracked. Never change the pepper once people have passwords.
 * - temporary passwords issued by the school are long and random, so one salted, peppered HMAC is enough;
 *   people must replace them at first sign-in.
 * Hashes record their own settings, so raising PBKDF2_ITERATIONS later upgrades each password at its next sign-in.
 */
// Every password hash mixes in the PASSWORD_PEPPER secret; refuse to work without it.
export const passwordOpts = (env) => {
  if (!env.PASSWORD_PEPPER || env.PASSWORD_PEPPER.length < 16) throw new HttpError(503, 'not_configured');
  return { pepper: env.PASSWORD_PEPPER, iterations: Number(env.PBKDF2_ITERATIONS || 20000) };
};

const hmacKeys = new Map();
async function hmac(secret, text) {
  if (!hmacKeys.has(secret)) {
    hmacKeys.set(secret, await crypto.subtle.importKey('raw', enc.encode(secret || 'no-pepper'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']));
  }
  return new Uint8Array(await crypto.subtle.sign('HMAC', hmacKeys.get(secret), enc.encode(text)));
}
async function pbkdf2(input, salt, iterations) {
  const key = await crypto.subtle.importKey('raw', input, 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, key, 256));
}
export async function hashPassword(password, { pepper, iterations }) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await pbkdf2(await hmac(pepper, password), salt, iterations);
  return `pbkdf2$${iterations}$${toB64(salt)}$${toB64(hash)}`;
}
export async function hashTemporary(password, { pepper }) {
  const salt = toB64(crypto.getRandomValues(new Uint8Array(16)));
  return `hmac$${salt}$${toB64(await hmac(pepper, `${salt}:${password}`))}`;
}
export async function verifyPassword(password, stored, { pepper }) {
  const parts = String(stored || '').split('$');
  if (parts[0] === 'hmac' && parts.length === 3) return safeEqual(await hmac(pepper, `${parts[1]}:${password}`), fromB64(parts[2]));
  if (parts[0] === 'pbkdf2' && parts.length === 4) {
    return safeEqual(await pbkdf2(await hmac(pepper, password), fromB64(parts[2]), Number(parts[1])), fromB64(parts[3]));
  }
  return false;
}
/** True when a stored hash uses fewer rounds than configured (re-hash it after a successful sign-in). */
export const needsRehash = (stored, { iterations }) => { const p = String(stored).split('$'); return p[0] === 'pbkdf2' && Number(p[1]) < iterations; };
/** Used when a username does not exist, so a failed sign-in takes the same time either way. */
export async function verifyAgainstDummy(password, opts) {
  await pbkdf2(await hmac(opts.pepper, password), new Uint8Array(16), opts.iterations);
  return false;
}

export async function sha256(text) {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return toB64Url(new Uint8Array(d));
}
export const newToken = () => toB64Url(crypto.getRandomValues(new Uint8Array(32)));

/** Readable temporary passwords (no 0/O/1/l/I). */
export function tempPassword(len = 10) {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

export const parseJSON = (s, fallback) => { try { return s ? JSON.parse(s) : fallback; } catch { return fallback; } };

export class HttpError extends Error {
  constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
}
export const bad = (code, message) => new HttpError(400, code, message);
export const forbidden = (code = 'forbidden') => new HttpError(403, code);
export const notFound = (code = 'not_found') => new HttpError(404, code);

/** Parse a request body with a zod schema; throws a 400 with the first problem. */
export async function body(c, schema) {
  let raw;
  try { raw = await c.req.json(); } catch { throw bad('invalid_json'); }
  const r = schema.safeParse(raw);
  if (!r.success) { const i = r.error.issues[0]; throw bad('invalid_input', `${i.path.join('.') || 'body'}: ${i.message}`); }
  return r.data;
}

export async function audit(env, userId, action, target = null) {
  await env.DB.prepare('INSERT INTO audit_log (id, user_id, action, target, at) VALUES (?, ?, ?, ?, ?)').bind(uuid(), userId, action, target, now()).run();
}

/* ---------- row mappers (DB → API shapes the web app uses) ---------- */

export function publicUser(u) {
  if (!u) return null;
  return { id: u.id, role: u.role, username: u.username, nameEn: u.name_en, nameAr: u.name_ar, titleEn: u.title_en, titleAr: u.title_ar, lang: u.lang, mustChangePassword: !!u.must_change_password, active: !!u.active };
}

export function mapAssignment(row, classCodes = [], teacher = null) {
  return {
    id: row.id, teacherId: row.teacher_id, subject: row.subject, kind: row.kind, title: row.title, instructions: row.instructions, lang: row.lang,
    blocks: parseJSON(row.blocks, []), attachments: parseJSON(row.attachments, []), points: row.points,
    publishAt: row.publish_at, dueAt: row.due_at, latePolicy: { mode: row.late_mode }, allowResubmit: !!row.allow_redo,
    classes: classCodes, teacher: teacher ? { nameEn: teacher.name_en, nameAr: teacher.name_ar, titleEn: teacher.title_en, titleAr: teacher.title_ar } : undefined,
    createdAt: row.created_at,
  };
}

export function mapSubmission(row) {
  if (!row) return null;
  return {
    id: row.id, assignmentId: row.assignment_id, studentId: row.student_id, status: row.status, answers: parseJSON(row.answers, {}),
    resubmitting: !!row.resubmitting, draftSavedAt: row.draft_saved_at, submittedAt: row.submitted_at, late: !!row.late,
    autoScore: row.auto_score, mark: row.mark, comment: row.comment, annotations: parseJSON(row.annotations, {}),
    returnedAt: row.returned_at, history: parseJSON(row.history, []),
  };
}

/** What a student may see of a submission (marks and comments only once returned). */
export function studentView(sub) {
  if (!sub) return null;
  if (sub.status === 'returned' || sub.status === 'revision') return sub;
  return { ...sub, mark: null, comment: '', annotations: {}, autoScore: null };
}

/** Quiz answers are hidden from students until their work is returned. */
export function hideAnswers(a) {
  return { ...a, blocks: a.blocks.map((b) => { const { correct, ...rest } = b; return rest; }) };
}

/* ---------- login rate limiting (per username + IP) ---------- */

const WINDOW = 15 * 60 * 1000;
const MAX_FAILS = 8;
export async function loginAllowed(env, key) {
  const row = await env.DB.prepare('SELECT count, window_start FROM login_attempts WHERE key = ?').bind(key).first();
  if (!row) return true;
  if (now() - row.window_start > WINDOW) { await env.DB.prepare('DELETE FROM login_attempts WHERE key = ?').bind(key).run(); return true; }
  return row.count < MAX_FAILS;
}
export async function loginFailed(env, key) {
  await env.DB.prepare(`INSERT INTO login_attempts (key, count, window_start) VALUES (?, 1, ?)
    ON CONFLICT(key) DO UPDATE SET count = count + 1`).bind(key, now()).run();
}
export const loginSucceeded = (env, key) => env.DB.prepare('DELETE FROM login_attempts WHERE key = ?').bind(key).run();
