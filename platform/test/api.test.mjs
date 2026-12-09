// End-to-end API tests against a running local Worker (`npm run dev`), using a fresh local database.
// Run: BASE=http://localhost:8787 node --test test/
import test from 'node:test';
import assert from 'node:assert/strict';

const BASE = process.env.BASE || 'http://localhost:8787';
const SETUP_TOKEN = process.env.SETUP_TOKEN || 'local-dev-setup-token';
const uniq = Date.now().toString(36);

function client() {
  let cookie = '';
  const call = async (method, path, data, extra = {}) => {
    const headers = { 'X-AGS': '1', ...(cookie ? { Cookie: cookie } : {}), ...(extra.headers || {}) };
    let bodyInit;
    if (data instanceof FormData) bodyInit = data;
    else if (data !== undefined) { headers['Content-Type'] = 'application/json'; bodyInit = JSON.stringify(data); }
    const res = await fetch(BASE + path, { method, headers, body: bodyInit, redirect: 'manual' });
    const set = res.headers.get('set-cookie');
    if (set) { const m = /__Host-ags_session=([^;]*)/.exec(set); if (m) cookie = m[1] ? `__Host-ags_session=${m[1]}` : ''; }
    const type = res.headers.get('content-type') || '';
    return { status: res.status, body: type.includes('json') ? await res.json() : await res.arrayBuffer(), headers: res.headers };
  };
  return { get: (p, x) => call('GET', p, undefined, x), post: (p, d, x) => call('POST', p, d, x), put: (p, d, x) => call('PUT', p, d, x), del: (p, x) => call('DELETE', p, undefined, x) };
}
// 1x1 PNG
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (ch) => ch.charCodeAt(0));
const upload = (cl, assignmentId, purpose = 'page') => {
  const fd = new FormData();
  fd.append('file', new Blob([PNG], { type: 'image/png' }), 'page.png'); fd.append('purpose', purpose);
  if (assignmentId) fd.append('assignmentId', assignmentId);
  return cl.post('/api/files', fd);
};
async function signIn(cl, username, password, newPassword) {
  const r = await cl.post('/api/auth/login', { username, password });
  assert.equal(r.status, 200, `login ${username}: ${JSON.stringify(r.body)}`);
  if (newPassword) {
    assert.equal(r.body.user.mustChangePassword, true);
    const blocked = await cl.get(r.body.user.role === 'student' ? '/api/student/home' : '/api/teacher/home');
    assert.equal(blocked.status, 403, 'temporary password must be replaced first');
    const ch = await cl.post('/api/me/password', { current: password, next: newPassword });
    assert.equal(ch.status, 200, JSON.stringify(ch.body));
  }
  return r.body;
}

const admin = client(); const nabil = client(); const daniel = client(); const omar = client(); const ali = client(); const anon = client();
const S = {};

test('first-run setup is protected by the setup token', async () => {
  const st = await anon.get('/api/setup');
  assert.equal(st.status, 200);
  if (!st.body.needed) { S.skipSetup = true; return; }
  assert.equal((await anon.post('/api/setup', { token: 'wrong', username: 'admin', password: 'a-strong-password-1', nameEn: 'Admin' })).status, 403);
  const ok = await admin.post('/api/setup', { token: SETUP_TOKEN, username: 'admin', password: 'a-strong-password-1', nameEn: 'Head of Middle School' });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(ok.body.user.role, 'admin');
  assert.equal((await anon.post('/api/setup', { token: SETUP_TOKEN, username: 'admin2', password: 'a-strong-password-1', nameEn: 'X' })).status, 403, 'setup works only once');
});

test('admin imports people from CSV', async () => {
  if (S.skipSetup) await signIn(admin, 'admin', 'a-strong-password-1');
  const csv = [
    'role,username,name_en,name_ar,class,subject,title_en,title_ar,homeroom',
    `teacher,nabil.${uniq},Nabil Al-Omari,نبيل العمري,8B1 8B2,math,Mr.,الأستاذ,8B1`,
    `teacher,daniel.${uniq},Daniel Brooks,دانيال بروكس,8B1,english,Mr.,الأستاذ,`,
    `student,omar.${uniq},Omar Al-Harbi,عمر الحربي,8B1,,,,`,
    `student,yousef.${uniq},Yousef Al-Hazmi,يوسف الحازمي,8B1,,,,`,
    `student,ali.${uniq},Ali Al-Qahtani,علي القحطاني,8B2,,,,`,
  ].join('\n');
  const bad = await admin.post('/api/admin/import', { csv: 'role,username,name_en\nstudent,x y,Bad' });
  assert.equal(bad.status, 400);
  const r = await admin.post('/api/admin/import', { csv });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.created.length, 5);
  r.body.created.forEach((p) => { S[p.username.split('.')[0]] = p.tempPassword; });
  assert.ok(S.omar && S.omar.length === 10);
});

