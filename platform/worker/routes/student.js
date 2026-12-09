// Student API: only homework set for the student's own classes, and only their own work.
import { Hono } from 'hono';
import { z } from 'zod';
import { requireRole } from '../guard.js';
import { now, uuid, bad, forbidden, notFound, body, mapAssignment, mapSubmission, studentView, hideAnswers } from '../lib.js';
import { autoScore, isAnswered, canSubmit, lateDays } from '../../shared/domain.js';

const r = new Hono();
r.use('*', requireRole('student'));

const teacherOf = (row) => ({ name_en: row.t_name_en, name_ar: row.t_name_ar, title_en: row.t_title_en, title_ar: row.t_title_ar });

/** Homework visible to this student: published, not archived, set for one of their classes. */
async function visible(env, studentId, onlyId = null) {
  const sql = `SELECT a.*, u.name_en AS t_name_en, u.name_ar AS t_name_ar, u.title_en AS t_title_en, u.title_ar AS t_title_ar,
      GROUP_CONCAT(DISTINCT c.code) AS codes
    FROM assignments a
    JOIN assignment_classes ac ON ac.assignment_id = a.id
    JOIN enrolments e ON e.class_id = ac.class_id AND e.student_id = ?
    JOIN classes c ON c.id = ac.class_id
    JOIN users u ON u.id = a.teacher_id
    WHERE a.archived = 0 AND a.publish_at <= ? ${onlyId ? 'AND a.id = ?' : ''}
    GROUP BY a.id ORDER BY a.due_at`;
  const stmt = env.DB.prepare(sql);
  const { results } = await (onlyId ? stmt.bind(studentId, now(), onlyId) : stmt.bind(studentId, now())).all();
  return results.map((row) => mapAssignment(row, (row.codes || '').split(',').filter(Boolean), teacherOf(row)));
}
const getSub = (env, aid, sid) => env.DB.prepare('SELECT * FROM submissions WHERE assignment_id = ? AND student_id = ?').bind(aid, sid).first();
const shown = (a, sub) => (sub && (sub.status === 'returned' || sub.status === 'revision') ? a : hideAnswers(a));

/** Keep only answers to real questions, in the right shape; photos/files must be the student's own uploads for this homework. */
async function cleanAnswers(env, a, studentId, answers) {
  if (JSON.stringify(answers || {}).length > 200000) throw bad('answers_too_large');
  const out = {}; const fileIds = [];
  for (const b of a.blocks) {
    const v = (answers || {})[b.id];
    if (v == null) continue;
    if (b.type === 'paper' || b.type === 'file') {
      if (!Array.isArray(v)) continue;
      out[b.id] = v.slice(0, 20).map((x) => ({ id: String(x?.id || ''), name: String(x?.name || '').slice(0, 120) }));
      out[b.id].forEach((x) => fileIds.push(x.id));
    } else if (b.type === 'short' || b.type === 'long') out[b.id] = String(v).slice(0, 20000);
    else if (b.type === 'mcq') { if (Number.isInteger(v)) out[b.id] = v; }
    else if (b.type === 'tf') { if (typeof v === 'boolean') out[b.id] = v; }
    else if (b.type === 'checkbox') { if (Array.isArray(v)) out[b.id] = v.filter(Number.isInteger).slice(0, 10); }
    else if (b.type === 'match') { if (v && typeof v === 'object') out[b.id] = Object.fromEntries(Object.entries(v).filter(([, j]) => Number.isInteger(j)).slice(0, 20)); }
  }
  if (fileIds.length) {
    const unique = [...new Set(fileIds)];
    const { results } = await env.DB.prepare(`SELECT id FROM files WHERE id IN (${unique.map(() => '?').join(',')})
      AND owner_id = ? AND assignment_id = ? AND purpose IN ('page', 'file')`).bind(...unique, studentId, a.id).all();
    if (results.length !== unique.length) throw bad('unknown_file');
  }
  return out;
}

r.get('/home', async (c) => {
  const u = c.get('user');
  const list = await visible(c.env, u.id);
  const { results } = await c.env.DB.prepare('SELECT * FROM submissions WHERE student_id = ?').bind(u.id).all();
  const byA = Object.fromEntries(results.map((s) => [s.assignment_id, mapSubmission(s)]));
  const items = list.map((a) => ({ assignment: shown(a, byA[a.id]), submission: studentView(byA[a.id] || null) }));
  const { results: notices } = await c.env.DB.prepare(`SELECT n.id, n.assignment_id, n.created_at, a.title, u.name_en, u.name_ar, u.title_en, u.title_ar
    FROM notices n JOIN assignments a ON a.id = n.assignment_id LEFT JOIN users u ON u.id = n.from_user_id
    WHERE n.user_id = ? AND n.kind = 'reminder' AND n.dismissed_at IS NULL ORDER BY n.created_at DESC LIMIT 10`).bind(u.id).all();
  return c.json({
    items,
    notices: notices.map((n) => ({ id: n.id, assignmentId: n.assignment_id, title: n.title, at: n.created_at, from: { nameEn: n.name_en, nameAr: n.name_ar, titleEn: n.title_en, titleAr: n.title_ar } })),
  });
});

