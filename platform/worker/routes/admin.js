// Admin API: people, classes, imports and the school-wide overview (all computed from real data).
import { Hono } from 'hono';
import { z } from 'zod';
import { requireRole } from '../guard.js';
import { now, uuid, bad, notFound, body, audit, hashTemporary, passwordOpts, tempPassword } from '../lib.js';
import { DAY, SUBJECT_CODES, parseClassCode } from '../../shared/domain.js';

const r = new Hono();
r.use('*', requireRole('admin'));

// The school day boundaries follow Saudi time (UTC+3, no daylight saving) unless configured.
const tzOffset = (env) => Number(env.SCHOOL_TZ_OFFSET_MIN ?? 180) * 60 * 1000;
const localDay = (t, off) => Math.floor((t + off) / DAY);
function weekStart(t, off, week) {
  const day = localDay(t, off); const weekday = (day + 4) % 7; // epoch day 0 was a Thursday; Sunday = 0
  return (day - weekday + week * 7) * DAY - off;
}

/* ---------- overview ---------- */
r.get('/overview', async (c) => {
  const env = c.env; const t = now(); const off = tzOffset(env);
  const week = Math.max(-4, Math.min(1, Number(c.req.query('week') || 0)));
  const ws = weekStart(t, off, week); const we = ws + 7 * DAY;
  const HANDED = "('submitted','returned','revision')";
  const [byGrade, load, toMark, followUp, classes] = await Promise.all([
    env.DB.prepare(`SELECT c.grade, COUNT(*) AS expected, SUM(CASE WHEN s.id IS NOT NULL THEN 1 ELSE 0 END) AS handed
      FROM assignments a JOIN assignment_classes ac ON ac.assignment_id = a.id JOIN classes c ON c.id = ac.class_id
      JOIN enrolments e ON e.class_id = c.id JOIN users st ON st.id = e.student_id AND st.active = 1
      LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = e.student_id AND s.status IN ${HANDED}
      WHERE a.archived = 0 AND a.due_at >= ? AND a.due_at < ? AND a.due_at <= ? GROUP BY c.grade ORDER BY c.grade`).bind(ws, we, t).all(),
    env.DB.prepare(`SELECT c.code, a.due_at FROM assignments a JOIN assignment_classes ac ON ac.assignment_id = a.id JOIN classes c ON c.id = ac.class_id
      WHERE a.archived = 0 AND a.due_at >= ? AND a.due_at < ?`).bind(ws, we).all(),
    env.DB.prepare(`SELECT COUNT(*) AS n FROM submissions s JOIN assignments a ON a.id = s.assignment_id WHERE a.archived = 0 AND s.status = 'submitted'`).first(),
    env.DB.prepare(`SELECT st.id, st.name_en, st.name_ar, c.code, COUNT(*) AS missing
      FROM assignments a JOIN assignment_classes ac ON ac.assignment_id = a.id JOIN classes c ON c.id = ac.class_id
      JOIN enrolments e ON e.class_id = c.id JOIN users st ON st.id = e.student_id AND st.active = 1
      LEFT JOIN submissions s ON s.assignment_id = a.id AND s.student_id = e.student_id AND s.status IN ${HANDED}
      WHERE a.archived = 0 AND a.due_at < ? AND a.due_at > ? AND s.id IS NULL
      GROUP BY st.id HAVING missing >= 3 ORDER BY missing DESC LIMIT 50`).bind(t, t - 42 * DAY).all(),
    env.DB.prepare('SELECT code, grade FROM classes ORDER BY grade, code').all(),
  ]);
  const notified = new Set((await env.DB.prepare("SELECT about_user_id FROM notices WHERE kind = 'followup' AND dismissed_at IS NULL").all()).results.map((x) => x.about_user_id));
  // Midday school time, so the labels show the right date whatever the viewer's time zone.
  const days = [0, 1, 2, 3, 4].map((i) => ws + i * DAY + DAY / 2);
  const grid = {};
  load.results.forEach((x) => {
    const i = localDay(x.due_at, off) - localDay(ws, off);
    if (i >= 0 && i < 5) { grid[x.code] = grid[x.code] || [0, 0, 0, 0, 0]; grid[x.code][i] += 1; }
  });
  const expected = byGrade.results.reduce((s, g) => s + g.expected, 0);
  const handed = byGrade.results.reduce((s, g) => s + g.handed, 0);
  const events = (await env.DB.prepare(`
      SELECT 'in' AS kind, s.submitted_at AS at, st.name_en, st.name_ar, a.title, a.subject FROM submissions s JOIN users st ON st.id = s.student_id JOIN assignments a ON a.id = s.assignment_id
        WHERE s.status != 'draft' AND s.submitted_at > ?
      UNION ALL SELECT 'back', s.returned_at, st.name_en, st.name_ar, a.title, a.subject FROM submissions s JOIN users st ON st.id = s.student_id JOIN assignments a ON a.id = s.assignment_id
        WHERE s.status IN ('returned','revision') AND s.returned_at > ?
      UNION ALL SELECT 'set', a.publish_at, t.name_en, t.name_ar, a.title, a.subject FROM assignments a JOIN users t ON t.id = a.teacher_id
        WHERE a.archived = 0 AND a.publish_at > ? AND a.publish_at <= ?
      ORDER BY at DESC LIMIT 8`).bind(t - 3 * DAY, t - 3 * DAY, t - 3 * DAY, t).all()).results;
  return c.json({
    week, weekStart: ws, days,
    handedInRate: expected ? handed / expected : null,
    toMark: toMark?.n || 0,
    byGrade: byGrade.results.map((g) => ({ grade: g.grade, rate: g.expected ? g.handed / g.expected : null })),
    load: classes.results.filter((x) => grid[x.code]).map((x) => ({ code: x.code, counts: grid[x.code] })),
    followUp: followUp.results.map((x) => ({ id: x.id, nameEn: x.name_en, nameAr: x.name_ar, classCode: x.code, missing: x.missing, notified: notified.has(x.id) })),
    activity: events.map((e) => ({ kind: e.kind, at: e.at, nameEn: e.name_en, nameAr: e.name_ar, title: e.title, subject: e.subject })),
  });
});

