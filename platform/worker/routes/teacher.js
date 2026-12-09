// Teacher API: a teacher only sees and changes homework they set, for classes they teach.
import { Hono } from 'hono';
import { z } from 'zod';
import { requireRole } from '../guard.js';
import { now, uuid, bad, forbidden, notFound, body, mapAssignment, mapSubmission, parseJSON } from '../lib.js';
import { SUBJECT_CODES, DAY, classStats, teacherStatus, HANDED_IN } from '../../shared/domain.js';

const r = new Hono();
r.use('*', requireRole('teacher'));

const teachingOf = async (env, tid) => (await env.DB.prepare(
  'SELECT c.id AS classId, c.code, t.subject FROM teaching t JOIN classes c ON c.id = t.class_id WHERE t.teacher_id = ? ORDER BY c.code, t.subject',
).bind(tid).all()).results;

/** The teacher's homework (recent and upcoming), each with its class ids and codes. */
async function myAssignments(env, tid, { onlyId = null, since = null } = {}) {
  const sql = `SELECT a.*, GROUP_CONCAT(c.id) AS class_ids, GROUP_CONCAT(c.code) AS codes
    FROM assignments a JOIN assignment_classes ac ON ac.assignment_id = a.id JOIN classes c ON c.id = ac.class_id
    WHERE a.teacher_id = ? AND a.archived = 0 ${onlyId ? 'AND a.id = ?' : ''} ${since ? 'AND a.due_at > ?' : ''}
    GROUP BY a.id ORDER BY a.due_at`;
  const args = [tid]; if (onlyId) args.push(onlyId); if (since) args.push(since);
  const { results } = await env.DB.prepare(sql).bind(...args).all();
  return results.map((row) => {
    const a = mapAssignment(row, (row.codes || '').split(','));
    a.classIds = (row.class_ids || '').split(',');
    return a;
  });
}
async function oneAssignment(env, tid, aid) {
  const a = (await myAssignments(env, tid, { onlyId: aid }))[0];
  if (!a) throw notFound();
  return a;
}

/** Active students per class, alphabetical. */
async function rosters(env, tid) {
  const { results } = await env.DB.prepare(`SELECT e.class_id, u.id, u.name_en, u.name_ar FROM enrolments e JOIN users u ON u.id = e.student_id
    WHERE u.active = 1 AND (e.class_id IN (SELECT class_id FROM teaching WHERE teacher_id = ?)
      OR e.class_id IN (SELECT ac.class_id FROM assignment_classes ac JOIN assignments a ON a.id = ac.assignment_id WHERE a.teacher_id = ?))
    ORDER BY u.name_en`).bind(tid, tid).all();
  const out = {};
  results.forEach((s) => { (out[s.class_id] = out[s.class_id] || []).push({ id: s.id, nameEn: s.name_en, nameAr: s.name_ar }); });
  return out;
}
/** Submissions for the teacher's homework, keyed by assignment then student. */
async function submissions(env, tid, since) {
  const { results } = await env.DB.prepare(`SELECT s.* FROM submissions s JOIN assignments a ON a.id = s.assignment_id
    WHERE a.teacher_id = ? AND a.archived = 0 AND a.due_at > ? AND s.status != 'draft'`).bind(tid, since).all();
  const out = {};
  results.forEach((s) => { (out[s.assignment_id] = out[s.assignment_id] || {})[s.student_id] = mapSubmission(s); });
  return out;
}

function supportList(list, roster, subs, t) {
  return roster.map((stu) => {
    let miss = 0; const marks = [];
    list.forEach((a) => {
      const sub = subs[a.id]?.[stu.id]; const st = teacherStatus(a, sub, t);
      if (st === 'missing') miss += 1;
      if (sub && typeof sub.mark === 'number' && (st === 'returned' || st === 'revision') && a.points) marks.push(sub.mark / a.points);
    });
    const avg = marks.length ? marks.reduce((x, y) => x + y, 0) / marks.length : null;
    return { student: stu, missing: miss, avg, flag: miss >= 3 || (avg != null && avg < 0.5) };
  }).filter((x) => x.flag);
}