r.get('/assignments/:id', async (c) => {
  const u = c.get('user');
  const a = (await visible(c.env, u.id, c.req.param('id')))[0];
  if (!a) throw notFound();
  const sub = mapSubmission(await getSub(c.env, a.id, u.id));
  return c.json({ assignment: shown(a, sub), submission: studentView(sub) });
});

const AnswersBody = z.object({ answers: z.record(z.any()).default({}) });

r.put('/assignments/:id/draft', async (c) => {
  const u = c.get('user');
  const { answers } = await body(c, AnswersBody);
  const a = (await visible(c.env, u.id, c.req.param('id')))[0];
  if (!a) throw notFound();
  const row = await getSub(c.env, a.id, u.id); const sub = mapSubmission(row);
  if (sub && sub.status !== 'draft') throw forbidden('already_handed_in');
  if (!canSubmit(a, now(), sub)) throw forbidden('closed');
  const clean = JSON.stringify(await cleanAnswers(c.env, a, u.id, answers));
  const t = now();
  if (row) await c.env.DB.prepare('UPDATE submissions SET answers = ?, draft_saved_at = ?, updated_at = ? WHERE id = ?').bind(clean, t, t, row.id).run();
  else await c.env.DB.prepare(`INSERT INTO submissions (id, assignment_id, student_id, status, answers, draft_saved_at, created_at, updated_at)
    VALUES (?, ?, ?, 'draft', ?, ?, ?, ?)`).bind(uuid(), a.id, u.id, clean, t, t, t).run();
  return c.json({ savedAt: t });
});

r.post('/assignments/:id/submit', async (c) => {
  const u = c.get('user');
  const { answers } = await body(c, AnswersBody);
  const a = (await visible(c.env, u.id, c.req.param('id')))[0];
  if (!a) throw notFound();
  const row = await getSub(c.env, a.id, u.id); const sub = mapSubmission(row);
  if (sub && sub.status !== 'draft') throw forbidden('already_handed_in');
  const t = now();
  if (!canSubmit(a, t, sub)) throw forbidden('closed');
  const clean = await cleanAnswers(c.env, a, u.id, answers);
  const missing = a.blocks.filter((b) => b.required && !isAnswered(b, clean[b.id]));
  if (missing.length) throw bad('missing_answers', missing.map((b) => b.id).join(','));
  const late = !(sub && sub.resubmitting) && t > a.dueAt;
  const score = autoScore(a, clean).score;
  if (row) {
    await c.env.DB.prepare(`UPDATE submissions SET status = 'submitted', answers = ?, submitted_at = ?, late = ?, auto_score = ?, resubmitting = 0, draft_saved_at = ?, updated_at = ? WHERE id = ?`)
      .bind(JSON.stringify(clean), t, late ? 1 : 0, score, t, t, row.id).run();
  } else {
    await c.env.DB.prepare(`INSERT INTO submissions (id, assignment_id, student_id, status, answers, submitted_at, late, auto_score, draft_saved_at, created_at, updated_at)
      VALUES (?, ?, ?, 'submitted', ?, ?, ?, ?, ?, ?, ?)`).bind(uuid(), a.id, u.id, JSON.stringify(clean), t, late ? 1 : 0, score, t, t, t).run();
  }
  await c.env.DB.prepare("UPDATE notices SET dismissed_at = ? WHERE user_id = ? AND assignment_id = ? AND kind = 'reminder' AND dismissed_at IS NULL").bind(t, u.id, a.id).run();
  return c.json({ late, daysLate: late ? lateDays(a.dueAt, t) : 0, at: t, submission: studentView(mapSubmission(await getSub(c.env, a.id, u.id))) });
});

r.post('/assignments/:id/redo', async (c) => {
  const u = c.get('user');
  const a = (await visible(c.env, u.id, c.req.param('id')))[0];
  if (!a) throw notFound();
  const row = await getSub(c.env, a.id, u.id);
  if (!row || row.status !== 'revision') throw forbidden('no_redo_requested');
  const s = mapSubmission(row);
  const history = [...s.history, { mark: s.mark, comment: s.comment, annotations: s.annotations, returnedAt: s.returnedAt }].slice(-5);
  await c.env.DB.prepare(`UPDATE submissions SET status = 'draft', resubmitting = 1, history = ?, mark = NULL, comment = '', annotations = '{}', returned_at = NULL, updated_at = ? WHERE id = ?`)
    .bind(JSON.stringify(history), now(), row.id).run();
  return c.json({ submission: studentView(mapSubmission(await getSub(c.env, a.id, u.id))) });
});

r.post('/notices/:id/dismiss', async (c) => {
  await c.env.DB.prepare('UPDATE notices SET dismissed_at = ? WHERE id = ? AND user_id = ?').bind(now(), c.req.param('id'), c.get('user').id).run();
  return c.json({ ok: true });
});

export default r;