r.post('/followup', async (c) => {
  const { studentId } = await body(c, z.object({ studentId: z.string().uuid() }));
  const row = await c.env.DB.prepare(`SELECT c.code, c.homeroom_teacher_id FROM enrolments e JOIN classes c ON c.id = e.class_id WHERE e.student_id = ? LIMIT 1`).bind(studentId).first();
  if (!row) throw notFound();
  if (!row.homeroom_teacher_id) throw bad('no_homeroom', row.code);
  await c.env.DB.prepare("INSERT INTO notices (id, user_id, kind, from_user_id, about_user_id, created_at) VALUES (?, ?, 'followup', ?, ?, ?)")
    .bind(uuid(), row.homeroom_teacher_id, c.get('user').id, studentId, now()).run();
  await audit(c.env, c.get('user').id, 'followup.sent', studentId);
  return c.json({ ok: true, classCode: row.code });
});

/* ---------- people ---------- */
r.get('/users', async (c) => {
  const role = c.req.query('role'); const q = (c.req.query('q') || '').trim();
  const where = []; const args = [];
  if (['admin', 'teacher', 'student'].includes(role)) { where.push('u.role = ?'); args.push(role); }
  if (q) { where.push('(u.username LIKE ? OR u.name_en LIKE ? OR u.name_ar LIKE ?)'); args.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  const { results } = await c.env.DB.prepare(`SELECT u.id, u.role, u.username, u.name_en, u.name_ar, u.title_en, u.title_ar, u.active, u.must_change_password,
      (SELECT GROUP_CONCAT(c.code, ' ') FROM enrolments e JOIN classes c ON c.id = e.class_id WHERE e.student_id = u.id) AS student_classes,
      (SELECT GROUP_CONCAT(c.code || ':' || t.subject, ' ') FROM teaching t JOIN classes c ON c.id = t.class_id WHERE t.teacher_id = u.id) AS teaching
    FROM users u ${where.length ? `WHERE ${where.join(' AND ')}` : ''} ORDER BY u.role, u.name_en LIMIT 1000`).bind(...args).all();
  return c.json({ users: results.map((u) => ({ id: u.id, role: u.role, username: u.username, nameEn: u.name_en, nameAr: u.name_ar, titleEn: u.title_en, titleAr: u.title_ar, active: !!u.active, mustChangePassword: !!u.must_change_password, classes: u.student_classes ? u.student_classes.split(' ') : [], teaching: u.teaching ? u.teaching.split(' ') : [] })) });
});

r.post('/users/:id/reset-password', async (c) => {
  const u = await c.env.DB.prepare('SELECT id, username FROM users WHERE id = ?').bind(c.req.param('id')).first();
  if (!u) throw notFound();
  const pw = tempPassword();
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET password_hash = ?, must_change_password = 1, updated_at = ? WHERE id = ?').bind(await hashTemporary(pw, passwordOpts(c.env)), now(), u.id),
    c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(u.id),
  ]);
  await audit(c.env, c.get('user').id, 'user.password_reset', u.username);
  return c.json({ username: u.username, tempPassword: pw });
});

