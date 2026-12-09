// AGS Homework Hub — Cloudflare Worker: API under /api/*, the React app is served from static assets.
import { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import { z } from 'zod';
import {
  now, uuid, SESSION_COOKIE, SESSION_TTL, sha256, newToken, hashPassword, verifyPassword, verifyAgainstDummy, needsRehash, passwordOpts, safeEqual,
  HttpError, bad, forbidden, notFound, body, audit, publicUser, loginAllowed, loginFailed, loginSucceeded,
} from './lib.js';
import { stageOfGrade } from '../shared/domain.js';
import { putFile, getFile, deleteFile, storageMode, D1_MAX_BYTES } from './storage.js';
import { serveStatic } from './static.js';
import student from './routes/student.js';
import teacher from './routes/teacher.js';
import admin from './routes/admin.js';

const MIN = 60 * 1000;
const app = new Hono();

/* ---------- every API request: security headers, CSRF guard, session ---------- */
app.use('/api/*', async (c, next) => {
  const method = c.req.method;
  if (method !== 'GET' && method !== 'HEAD') {
    // Writes must come from our own pages: a custom header (needs CORS, which we never grant) + same-origin Origin.
    if (c.req.header('X-AGS') !== '1') return c.json({ error: 'csrf' }, 403);
    const origin = c.req.header('Origin');
    if (origin && origin !== new URL(c.req.url).origin) return c.json({ error: 'csrf' }, 403);
  }
  const token = getCookie(c, SESSION_COOKIE);
  if (token) {
    const sid = await sha256(token);
    const row = await c.env.DB.prepare(
      'SELECT s.id AS sid, s.expires_at, s.last_seen_at, u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?',
    ).bind(sid).first();
    if (row && row.expires_at > now() && row.active) {
      c.set('user', row); c.set('sessionId', sid);
      if (now() - row.last_seen_at > 10 * MIN) {
        await c.env.DB.prepare('UPDATE sessions SET last_seen_at = ?, expires_at = ? WHERE id = ?').bind(now(), now() + SESSION_TTL, sid).run();
      }
    }
  }
  await next();
  c.header('Cache-Control', 'no-store');
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  c.header('X-Frame-Options', 'DENY');
});

app.onError((err, c) => {
  if (err instanceof HttpError) return c.json({ error: err.code, message: err.message }, err.status);
  console.error(err);
  return c.json({ error: 'server_error' }, 500);
});

async function startSession(c, user) {
  const token = newToken();
  const t = now();
  await c.env.DB.prepare('INSERT INTO sessions (id, user_id, created_at, expires_at, last_seen_at, user_agent) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(await sha256(token), user.id, t, t + SESSION_TTL, t, (c.req.header('User-Agent') || '').slice(0, 200)).run();
  setCookie(c, SESSION_COOKIE, token, { httpOnly: true, secure: true, sameSite: 'Lax', path: '/', maxAge: SESSION_TTL / 1000 });
}

async function userContext(env, u) {
  const out = { user: publicUser(u) };
  if (u.role === 'student') {
    const { results } = await env.DB.prepare('SELECT c.code, c.grade FROM enrolments e JOIN classes c ON c.id = e.class_id WHERE e.student_id = ? ORDER BY c.code').bind(u.id).all();
    out.classes = results.map((r) => r.code);
    out.stage = stageOfGrade(results.length ? Math.min(...results.map((r) => r.grade)) : 8);
  }
  if (u.role === 'teacher') {
    const { results } = await env.DB.prepare('SELECT c.id AS classId, c.code, t.subject FROM teaching t JOIN classes c ON c.id = t.class_id WHERE t.teacher_id = ? ORDER BY c.code, t.subject').bind(u.id).all();
    out.teaching = results;
  }
  return out;
}

/* ---------- first-run setup: creates the first admin, protected by the SETUP_TOKEN secret ---------- */
app.get('/api/setup', async (c) => {
  const admin1 = await c.env.DB.prepare("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1").first();
  return c.json({ needed: !admin1, configured: !!c.env.SETUP_TOKEN && (c.env.PASSWORD_PEPPER || '').length >= 16 });
});
app.post('/api/setup', async (c) => {
  const data = await body(c, z.object({
    token: z.string().min(1).max(200), username: z.string().trim().min(3).max(64).regex(/^[A-Za-z0-9._-]+$/),
    password: z.string().min(10).max(200), nameEn: z.string().trim().min(1).max(120), nameAr: z.string().trim().max(120).default(''),
  }));
  const ip = c.req.header('CF-Connecting-IP') || 'local';
  if (!(await loginAllowed(c.env, `setup|${ip}`))) throw new HttpError(429, 'too_many_attempts');
  if (await c.env.DB.prepare("SELECT 1 FROM users WHERE role = 'admin' LIMIT 1").first()) throw forbidden('already_set_up');
  if (!c.env.SETUP_TOKEN || !safeEqual(data.token, c.env.SETUP_TOKEN)) { await loginFailed(c.env, `setup|${ip}`); throw forbidden('bad_setup_token'); }
  const t = now(); const id = uuid();
  await c.env.DB.prepare(`INSERT INTO users (id, role, username, password_hash, name_en, name_ar, must_change_password, created_at, updated_at)
    VALUES (?, 'admin', ?, ?, ?, ?, 0, ?, ?)`).bind(id, data.username, await hashPassword(data.password, passwordOpts(c.env)), data.nameEn, data.nameAr, t, t).run();
  const u = await c.env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first();
  await startSession(c, u);
  await audit(c.env, id, 'setup.admin_created', data.username);
  return c.json(await userContext(c.env, u));
});

/* ---------- sign in / out ---------- */
app.post('/api/auth/login', async (c) => {
  const { username, password } = await body(c, z.object({ username: z.string().trim().min(1).max(64), password: z.string().min(1).max(200) }));
  const ip = c.req.header('CF-Connecting-IP') || 'local';
  const key = `${username.toLowerCase()}|${ip}`;
  if (!(await loginAllowed(c.env, key))) throw new HttpError(429, 'too_many_attempts');
  const u = await c.env.DB.prepare('SELECT * FROM users WHERE username = ?').bind(username).first();
  const opts = passwordOpts(c.env);
  let ok = false;
  if (u) ok = await verifyPassword(password, u.password_hash, opts); else await verifyAgainstDummy(password, opts);
  if (!u || !ok || !u.active) { await loginFailed(c.env, key); throw new HttpError(401, 'invalid_login'); }
  await loginSucceeded(c.env, key);
  if (needsRehash(u.password_hash, opts)) {
    await c.env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?').bind(await hashPassword(password, opts), now(), u.id).run();
  }
  await startSession(c, u);
  await audit(c.env, u.id, 'login');
  return c.json(await userContext(c.env, u));
});

app.post('/api/auth/logout', async (c) => {
  const sid = c.get('sessionId');
  if (sid) await c.env.DB.prepare('DELETE FROM sessions WHERE id = ?').bind(sid).run();
  deleteCookie(c, SESSION_COOKIE, { path: '/', secure: true });
  return c.json({ ok: true });
});

/* ---------- the signed-in user ---------- */
app.get('/api/me', async (c) => {
  const u = c.get('user');
  return c.json(u ? await userContext(c.env, u) : { user: null });
});
app.post('/api/me/password', async (c) => {
  const u = c.get('user'); if (!u) throw new HttpError(401, 'unauthorized');
  const { current, next } = await body(c, z.object({ current: z.string().min(1).max(200), next: z.string().min(8).max(200) }));
  const opts = passwordOpts(c.env);
  if (!(await verifyPassword(current, u.password_hash, opts))) throw bad('wrong_password');
  if (next.toLowerCase() === u.username.toLowerCase() || next === current) throw bad('weak_password');
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ? WHERE id = ?').bind(await hashPassword(next, opts), now(), u.id),
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ? AND id != ?').bind(u.id, c.get('sessionId')),
  ]);
  await audit(c.env, u.id, 'password.changed');
  return c.json(await userContext(c.env, { ...u, must_change_password: 0 }));
});
app.post('/api/me/lang', async (c) => {
  const u = c.get('user'); if (!u) throw new HttpError(401, 'unauthorized');
  const { lang } = await body(c, z.object({ lang: z.enum(['en', 'ar']) }));
  await c.env.DB.prepare('UPDATE users SET lang = ?, updated_at = ? WHERE id = ?').bind(lang, now(), u.id).run();
  return c.json({ ok: true });
});