r.get('/home', async (c) => {
  const u = c.get('user'); const t = now(); const since = t - 60 * DAY;
  const [list, ros, subs, teaching] = await Promise.all([myAssignments(c.env, u.id, { since }), rosters(c.env, u.id), submissions(c.env, u.id, since), teachingOf(c.env, u.id)]);
  const rows = [];
  list.filter((a) => a.publishAt <= t).forEach((a) => a.classIds.forEach((cid, i) => {
    const roster = ros[cid] || [];
    rows.push({ assignment: { id: a.id, title: a.title, subject: a.subject, dueAt: a.dueAt, points: a.points }, classCode: a.classes[i], stats: classStats(a, roster.map((s) => s.id), subs[a.id] || {}, t) });
  }));
  const recent = list.filter((a) => a.dueAt > t - 42 * DAY && a.publishAt <= t);
  let help = 0;
  [...new Set(teaching.map((x) => x.classId))].forEach((cid) => {
    const inClass = recent.filter((a) => a.classIds.includes(cid));
    help += supportList(inClass, ros[cid] || [], subs, t).length;
  });
  const { results: notices } = await c.env.DB.prepare(`SELECT n.id, n.created_at, s.id AS sid, s.name_en, s.name_ar,
      (SELECT GROUP_CONCAT(c.code) FROM enrolments e JOIN classes c ON c.id = e.class_id WHERE e.student_id = s.id) AS codes
    FROM notices n JOIN users s ON s.id = n.about_user_id WHERE n.user_id = ? AND n.kind = 'followup' AND n.dismissed_at IS NULL ORDER BY n.created_at DESC LIMIT 20`).bind(u.id).all();
  return c.json({
    teaching,
    toMark: rows.filter((x) => x.stats.toGrade > 0).sort((x, y) => y.stats.toGrade - x.stats.toGrade),
    recent: rows.filter((x) => x.assignment.dueAt > t - 10 * DAY).sort((x, y) => ((x.assignment.dueAt > t) === (y.assignment.dueAt > t) ? x.assignment.dueAt - y.assignment.dueAt : x.assignment.dueAt > t ? -1 : 1)),
    scheduled: list.filter((a) => a.publishAt > t).map((a) => ({ id: a.id, title: a.title, classes: a.classes, publishAt: a.publishAt, dueAt: a.dueAt })),
    help,
    notices: notices.map((n) => ({ id: n.id, at: n.created_at, student: { id: n.sid, nameEn: n.name_en, nameAr: n.name_ar }, classes: (n.codes || '').split(',').filter(Boolean) })),
  });
});

r.get('/classes', async (c) => c.json({ teaching: await teachingOf(c.env, c.get('user').id) }));

/* ---------- set homework ---------- */
const Draft = z.object({
  kind: z.enum(['photo', 'quiz', 'written']),
  subject: z.enum(SUBJECT_CODES),
  title: z.string().trim().min(1).max(160),
  instructions: z.string().max(4000).default(''),
  classCodes: z.array(z.string().max(12)).min(1).max(20),
  questions: z.array(z.object({
    type: z.enum(['mcq', 'tf']), prompt: z.string().trim().min(1).max(500),
    options: z.array(z.string().max(200)).max(6).default([]), correct: z.union([z.number().int().min(0).max(5), z.boolean()]),
  })).max(50).default([]),
  writtenPrompt: z.string().max(1000).default(''),
  photoPrompt: z.string().max(300).default(''),
  outOf: z.number().int().min(1).max(100).default(10),
  dueAt: z.number().int(),
  publishAt: z.number().int().nullable().default(null),
  acceptLate: z.boolean().default(true),
  allowRedo: z.boolean().default(true),
  attachmentIds: z.array(z.string().uuid()).max(10).default([]),
});