r.post('/users/:id/active', async (c) => {
  const { active } = await body(c, z.object({ active: z.boolean() }));
  const id = c.req.param('id');
  if (id === c.get('user').id && !active) throw bad('cannot_deactivate_self');
  await c.env.DB.batch([
    c.env.DB.prepare('UPDATE users SET active = ?, updated_at = ? WHERE id = ?').bind(active ? 1 : 0, now(), id),
    ...(active ? [] : [c.env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(id)]),
  ]);
  await audit(c.env, c.get('user').id, active ? 'user.activated' : 'user.deactivated', id);
  return c.json({ ok: true });
});

/* ---------- classes ---------- */
r.get('/classes', async (c) => {
  const { results } = await c.env.DB.prepare(`SELECT c.id, c.code, c.grade, h.name_en AS hr_en, h.name_ar AS hr_ar, h.username AS hr_username,
      (SELECT COUNT(*) FROM enrolments e JOIN users s ON s.id = e.student_id AND s.active = 1 WHERE e.class_id = c.id) AS students,
      (SELECT GROUP_CONCAT(u.name_en || ' (' || t.subject || ')', ', ') FROM teaching t JOIN users u ON u.id = t.teacher_id WHERE t.class_id = c.id) AS teachers
    FROM classes c LEFT JOIN users h ON h.id = c.homeroom_teacher_id ORDER BY c.grade, c.code`).all();
  return c.json({ classes: results.map((x) => ({ id: x.id, code: x.code, grade: x.grade, students: x.students, teachers: x.teachers || '', homeroom: x.hr_username ? { username: x.hr_username, nameEn: x.hr_en, nameAr: x.hr_ar } : null })) });
});

/* ---------- import people from a spreadsheet (CSV) ---------- */
// Columns: role, username, name_en, name_ar, class, subject, title_en, title_ar, homeroom
// Several classes or subjects can go in one cell, separated by spaces or semicolons.
function parseCSV(text) {
  const rows = []; let row = []; let cell = ''; let q = false;
  const s = text.replace(/^﻿/, '');
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (q) { if (ch === '"' && s[i + 1] === '"') { cell += '"'; i += 1; } else if (ch === '"') q = false; else cell += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && s[i + 1] === '\n') i += 1; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((rw) => rw.some((x) => x.trim()));
}
const splitList = (v) => String(v || '').split(/[\s;|]+/).map((x) => x.trim()).filter(Boolean);
const USERNAME = /^[A-Za-z0-9._-]{3,64}$/;

