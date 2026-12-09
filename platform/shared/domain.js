// Homework rules shared by the Worker (API) and the web app, so both always agree.

export const MIN = 60 * 1000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

export const SUBJECT_CODES = ['math', 'english', 'science', 'arabic', 'islamic', 'social', 'ict', 'art', 'biology', 'chemistry', 'physics', 'englit'];
export const AUTO_TYPES = ['mcq', 'checkbox', 'tf', 'match'];
export const isAuto = (b) => AUTO_TYPES.includes(b.type);
export const HANDED_IN = ['submitted', 'late', 'graded', 'returned', 'revision'];

const sum = (xs) => xs.reduce((s, x) => s + (Number(x) || 0), 0);
const round1 = (x) => Math.round(x * 10) / 10;

/** School class codes: boys 8B1, girls 8G2, KG with letters (KG2-A). */
export function parseClassCode(code) {
  const c = String(code || '').trim().toUpperCase();
  const kg = /^KG(\d)-([A-Z])$/.exec(c);
  if (kg) return { valid: true, kg: true, grade: 0, level: Number(kg[1]), section: kg[2], code: c };
  const m = /^(\d{1,2})([BG])(\d{1,2})$/.exec(c);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) return { valid: true, kg: false, grade: Number(m[1]), gender: m[2], n: Number(m[3]), code: c };
  return { valid: false, code: c };
}
/** Design stage follows the grade: KG–3 early, 4–8 middle, 9–12 senior. */
export const stageOfGrade = (g) => (g <= 3 ? 'early' : g <= 8 ? 'middle' : 'senior');

export function scoreBlock(b, ans) {
  if (!isAuto(b) || ans == null) return 0;
  if (b.type === 'mcq' || b.type === 'tf') return ans === b.correct ? b.points : 0;
  if (b.type === 'checkbox') {
    const want = [...(b.correct || [])].sort().join(','); const got = [...(ans || [])].sort().join(',');
    return want === got ? b.points : 0;
  }
  if (b.type === 'match') {
    const n = b.pairs.length; if (!n) return 0;
    return round1((b.pairs.filter((_, i) => ans[i] === i).length / n) * b.points);
  }
  return 0;
}
export function autoScore(a, answers = {}) {
  const auto = a.blocks.filter(isAuto);
  return { score: round1(sum(auto.map((b) => scoreBlock(b, answers[b.id])))), max: sum(auto.map((b) => b.points)), count: auto.length };
}
export function isAnswered(b, v) {
  if (v == null) return false;
  if (b.type === 'short' || b.type === 'long') return String(v).trim().length > 0;
  if (b.type === 'checkbox' || b.type === 'file' || b.type === 'paper') return Array.isArray(v) && v.length > 0;
  if (b.type === 'match') return b.pairs.every((_, i) => v[i] != null && v[i] !== '');
  return true;
}

export function canSubmit(a, now, sub) {
  if (sub && sub.resubmitting) return true;
  if (now <= a.dueAt) return true;
  return (a.latePolicy?.mode || 'accept') === 'accept';
}

/** Status from the student's point of view. */
export function studentState(a, sub, now) {
  const s = sub && sub.status;
  if (s === 'returned') return 'returned';
  if (s === 'revision') return 'revision';
  if (s === 'submitted') return sub.late ? 'submittedLate' : 'submitted';
  if (s === 'draft' && sub.resubmitting) return 'draft';
  if (now > a.dueAt) return canSubmit(a, now, sub) ? 'overdue' : 'closed';
  return s === 'draft' ? 'draft' : 'notStarted';
}

/** Status from the teacher's point of view. */
export function teacherStatus(a, sub, now) {
  const s = sub && sub.status;
  if (s === 'returned') return 'returned';
  if (s === 'revision') return 'revision';
  if (s === 'submitted') return sub.late ? 'late' : 'submitted';
  return now > a.dueAt ? 'missing' : 'notYet';
}

/** Hand-in statistics for one homework in one class. */
export function classStats(a, rosterIds, subByStudent, now) {
  const c = { total: rosterIds.length, submitted: 0, late: 0, returned: 0, revision: 0, missing: 0, notYet: 0, lateHanded: 0, marks: [] };
  rosterIds.forEach((sid) => {
    const sub = subByStudent[sid];
    const st = teacherStatus(a, sub, now);
    c[st] = (c[st] || 0) + 1;
    if (sub && HANDED_IN.includes(st) && sub.late) c.lateHanded += 1;
    if (sub && (st === 'returned' || st === 'revision') && typeof sub.mark === 'number' && a.points > 0) c.marks.push(sub.mark / a.points);
  });
  c.handedIn = c.submitted + c.late + c.returned + c.revision;
  c.toGrade = c.submitted + c.late;
  c.rate = c.total ? c.handedIn / c.total : 0;
  c.avg = c.marks.length ? sum(c.marks) / c.marks.length : null;
  delete c.marks;
  return c;
}

export const lateDays = (due, at) => Math.max(1, Math.ceil((at - due) / DAY));