/* ---------- files (homework photos, uploads, worksheets) in private R2 storage ---------- */
const PAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const FILE_TYPES = [...PAGE_TYPES, 'application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'text/plain'];
const MAX_BYTES = { page: 10 * 1024 * 1024, file: 20 * 1024 * 1024, attachment: 20 * 1024 * 1024 };

async function studentCanSee(env, studentId, assignmentId) {
  return !!(await env.DB.prepare(`SELECT 1 FROM assignments a JOIN assignment_classes ac ON ac.assignment_id = a.id
    JOIN enrolments e ON e.class_id = ac.class_id WHERE a.id = ? AND e.student_id = ? AND a.archived = 0 AND a.publish_at <= ? LIMIT 1`)
    .bind(assignmentId, studentId, now()).first());
}

app.post('/api/files', async (c) => {
  const u = c.get('user'); if (!u) throw new HttpError(401, 'unauthorized');
  if (u.must_change_password) throw forbidden('password_change_required');
  let form;
  try { form = await c.req.raw.formData(); } catch { throw bad('invalid_upload'); }
  const file = form.get('file'); const purpose = String(form.get('purpose') || ''); const assignmentId = form.get('assignmentId') ? String(form.get('assignmentId')) : null;
  if (!file || typeof file === 'string') throw bad('no_file');
  if (!['page', 'file', 'attachment'].includes(purpose)) throw bad('bad_purpose');
  const type = (file.type || '').toLowerCase();
  if (!(purpose === 'page' ? PAGE_TYPES : FILE_TYPES).includes(type)) throw bad('file_type_not_allowed');
  const limit = storageMode(c.env) === 'd1' ? Math.min(MAX_BYTES[purpose], D1_MAX_BYTES) : MAX_BYTES[purpose];
  if (file.size > limit) throw bad('file_too_large', String(Math.round(limit / 1024 / 1024)));
  if (purpose === 'attachment') {
    if (u.role !== 'teacher') throw forbidden();
  } else {
    if (u.role !== 'student' || !assignmentId || !(await studentCanSee(c.env, u.id, assignmentId))) throw forbidden();
    const sub = await c.env.DB.prepare('SELECT status FROM submissions WHERE assignment_id = ? AND student_id = ?').bind(assignmentId, u.id).first();
    if (sub && sub.status !== 'draft') throw forbidden('already_handed_in');
  }
  const id = uuid();
  const key = purpose === 'attachment' ? `attachments/${u.id}/${id}` : `work/${assignmentId}/${u.id}/${id}`;
  const name = String(file.name || 'file').replace(/[\r\n"\\/]/g, '_').slice(0, 120);
  await putFile(c.env, key, file, type);
  await c.env.DB.prepare('INSERT INTO files (id, owner_id, assignment_id, purpose, r2_key, name, content_type, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, u.id, purpose === 'attachment' ? null : assignmentId, purpose, key, name, type, file.size, now()).run();
  return c.json({ id, name, size: file.size, type });
});

async function canReadFile(env, u, f) {
  if (u.role === 'admin' || f.owner_id === u.id) return true;
  if (!f.assignment_id) return false;
  if (u.role === 'teacher') return !!(await env.DB.prepare('SELECT 1 FROM assignments WHERE id = ? AND teacher_id = ?').bind(f.assignment_id, u.id).first());
  if (u.role === 'student') return f.purpose === 'attachment' && studentCanSee(env, u.id, f.assignment_id);
  return false;
}

app.get('/api/files/:id', async (c) => {
  const u = c.get('user'); if (!u) throw new HttpError(401, 'unauthorized');
  const f = await c.env.DB.prepare('SELECT * FROM files WHERE id = ?').bind(c.req.param('id')).first();
  if (!f || !(await canReadFile(c.env, u, f))) throw notFound();
  const fileBody = await getFile(c.env, f.r2_key);
  if (!fileBody) throw notFound();
  const inline = f.content_type.startsWith('image/') || f.content_type === 'application/pdf';
  return new Response(fileBody, {
    headers: {
      'Content-Type': f.content_type, 'Cache-Control': 'private, max-age=3600', 'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${f.name}"`, 'Content-Security-Policy': "default-src 'none'; sandbox",
    },
  });
});

app.delete('/api/files/:id', async (c) => {
  const u = c.get('user'); if (!u) throw new HttpError(401, 'unauthorized');
  const f = await c.env.DB.prepare('SELECT * FROM files WHERE id = ?').bind(c.req.param('id')).first();
  if (!f || f.owner_id !== u.id) throw notFound();
  if (f.purpose !== 'attachment') {
    const sub = await c.env.DB.prepare('SELECT status FROM submissions WHERE assignment_id = ? AND student_id = ?').bind(f.assignment_id, u.id).first();
    if (sub && sub.status !== 'draft') throw forbidden('already_handed_in');
  } else if (f.assignment_id) throw forbidden('in_use');
  await deleteFile(c.env, f.r2_key);
  await c.env.DB.prepare('DELETE FROM files WHERE id = ?').bind(f.id).run();
  return c.json({ ok: true });
});

app.route('/api/student', student);
app.route('/api/teacher', teacher);
app.route('/api/admin', admin);
app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));
app.get('*', (c) => serveStatic(c.req.raw));

export default { fetch: app.fetch };