r.post('/import', async (c) => {
  const env = c.env; const t = now();
  const { csv } = await body(c, z.object({ csv: z.string().min(1).max(500000) }));
  const rows = parseCSV(csv);
  if (rows.length < 2) throw bad('empty_csv');
  const head = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const col = (rw, name) => { const i = head.indexOf(name); return i >= 0 ? String(rw[i] ?? '').trim() : ''; };
  if (!head.includes('role') || !head.includes('username') || !head.includes('name_en')) throw bad('missing_columns', 'role, username, name_en');
  const data = rows.slice(1);
  if (data.length > 300) throw bad('too_many_rows', 'Import at most 300 people at a time.');

  const errors = []; const parsed = [];
  data.forEach((rw, i) => {
    const line = i + 2;
    const role = col(rw, 'role').toLowerCase(); const username = col(rw, 'username');
    const classes = splitList(col(rw, 'class')).map(parseClassCode); const subjects = splitList(col(rw, 'subject')).map((x) => x.toLowerCase());
    const homeroom = col(rw, 'homeroom') ? parseClassCode(col(rw, 'homeroom')) : null;
    if (!['admin', 'teacher', 'student'].includes(role)) return errors.push({ line, message: 'role must be admin, teacher or student' });
    if (!USERNAME.test(username)) return errors.push({ line, message: 'username: 3–64 letters, numbers, dot, dash or underscore' });
    if (!col(rw, 'name_en')) return errors.push({ line, message: 'name_en is required' });
    const badClass = classes.find((x) => !x.valid) || (homeroom && !homeroom.valid ? homeroom : null);
    if (badClass) return errors.push({ line, message: `unknown class code "${badClass.code}" (use 8B1, 8G2, KG2-A…)` });
    const badSubject = subjects.find((x) => !SUBJECT_CODES.includes(x));
    if (badSubject) return errors.push({ line, message: `unknown subject "${badSubject}"` });
    if (role === 'student' && !classes.length) return errors.push({ line, message: 'students need a class' });
    if (role === 'teacher' && classes.length && !subjects.length) return errors.push({ line, message: 'teachers with classes need a subject' });
    parsed.push({ line, role, username, nameEn: col(rw, 'name_en').slice(0, 120), nameAr: col(rw, 'name_ar').slice(0, 120), titleEn: col(rw, 'title_en').slice(0, 20), titleAr: col(rw, 'title_ar').slice(0, 30), classes, subjects, homeroom });
  });
  const dupes = parsed.map((p) => p.username.toLowerCase()).filter((u, i, all) => all.indexOf(u) !== i);
  if (dupes.length) throw bad('duplicate_username', [...new Set(dupes)].join(', '));
  if (errors.length) return c.json({ created: [], updated: 0, errors }, 400);

  // classes: create any that are new
  const codes = [...new Set(parsed.flatMap((p) => [...p.classes, ...(p.homeroom ? [p.homeroom] : [])]).map((x) => x.code))];
  const classId = {};
  for (let i = 0; i < codes.length; i += 80) {
    const part = codes.slice(i, i + 80);
    (await env.DB.prepare(`SELECT id, code FROM classes WHERE code IN (${part.map(() => '?').join(',')})`).bind(...part).all()).results.forEach((x) => { classId[x.code.toUpperCase()] = x.id; });
  }
  const newClasses = codes.filter((code) => !classId[code]).map((code) => { const id = uuid(); classId[code] = id; return env.DB.prepare('INSERT INTO classes (id, code, grade, created_at) VALUES (?, ?, ?, ?)').bind(id, code, parseClassCode(code).grade, t); });

  // existing people (by username)
  const existing = {};
  const names = parsed.map((p) => p.username);
  for (let i = 0; i < names.length; i += 80) {
    const part = names.slice(i, i + 80);
    (await env.DB.prepare(`SELECT id, username, role FROM users WHERE username IN (${part.map(() => '?').join(',')})`).bind(...part).all()).results.forEach((x) => { existing[x.username.toLowerCase()] = x; });
  }
  const created = []; const stmts = [...newClasses]; let updated = 0;
  for (const p of parsed) {
    const ex = existing[p.username.toLowerCase()];
    let id;
    if (ex) {
      if (ex.role !== p.role) { errors.push({ line: p.line, message: `${p.username} already exists as ${ex.role}` }); continue; }
      id = ex.id; updated += 1;
      stmts.push(env.DB.prepare('UPDATE users SET name_en = ?, name_ar = ?, title_en = ?, title_ar = ?, updated_at = ? WHERE id = ?').bind(p.nameEn, p.nameAr, p.titleEn, p.titleAr, t, id));
    } else {
      id = uuid(); const pw = tempPassword();
      // Temporary passwords are long and random: a fast salted, peppered hash is safe; people must replace them at first sign-in.
      stmts.push(env.DB.prepare(`INSERT INTO users (id, role, username, password_hash, name_en, name_ar, title_en, title_ar, must_change_password, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`).bind(id, p.role, p.username, await hashTemporary(pw, passwordOpts(c.env)), p.nameEn, p.nameAr, p.titleEn, p.titleAr, t, t));
      created.push({ role: p.role, username: p.username, nameEn: p.nameEn, nameAr: p.nameAr, tempPassword: pw });
    }
    if (p.role === 'student') p.classes.forEach((cl) => stmts.push(env.DB.prepare('INSERT OR IGNORE INTO enrolments (class_id, student_id) VALUES (?, ?)').bind(classId[cl.code], id)));
    if (p.role === 'teacher') p.classes.forEach((cl) => p.subjects.forEach((sj) => stmts.push(env.DB.prepare('INSERT OR IGNORE INTO teaching (teacher_id, class_id, subject) VALUES (?, ?, ?)').bind(id, classId[cl.code], sj))));
    if (p.homeroom) stmts.push(env.DB.prepare('UPDATE classes SET homeroom_teacher_id = ? WHERE id = ?').bind(id, classId[p.homeroom.code]));
  }
  for (let i = 0; i < stmts.length; i += 90) await env.DB.batch(stmts.slice(i, i + 90));
  await audit(env, c.get('user').id, 'import', `${created.length} created, ${updated} updated`);
  return c.json({ created, updated, errors });
});

export default r;