r.post('/assignments', async (c) => {
  const u = c.get('user'); const d = await body(c, Draft); const t = now();
  const teaching = await teachingOf(c.env, u.id);
  const allowed = teaching.filter((x) => x.subject === d.subject);
  const codes = [...new Set(d.classCodes.map((x) => x.toUpperCase()))];
  const classes = codes.map((code) => allowed.find((x) => x.code.toUpperCase() === code));
  if (classes.some((x) => !x)) throw forbidden('not_your_class');
  const publishAt = d.publishAt && d.publishAt > t ? d.publishAt : t;
  if (d.dueAt <= t || d.dueAt <= publishAt) throw bad('due_in_past');
  let blocks;
  if (d.kind === 'quiz') {
    if (!d.questions.length) throw bad('no_questions');
    blocks = d.questions.map((q, i) => {
      if (q.type === 'mcq') {
        const filled = q.options.filter((o) => o.trim()).length;
        if (filled < 2 || typeof q.correct !== 'number' || !q.options[q.correct]?.trim()) throw bad('bad_question', `question ${i + 1}`);
        return { id: `b${i + 1}`, type: 'mcq', prompt: q.prompt, options: q.options.map((o, j) => o.trim() || `${j + 1}`), correct: q.correct, points: 1, required: true };
      }
      if (typeof q.correct !== 'boolean') throw bad('bad_question', `question ${i + 1}`);
      return { id: `b${i + 1}`, type: 'tf', prompt: q.prompt, correct: q.correct, points: 1, required: true };
    });
  } else if (d.kind === 'written') {
    blocks = [{ id: 'b1', type: 'long', prompt: d.writtenPrompt.trim() || d.title, points: d.outOf, required: true }];
  } else {
    blocks = [{ id: 'b1', type: 'paper', prompt: d.photoPrompt.trim(), points: d.outOf, required: true }];
  }
  let attachments = [];
  if (d.attachmentIds.length) {
    const { results } = await c.env.DB.prepare(`SELECT id, name, content_type FROM files WHERE id IN (${d.attachmentIds.map(() => '?').join(',')})
      AND owner_id = ? AND purpose = 'attachment' AND assignment_id IS NULL`).bind(...d.attachmentIds, u.id).all();
    if (results.length !== d.attachmentIds.length) throw bad('unknown_file');
    attachments = results.map((f) => ({ id: f.id, name: f.name, kind: f.content_type.startsWith('image/') ? 'image' : 'worksheet' }));
  }
  const id = uuid();
  const lang = /[؀-ۿ]/.test(d.title + d.instructions) ? 'ar' : 'en';
  const stmts = [
    c.env.DB.prepare(`INSERT INTO assignments (id, teacher_id, subject, kind, title, instructions, lang, blocks, attachments, points, publish_at, due_at, late_mode, allow_redo, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, u.id, d.subject, d.kind, d.title, d.instructions.trim(), lang, JSON.stringify(blocks), JSON.stringify(attachments),
      blocks.reduce((s, b) => s + b.points, 0), publishAt, d.dueAt, d.acceptLate ? 'accept' : 'none', d.allowRedo ? 1 : 0, t, t),
    ...classes.map((x) => c.env.DB.prepare('INSERT INTO assignment_classes (assignment_id, class_id) VALUES (?, ?)').bind(id, x.classId)),
    ...attachments.map((f) => c.env.DB.prepare('UPDATE files SET assignment_id = ? WHERE id = ?').bind(id, f.id)),
  ];
  await c.env.DB.batch(stmts);
  return c.json({ id, publishAt, scheduled: publishAt > t, classes: classes.map((x) => x.code) });
});

r.post('/assignments/:id/archive', async (c) => {
  const a = await oneAssignment(c.env, c.get('user').id, c.req.param('id'));
  await c.env.DB.prepare('UPDATE assignments SET archived = 1, updated_at = ? WHERE id = ?').bind(now(), a.id).run();
  return c.json({ ok: true });
});

/* ---------- one homework: class list, one student's work, marking ---------- */
r.get('/assignments/:id', async (c) => {
  const u = c.get('user'); const t = now();
  const a = await oneAssignment(c.env, u.id, c.req.param('id'));
  const want = (c.req.query('class') || a.classes[0]).toUpperCase();
  const i = Math.max(0, a.classes.findIndex((x) => x.toUpperCase() === want));
  const ros = await rosters(c.env, u.id);
  const roster = ros[a.classIds[i]] || [];
  const { results } = await c.env.DB.prepare("SELECT * FROM submissions WHERE assignment_id = ? AND status != 'draft'").bind(a.id).all();
  const subs = Object.fromEntries(results.map((s) => [s.student_id, mapSubmission(s)]));
  return c.json({
    assignment: a, classCode: a.classes[i],
    rows: roster.map((s) => { const sub = subs[s.id]; return { student: s, status: teacherStatus(a, sub, t), late: !!sub?.late, mark: sub?.mark ?? null, submittedAt: sub?.submittedAt ?? null }; }),
  });
});

async function studentInAssignment(env, a, sid) {
  const row = await env.DB.prepare(`SELECT u.id, u.name_en, u.name_ar, c.code, c.id AS class_id FROM users u JOIN enrolments e ON e.student_id = u.id JOIN classes c ON c.id = e.class_id
    WHERE u.id = ? AND u.role = 'student' AND e.class_id IN (SELECT class_id FROM assignment_classes WHERE assignment_id = ?) LIMIT 1`).bind(sid, a.id).first();
  if (!row) throw notFound();
  return row;
}
async function queueFor(env, tid, a, classId, t) {
  const ros = await rosters(env, tid);
  const { results } = await env.DB.prepare("SELECT student_id, status, late FROM submissions WHERE assignment_id = ? AND status = 'submitted'").bind(a.id).all();
  const waiting = new Set(results.map((s) => s.student_id));
  return (ros[classId] || []).filter((s) => waiting.has(s.id)).map((s) => s.id);
}

r.get('/assignments/:id/students/:sid', async (c) => {
  const u = c.get('user'); const t = now();
  const a = await oneAssignment(c.env, u.id, c.req.param('id'));
  const s = await studentInAssignment(c.env, a, c.req.param('sid'));
  const row = await c.env.DB.prepare('SELECT * FROM submissions WHERE assignment_id = ? AND student_id = ?').bind(a.id, s.id).first();
  const sub = row && row.status !== 'draft' ? mapSubmission(row) : null;
  return c.json({ assignment: a, classCode: s.code, student: { id: s.id, nameEn: s.name_en, nameAr: s.name_ar }, submission: sub, status: teacherStatus(a, sub, t), queue: await queueFor(c.env, u.id, a, s.class_id, t) });
});

const Ann = z.array(z.object({
  type: z.enum(['pen', 'tick', 'cross', 'text']), x: z.number().min(0).max(1).optional(), y: z.number().min(0).max(1).optional(),
  pts: z.array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)])).max(3000).optional(), text: z.string().max(200).optional(),
})).max(300);
const Mark = z.object({ mark: z.number().min(0).max(1000), comment: z.string().max(3000).default(''), annotations: z.record(Ann).default({}), status: z.enum(['returned', 'revision']) });

r.post('/assignments/:id/students/:sid/mark', async (c) => {
  const u = c.get('user'); const t = now();
  const m = await body(c, Mark);
  const a = await oneAssignment(c.env, u.id, c.req.param('id'));
  const s = await studentInAssignment(c.env, a, c.req.param('sid'));
  const row = await c.env.DB.prepare('SELECT * FROM submissions WHERE assignment_id = ? AND student_id = ?').bind(a.id, s.id).first();
  if (!row || !['submitted', 'returned', 'revision'].includes(row.status)) throw bad('not_handed_in');
  if (m.mark > a.points) throw bad('mark_too_high');
  const fileIds = new Set(Object.values(parseJSON(row.answers, {})).flat().filter((x) => x && x.id).map((x) => x.id));
  const anns = Object.fromEntries(Object.entries(m.annotations).filter(([fid]) => fileIds.has(fid)));
  await c.env.DB.prepare(`UPDATE submissions SET status = ?, mark = ?, comment = ?, annotations = ?, marked_by = ?, returned_at = ?, updated_at = ? WHERE id = ?`)
    .bind(m.status, m.mark, m.comment.trim(), JSON.stringify(anns), u.id, t, t, row.id).run();
  const queue = await queueFor(c.env, u.id, a, s.class_id, t);
  return c.json({ ok: true, next: queue.find((id) => id !== s.id) || null, classCode: s.code });
});

r.post('/assignments/:id/remind', async (c) => {
  const u = c.get('user'); const t = now();
  const { classCode, studentIds } = await body(c, z.object({ classCode: z.string().max(12).optional(), studentIds: z.array(z.string().uuid()).max(100).optional() }));
  const a = await oneAssignment(c.env, u.id, c.req.param('id'));
  const ros = await rosters(c.env, u.id);
  const classIdx = classCode ? a.classes.findIndex((x) => x.toUpperCase() === classCode.toUpperCase()) : -1;
  const pool = (classIdx >= 0 ? [a.classIds[classIdx]] : a.classIds).flatMap((cid) => ros[cid] || []);
  const { results } = await c.env.DB.prepare("SELECT student_id FROM submissions WHERE assignment_id = ? AND status != 'draft'").bind(a.id).all();
  const handed = new Set(results.map((x) => x.student_id));
  const targets = pool.filter((s) => !handed.has(s.id) && (!studentIds || studentIds.includes(s.id))).map((s) => s.id);
  if (targets.length) {
    await c.env.DB.batch([
      ...targets.map((sid) => c.env.DB.prepare("DELETE FROM notices WHERE user_id = ? AND assignment_id = ? AND kind = 'reminder' AND dismissed_at IS NULL").bind(sid, a.id)),
      ...targets.map((sid) => c.env.DB.prepare("INSERT INTO notices (id, user_id, kind, from_user_id, assignment_id, created_at) VALUES (?, ?, 'reminder', ?, ?, ?)").bind(uuid(), sid, u.id, a.id, t)),
    ]);
  }
  return c.json({ reminded: targets.length });
});

/* ---------- progress for one class ---------- */
r.get('/progress', async (c) => {
  const u = c.get('user'); const t = now();
  const teaching = await teachingOf(c.env, u.id);
  const codes = [...new Set(teaching.map((x) => x.code))];
  const code = (c.req.query('class') || codes[0] || '').toUpperCase();
  const cls = teaching.find((x) => x.code.toUpperCase() === code);
  if (!cls) return c.json({ classes: codes, classCode: null, list: [], help: [] });
  const [list, ros, subs] = await Promise.all([myAssignments(c.env, u.id, { since: t - 42 * DAY }), rosters(c.env, u.id), submissions(c.env, u.id, t - 42 * DAY)]);
  const inClass = list.filter((a) => a.publishAt <= t && a.classIds.includes(cls.classId));
  const roster = ros[cls.classId] || [];
  return c.json({
    classes: codes, classCode: cls.code,
    list: inClass.map((a) => ({ id: a.id, title: a.title, dueAt: a.dueAt, stats: classStats(a, roster.map((s) => s.id), subs[a.id] || {}, t) })),
    help: supportList(inClass, roster, subs, t),
  });
});

r.post('/notices/:id/dismiss', async (c) => {
  await c.env.DB.prepare('UPDATE notices SET dismissed_at = ? WHERE id = ? AND user_id = ?').bind(now(), c.req.param('id'), c.get('user').id).run();
  return c.json({ ok: true });
});

export default r;