test('teacher and students replace temporary passwords at first sign-in', async () => {
  await signIn(nabil, `nabil.${uniq}`, S.nabil, 'nabil-password-1');
  await signIn(daniel, `daniel.${uniq}`, S.daniel, 'daniel-password-1');
  await signIn(omar, `omar.${uniq}`, S.omar, 'omar-password-1');
  await signIn(ali, `ali.${uniq}`, S.ali, 'ali-password-1');
});

test('roles cannot use each other’s APIs', async () => {
  assert.equal((await omar.get('/api/teacher/home')).status, 403);
  assert.equal((await nabil.get('/api/admin/overview')).status, 403);
  assert.equal((await anon.get('/api/student/home')).status, 401);
});

test('a teacher can only set homework for classes and subjects they teach', async () => {
  const due = Date.now() + 2 * 86400000;
  const base = { kind: 'photo', subject: 'math', title: 'Fractions Review', instructions: 'Show your working.', outOf: 10, dueAt: due };
  assert.equal((await nabil.post('/api/teacher/assignments', { ...base, classCodes: ['8G1'] })).status, 403);
  assert.equal((await nabil.post('/api/teacher/assignments', { ...base, subject: 'english', classCodes: ['8B1'] })).status, 403);
  assert.equal((await nabil.post('/api/teacher/assignments', { ...base, classCodes: ['8B1'], dueAt: Date.now() - 1000 })).status, 400);
  const att = await upload(nabil, null, 'attachment');
  assert.equal(att.status, 200);
  const r = await nabil.post('/api/teacher/assignments', { ...base, classCodes: ['8B1'], attachmentIds: [att.body.id] });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  S.aid = r.body.id; S.attachment = att.body.id;
  const q = await nabil.post('/api/teacher/assignments', { kind: 'quiz', subject: 'math', title: 'Quick quiz', classCodes: ['8B1'], dueAt: due,
    questions: [{ type: 'mcq', prompt: '1/2 + 1/4?', options: ['3/4', '2/6'], correct: 0 }, { type: 'tf', prompt: '0.5 = 1/2', correct: true }] });
  assert.equal(q.status, 200, JSON.stringify(q.body));
  S.quiz = q.body.id;
});

test('students only see homework for their own class; quiz answers stay hidden', async () => {
  const home = await omar.get('/api/student/home');
  assert.equal(home.status, 200);
  const ids = home.body.items.map((x) => x.assignment.id);
  assert.ok(ids.includes(S.aid) && ids.includes(S.quiz));
  const quiz = home.body.items.find((x) => x.assignment.id === S.quiz).assignment;
  assert.ok(quiz.blocks.every((b) => !('correct' in b)), 'correct answers must not reach students');
  assert.equal((await ali.get(`/api/student/assignments/${S.aid}`)).status, 404, 'other class cannot open it');
  assert.equal((await omar.get(`/api/files/${S.attachment}`)).status, 200, 'worksheet readable by the class');
  assert.equal((await ali.get(`/api/files/${S.attachment}`)).status, 404, 'worksheet hidden from other classes');
});

test('photo hand-in: own files only, required answers, then locked', async () => {
  const up = await upload(omar, S.aid);
  assert.equal(up.status, 200, JSON.stringify(up.body));
  S.page = up.body.id;
  const aliUp = await upload(ali, S.aid);
  assert.equal(aliUp.status, 403, 'other class cannot upload to it');
  const missing = await omar.post(`/api/student/assignments/${S.aid}/submit`, { answers: {} });
  assert.equal(missing.status, 400);
  const foreign = await omar.put(`/api/student/assignments/${S.aid}/draft`, { answers: { b1: [{ id: S.attachment, name: 'x' }] } });
  assert.equal(foreign.status, 400, 'cannot hand in someone else’s file');
  assert.equal((await omar.put(`/api/student/assignments/${S.aid}/draft`, { answers: { b1: [{ id: S.page, name: 'page.png' }] } })).status, 200);
  const sub = await omar.post(`/api/student/assignments/${S.aid}/submit`, { answers: { b1: [{ id: S.page, name: 'page.png' }] } });
  assert.equal(sub.status, 200, JSON.stringify(sub.body));
  assert.equal(sub.body.late, false);
  assert.equal((await omar.put(`/api/student/assignments/${S.aid}/draft`, { answers: {} })).status, 403, 'locked after hand-in');
  assert.equal((await omar.del(`/api/files/${S.page}`)).status, 403, 'cannot delete handed-in photo');
});

test('only the owning teacher can see a student’s photo', async () => {
  assert.equal((await nabil.get(`/api/files/${S.page}`)).status, 200);
  assert.equal((await daniel.get(`/api/files/${S.page}`)).status, 404);
  assert.equal((await ali.get(`/api/files/${S.page}`)).status, 404);
  assert.equal((await daniel.get(`/api/teacher/assignments/${S.aid}`)).status, 404, 'other teacher cannot open the homework');
});

test('marking: within range, then the student sees mark, comment and ticks', async () => {
  const cls = await nabil.get(`/api/teacher/assignments/${S.aid}?class=8B1`);
  assert.equal(cls.status, 200);
  const omarRow = cls.body.rows.find((x) => x.student.nameEn === 'Omar Al-Harbi');
  assert.equal(omarRow.status, 'submitted');
  S.omarId = omarRow.student.id;
  const before = await omar.get(`/api/student/assignments/${S.aid}`);
  assert.equal(before.body.submission.mark, null);
  assert.equal((await nabil.post(`/api/teacher/assignments/${S.aid}/students/${S.omarId}/mark`, { mark: 11, status: 'returned' })).status, 400);
  const ok = await nabil.post(`/api/teacher/assignments/${S.aid}/students/${S.omarId}/mark`, {
    mark: 9, comment: 'Clear working.', status: 'returned', annotations: { [S.page]: [{ type: 'tick', x: 0.5, y: 0.5 }], 'not-his-file': [{ type: 'tick', x: 0.1, y: 0.1 }] },
  });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  const after = await omar.get(`/api/student/assignments/${S.aid}`);
  assert.equal(after.body.submission.mark, 9);
  assert.equal(after.body.submission.comment, 'Clear working.');
  assert.deepEqual(Object.keys(after.body.submission.annotations), [S.page], 'annotations only on the student’s own photos');
  assert.equal((await daniel.post(`/api/teacher/assignments/${S.aid}/students/${S.omarId}/mark`, { mark: 1, status: 'returned' })).status, 404);
});

test('reminders, progress and the school overview use real data', async () => {
  const rem = await nabil.post(`/api/teacher/assignments/${S.quiz}/remind`, { classCode: '8B1' });
  assert.equal(rem.status, 200);
  assert.equal(rem.body.reminded, 2);
  const home = await omar.get('/api/student/home');
  assert.ok(home.body.notices.some((n) => n.assignmentId === S.quiz));
  const prog = await nabil.get('/api/teacher/progress?class=8B1');
  assert.equal(prog.status, 200);
  assert.ok(prog.body.list.some((x) => x.id === S.aid && x.stats.handedIn === 1));
  const ov = await admin.get('/api/admin/overview?week=0');
  assert.equal(ov.status, 200);
  assert.ok(ov.body.activity.some((e) => e.kind === 'in' && e.title === 'Fractions Review'));
});

test('CSRF: writes need our header and our origin', async () => {
  const noHeader = await fetch(`${BASE}/api/auth/logout`, { method: 'POST' });
  assert.equal(noHeader.status, 403);
  const foreign = await fetch(`${BASE}/api/auth/logout`, { method: 'POST', headers: { 'X-AGS': '1', Origin: 'https://evil.example' } });
  assert.equal(foreign.status, 403);
});

test('repeated wrong passwords are slowed down', async () => {
  const c = client(); let last;
  for (let i = 0; i < 9; i += 1) last = await c.post('/api/auth/login', { username: `ali.${uniq}`, password: 'wrong' });
  assert.equal(last.status, 429);
});
