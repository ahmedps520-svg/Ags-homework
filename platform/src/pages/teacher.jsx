// Teacher screens: home, set homework, class list, marking, progress.
import React, { useState, useMemo } from 'react';
import {
  AlertCircle, ArrowLeft, ArrowRight, BarChart3, Bell, Camera, Check, CheckCircle2, ChevronDown, ClipboardList, Clock, Eye, FileText, Inbox,
  ListChecks, Loader2, Lock, PenLine, Plus, RotateCcw, Send, Trash2, Undo2, Upload, Users, X,
} from 'lucide-react';
import { cx, clamp, toYMD, fromYMDHM, atDay, dueLabel, agoLabel } from '../i18n.js';
import { isAuto, scoreBlock, autoScore, lateDays, HANDED_IN } from '../../shared/domain.js';
import { useApp, Hero, Segmented, Switch, Modal, StatusChip, SubjectTag, EmptyState, ViewSkeleton, ProgressBar, Bar, Avatar, personName, firstName, teacherLabel, teacherShort, clsLabel, clsList, subjName } from '../ui.jsx';
import { AnnotatedPage } from '../annotate.jsx';
import { useApi, get, post, uploadFile, fileUrl } from '../api.js';
import { Question, Attachments, LoadError } from './student.jsx';

const toMarkStatus = (s) => s === 'submitted' || s === 'late';

function H2({ icon: I, children, count, tone }) {
  const { fmt } = useApp();
  return (
    <h2 className="text-lg font-bold text-ags-navy flex items-center gap-2.5 mb-3">
      {I && <I aria-hidden="true" className={cx('w-5 h-5', tone || 'text-ags-indigo')} />}{children}
      {count != null && <span className="text-xs font-bold tabular bg-ags-indigo-50 text-ags-indigo rounded-full px-2 py-0.5">{fmt.n(count)}</span>}
    </h2>
  );
}
const Loading = () => <div className="max-w-4xl mx-auto"><ViewSkeleton /></div>;

export function TeacherHome() {
  const { t, fmt, lang, me, now, navigate, toast, errMsg } = useApp();
  const { data, error, loading, reload } = useApi('/api/teacher/home');
  if (loading && !data) return <Loading />;
  if (error) return <LoadError error={error} onRetry={reload} />;
  const hour = new Date(now).getHours();
  const subjects = [...new Set(data.teaching.map((x) => x.subject))];
  const classes = [...new Set(data.teaching.map((x) => x.code))];
  const markTotal = data.toMark.reduce((s, r) => s + r.stats.toGrade, 0);
  const openCount = new Set(data.recent.filter((r) => r.assignment.dueAt > now).map((r) => r.assignment.id)).size;
  const startMarking = async (r) => {
    try {
      const cl = await get(`/api/teacher/assignments/${r.assignment.id}?class=${encodeURIComponent(r.classCode)}`);
      const first = cl.rows.find((x) => toMarkStatus(x.status));
      navigate(first ? `/mark/${r.assignment.id}/${first.student.id}` : `/class/${r.assignment.id}/${r.classCode}`);
    } catch (e) { toast(errMsg(e), { kind: 'warn' }); }
  };
  const remind = async (r) => {
    try { const res = await post(`/api/teacher/assignments/${r.assignment.id}/remind`, { classCode: r.classCode }); toast(res.reminded ? t('rem.done', { n: res.reminded }) : t('rem.none'), { kind: res.reminded ? 'success' : 'info' }); }
    catch (e) { toast(errMsg(e), { kind: 'warn' }); }
  };
  const dismiss = async (id) => { try { await post(`/api/teacher/notices/${id}/dismiss`); reload(true); } catch (e) { toast(errMsg(e), { kind: 'warn' }); } };
  return (
    <div className="max-w-4xl mx-auto">
      <Hero>
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-sm text-white/75">{fmt.dateLong(now)} <span aria-hidden="true">·</span> {fmt.hijri(now)}</p>
            <h1 className="text-3xl sm:text-[2.15rem] font-bold mt-1">{t(hour < 12 ? 'greet.morning' : hour < 17 ? 'greet.afternoon' : 'greet.evening', { name: teacherShort(me.user, lang) })}</h1>
            <p className="text-white/80 mt-1">{subjects.map((s) => subjName(s, lang)).join(' · ')}{classes.length ? <> · <bdi>{clsList(classes, lang)}</bdi></> : null}</p>
            <div className="mt-4 flex flex-wrap gap-2 text-sm">
              <span className="rounded-full bg-white/10 ring-1 ring-white/15 px-3 py-1 inline-flex items-center gap-1.5"><Inbox aria-hidden="true" className="w-4 h-4 text-ags-gold" />{t('th.nToMark', { n: markTotal })}</span>
              <span className="rounded-full bg-white/10 ring-1 ring-white/15 px-3 py-1 inline-flex items-center gap-1.5"><ClipboardList aria-hidden="true" className="w-4 h-4 text-ags-gold" />{t('th.nOpen', { n: openCount })}</span>
            </div>
          </div>
          {classes.length > 0 && <button type="button" className="btn btn-gold btn-lg shadow-lg" onClick={() => navigate('/create')}><Plus aria-hidden="true" className="w-5 h-5" />{t('th.set')}</button>}
        </div>
      </Hero>

      {!classes.length && <div className="card mb-5"><EmptyState icon={Users} title={t('x.noClassesTeacher')} /></div>}

      {data.notices.map((n) => (
        <div key={n.id} className="card p-4 mb-5 flex flex-wrap items-center gap-3 border-s-4 border-amber-400">
          <Bell aria-hidden="true" className="w-5 h-5 text-amber-700" />
          <p className="flex-1 text-sm text-ags-navy min-w-[12rem]">{t('x.followupNotice', { name: `⁨${personName(n.student, lang)}⁩`, cls: `⁨${clsList(n.classes, lang)}⁩` })} <span className="text-ags-slate">· {agoLabel(t, n.at, now)}</span></p>
          <button type="button" className="btn btn-ghost btn-icon" aria-label={t('dismiss')} onClick={() => dismiss(n.id)}><X aria-hidden="true" className="w-4 h-4" /></button>
        </div>
      ))}

      <section className="card p-5 sm:p-6 mb-5" aria-labelledby="tm-h">
        <h2 id="tm-h" className="sr-only">{t('th.toMark')}</h2>
        <H2 icon={Inbox} count={markTotal}>{t('th.toMark')}</H2>
        {data.toMark.length ? (
          <ul className="divide-y divide-slate-100">
            {data.toMark.map((r, i) => (
              <li key={r.assignment.id + r.classCode} className="py-3 flex flex-wrap items-center gap-3 ags-rise" style={{ animationDelay: `${i * 60}ms` }}>
                <span className="flex-1 min-w-[12rem]">
                  <span className="block font-bold text-ags-navy"><bdi>{r.assignment.title}</bdi></span>
                  <span className="block text-sm text-ags-slate"><bdi>{clsLabel(r.classCode, lang)}</bdi> · {t('th.handedIn', { n: r.stats.handedIn, total: r.stats.total })}</span>
                </span>
                <span className="text-sm font-bold bg-ags-gold text-ags-navy rounded-full px-3 py-1">{t('th.nToMark', { n: r.stats.toGrade })}</span>
                <button type="button" className="btn btn-primary" onClick={() => startMarking(r)}><PenLine aria-hidden="true" className="w-4 h-4" />{t('th.startMarking')}</button>
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={CheckCircle2} title={t('th.allMarked')} />}
      </section>

      <section className="card p-5 sm:p-6 mb-5" aria-labelledby="yh-h">
        <h2 id="yh-h" className="sr-only">{t('th.yours')}</h2>
        <H2 icon={ClipboardList}>{t('th.yours')}</H2>
        {!data.recent.length && !data.scheduled.length && <EmptyState icon={ClipboardList} title={t('x.noHomeworkYet')} />}
        <ul className="divide-y divide-slate-100">
          {data.recent.map((r, i) => {
            const notIn = r.stats.missing + r.stats.notYet;
            return (
              <li key={r.assignment.id + r.classCode} className="py-3.5 ags-rise" style={{ animationDelay: `${i * 60}ms` }}>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <span className="flex-1 min-w-[12rem]">
                    <span className="block font-bold text-ags-navy"><bdi>{r.assignment.title}</bdi></span>
                    <span className="block text-sm text-ags-slate"><bdi>{clsLabel(r.classCode, lang)}</bdi> · {r.assignment.dueAt > now ? dueLabel(t, fmt, r.assignment.dueAt, now) : t('card.wasDue', { day: fmt.date(r.assignment.dueAt) })}</span>
                  </span>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate(`/class/${r.assignment.id}/${r.classCode}`)}><Users aria-hidden="true" className="w-4 h-4" />{t('th.seeClass')}</button>
                  {notIn > 0 && <button type="button" className="btn btn-ghost btn-sm" onClick={() => remind(r)}><Bell aria-hidden="true" className="w-4 h-4" />{t('th.remind', { n: notIn })}</button>}
                </div>
                <div className="mt-2 flex items-center gap-3">
                  <ProgressBar value={r.stats.handedIn} max={r.stats.total || 1} className="flex-1 max-w-sm" label={t('th.handedIn', { n: r.stats.handedIn, total: r.stats.total })} />
                  <span className="text-xs text-ags-slate tabular">{t('th.handedIn', { n: r.stats.handedIn, total: r.stats.total })}</span>
                </div>
              </li>
            );
          })}
          {data.scheduled.map((a) => (
            <li key={a.id} className="py-3.5 flex flex-wrap items-center gap-3">
              <span className="flex-1 min-w-[12rem]"><span className="block font-bold text-ags-navy"><bdi>{a.title}</bdi></span><span className="block text-sm text-ags-slate"><bdi>{clsList(a.classes, lang)}</bdi> · {t('th.sendsOn', { when: `${fmt.date(a.publishAt)}, ${fmt.time(a.publishAt)}` })}</span></span>
              <StatusChip status="scheduled" size="sm" />
            </li>
          ))}
        </ul>
      </section>

      {data.help > 0 && (
        <button type="button" onClick={() => navigate('/progress')} className="card lift w-full text-start p-5 flex items-center gap-4">
          <span className="w-11 h-11 rounded-xl bg-amber-50 text-amber-700 inline-flex items-center justify-center"><Users aria-hidden="true" className="w-5 h-5" /></span>
          <span className="flex-1 font-medium text-ags-navy">{t('th.help', { n: data.help })}</span>
          <ArrowRight aria-hidden="true" className="w-5 h-5 text-ags-indigo flip-rtl" />
        </button>
      )}
    </div>
  );
}

/* ---------- set homework: three steps ---------- */
const newQ = (type = 'mcq') => ({ key: Math.random().toString(36).slice(2), type, prompt: '', options: ['', '', '', ''], correct: type === 'tf' ? true : 0 });

function Step({ n, title, children }) {
  return (
    <section className="card p-5 sm:p-6 mb-4" aria-labelledby={`step-${n}`}>
      <h2 id={`step-${n}`} className="font-bold text-ags-navy text-lg flex items-center gap-3 mb-4">
        <span aria-hidden="true" className="w-8 h-8 rounded-full bg-ags-indigo text-white inline-flex items-center justify-center text-sm">{n}</span>{title}
      </h2>
      {children}
    </section>
  );
}

function buildPreview(d, now, t, me, due, publishAt) {
  let blocks;
  if (d.kind === 'quiz') blocks = d.questions.map((q, i) => ({ id: `b${i + 1}`, type: q.type, prompt: q.prompt || '—', options: q.type === 'mcq' ? q.options.map((o, j) => o.trim() || `${j + 1}`) : undefined, points: 1, required: true }));
  else if (d.kind === 'written') blocks = [{ id: 'b1', type: 'long', prompt: d.writtenPrompt || d.title || '—', points: d.outOf, required: true }];
  else blocks = [{ id: 'b1', type: 'paper', prompt: t('sh.photoPrompt'), points: d.outOf, required: true }];
  return { id: 'preview', title: d.title || '—', instructions: d.instructions, subject: d.subject, lang: /[؀-ۿ]/.test(d.title + d.instructions) ? 'ar' : 'en', blocks, attachments: d.attachments.map((x) => ({ ...x, kind: x.type?.startsWith('image/') ? 'image' : 'worksheet' })), dueAt: due, publishAt, points: blocks.reduce((s, b) => s + b.points, 0), teacher: me.user, latePolicy: { mode: d.acceptLate ? 'accept' : 'none' } };
}

export function SetHomework() {
  const { t, fmt, lang, me, now, navigate, toast, errMsg } = useApp();
  const teaching = me.teaching || [];
  const subjects = [...new Set(teaching.map((x) => x.subject))];
  const [d, setD] = useState(() => ({
    kind: null, subject: subjects[0] || 'math', title: '', instructions: '', instrTouched: false, attachments: [], questions: [], writtenPrompt: '', outOf: 10,
    classes: [], due: 'tomorrow', dueDate: toYMD(atDay(3, 19, 0, now)), dueTime: '19:00', acceptLate: true, allowRedo: true,
    sendLater: false, sendDate: toYMD(atDay(1, 7, 0, now)), sendTime: '07:00', more: false,
  }));
  const [errors, setErrors] = useState({});
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const set = (patch) => setD((x) => ({ ...x, ...patch }));
  const classOptions = teaching.filter((x) => x.subject === d.subject).map((x) => x.code);
  const [h, m] = (d.dueTime || '19:00').split(':').map(Number);
  const due = d.due === 'tomorrow' ? atDay(1, h, m, now) : d.due === '2days' ? atDay(2, h, m, now) : d.due === 'week' ? atDay(7, h, m, now) : fromYMDHM(d.dueDate, d.dueTime);
  const publishAt = d.sendLater ? fromYMDHM(d.sendDate, d.sendTime) : now;
  const a = useMemo(() => buildPreview(d, now, t, me, due, publishAt), [d, now, t, me, due, publishAt]);
  if (!teaching.length) return <div className="max-w-3xl mx-auto"><div className="card"><EmptyState icon={Users} title={t('x.noClassesTeacher')} /></div></div>;

  const choose = (k) => setD((x) => ({ ...x, kind: k, instructions: x.instrTouched ? x.instructions : t(`sh.instr.${k}`), questions: k === 'quiz' && !x.questions.length ? [newQ('mcq')] : x.questions, classes: x.classes.length ? x.classes : classOptions.slice(0, 1) }));
  const setQ = (key, patch) => set({ questions: d.questions.map((q) => (q.key === key ? { ...q, ...patch } : q)) });
  const addWorksheet = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setUploading(true);
    try { const up = await uploadFile(f, 'attachment'); set({ attachments: [...d.attachments, up] }); }
    catch (err) { toast(errMsg(err), { kind: 'warn' }); }
    setUploading(false);
  };
  const validate = () => {
    const e = {};
    if (!d.title.trim()) e.title = t('sh.err.title');
    if (!d.classes.length) e.classes = t('sh.err.class');
    if (d.kind === 'quiz' && (!d.questions.length || d.questions.some((q) => !q.prompt.trim() || (q.type === 'mcq' && (q.options.filter((o) => o.trim()).length < 2 || !q.options[q.correct]?.trim()))))) e.quiz = t('sh.err.quiz');
    if (!(due > now) || due <= publishAt) e.due = t('sh.err.due');
    return e;
  };
  const send = async () => {
    const e = validate(); setErrors(e);
    if (Object.keys(e).length) { setTimeout(() => document.querySelector('[data-err="1"]')?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 30); return; }
    setBusy(true);
    try {
      const res = await post('/api/teacher/assignments', {
        kind: d.kind, subject: d.subject, title: d.title.trim(), instructions: d.instructions, classCodes: d.classes, outOf: d.outOf,
        questions: d.kind === 'quiz' ? d.questions.map((q) => ({ type: q.type, prompt: q.prompt.trim(), options: q.type === 'mcq' ? q.options : [], correct: q.correct })) : [],
        writtenPrompt: d.writtenPrompt, photoPrompt: t('sh.photoPrompt'), dueAt: due, publishAt: d.sendLater ? publishAt : null,
        acceptLate: d.acceptLate, allowRedo: d.allowRedo, attachmentIds: d.kind === 'quiz' ? [] : d.attachments.map((x) => x.id),
      });
      toast(res.scheduled ? t('sh.scheduled', { when: `${fmt.date(res.publishAt)}, ${fmt.time(res.publishAt)}` }) : t('sh.sent', { cls: clsList(res.classes, lang) }), { kind: 'success' });
      navigate('/');
    } catch (err) { toast(errMsg(err), { kind: 'warn' }); }
    setBusy(false);
  };
  const Err = ({ k }) => (errors[k] ? <p data-err="1" role="alert" className="mt-2 text-sm text-rose-700 flex items-center gap-1.5"><AlertCircle aria-hidden="true" className="w-4 h-4" />{errors[k]}</p> : null);
  const sendLabel = d.sendLater ? t('sh.schedule', { when: `${fmt.date(publishAt)}, ${fmt.time(publishAt)}` }) : t('sh.send', { cls: clsList(d.classes.length ? d.classes : classOptions.slice(0, 1), lang) });
  const kinds = [['photo', Camera], ['quiz', ListChecks], ['written', PenLine]];
  const dueChips = [['tomorrow', 'sh.due.tomorrow'], ['2days', 'sh.due.2days'], ['week', 'sh.due.week'], ['custom', 'sh.due.custom']];
  const pill = (on) => cx('rounded-full px-4 py-2 text-[0.95rem] ring-1 min-h-[2.6rem] inline-flex items-center gap-1.5', on ? 'bg-ags-indigo text-white ring-ags-indigo' : 'bg-white text-ags-navy ring-slate-300 hover:ring-ags-indigo');
  return (
    <div className="max-w-3xl mx-auto">
      <h1 className="text-3xl font-bold text-ags-navy mb-6">{t('sh.title')}</h1>
      <Step n={1} title={t('sh.step1')}>
        <div className="grid sm:grid-cols-3 gap-3" role="radiogroup" aria-labelledby="step-1">
          {kinds.map(([k, I]) => {
            const on = d.kind === k;
            return (
              <button key={k} type="button" role="radio" aria-checked={on} onClick={() => choose(k)} className={cx('rounded-2xl p-4 text-start ring-1 transition flex sm:flex-col gap-3 items-start', on ? 'ring-2 ring-ags-indigo bg-ags-indigo-50' : 'ring-slate-200 hover:ring-ags-indigo bg-white')}>
                <span className={cx('w-11 h-11 rounded-xl inline-flex items-center justify-center shrink-0', on ? 'bg-ags-indigo text-white' : 'bg-ags-indigo-50 text-ags-indigo')}><I aria-hidden="true" className="w-5 h-5" /></span>
                <span><span className="block font-bold text-ags-navy">{t(`sh.kind.${k}`)}</span><span className="block text-sm text-ags-slate mt-0.5">{t(`sh.kind.${k}.d`)}</span></span>
              </button>
            );
          })}
        </div>
      </Step>
      {d.kind && (
        <>
          <Step n={2} title={t('sh.step2')}>
            <div className="space-y-4">
              {subjects.length > 1 && (
                <div><label className="label" htmlFor="sh-subj">{t('x.subject')}</label>
                  <select id="sh-subj" className="input" value={d.subject} onChange={(e) => set({ subject: e.target.value, classes: [] })}>{subjects.map((s) => <option key={s} value={s}>{subjName(s, lang)}</option>)}</select></div>
              )}
              <div>
                <label className="label" htmlFor="sh-title">{t('sh.fTitle')}</label>
                <input id="sh-title" className={cx('input text-lg', errors.title && 'input-error')} dir="auto" maxLength={160} value={d.title} placeholder={t('sh.fTitlePh')} onChange={(e) => set({ title: e.target.value })} />
                <Err k="title" />
              </div>
              <div><label className="label" htmlFor="sh-instr">{t('sh.fInstr')}</label><textarea id="sh-instr" className="input min-h-[5.5rem]" dir="auto" maxLength={4000} value={d.instructions} onChange={(e) => set({ instructions: e.target.value, instrTouched: true })} /></div>
              {d.kind === 'written' && <div><label className="label" htmlFor="sh-q">{t('sh.fQuestion')}</label><input id="sh-q" className="input" dir="auto" maxLength={1000} value={d.writtenPrompt} placeholder={t('sh.fQuestionPh')} onChange={(e) => set({ writtenPrompt: e.target.value })} /></div>}
              {d.kind === 'quiz' && (
                <div>
                  <p className="label">{t('sh.questions')}</p>
                  <ol className="space-y-3">
                    {d.questions.map((q, i) => (
                      <li key={q.key} className="rounded-xl ring-1 ring-slate-200 p-4">
                        <div className="flex flex-wrap items-center gap-2 mb-2">
                          <span className="font-bold text-sm text-ags-indigo">{t('q.of', { n: i + 1, total: d.questions.length })}</span>
                          <Segmented size="sm" ariaLabel={t('sh.qType')} value={q.type} onChange={(v) => setQ(q.key, { type: v, correct: v === 'tf' ? true : 0 })} options={[{ value: 'mcq', label: t('sh.qType.mcq') }, { value: 'tf', label: t('sh.qType.tf') }]} />
                          <button type="button" className="btn btn-ghost btn-icon ms-auto text-rose-700" onClick={() => set({ questions: d.questions.filter((x) => x.key !== q.key) })} aria-label={`${t('sh.removeQ')} ${i + 1}`}><Trash2 aria-hidden="true" className="w-4 h-4" /></button>
                        </div>
                        <input className="input font-medium" dir="auto" maxLength={500} value={q.prompt} placeholder={t('sh.qPh')} aria-label={t('q.of', { n: i + 1, total: d.questions.length })} onChange={(e) => setQ(q.key, { prompt: e.target.value })} />
                        {q.type === 'mcq' ? (
                          <div className="mt-2 grid sm:grid-cols-2 gap-2">
                            {q.options.map((o, oi) => (
                              <label key={oi} className={cx('flex items-center gap-2 min-w-0 rounded-xl ring-1 px-2.5 py-1.5', q.correct === oi ? 'ring-emerald-400 bg-emerald-50' : 'ring-slate-200')}>
                                <input type="radio" name={`c_${q.key}`} checked={q.correct === oi} onChange={() => setQ(q.key, { correct: oi })} aria-label={`${t('sh.correct')} — ${t('sh.option', { n: oi + 1 })}`} />
                                <input className="flex-1 min-w-0 w-full bg-transparent outline-none min-h-[2.2rem]" dir="auto" maxLength={200} value={o} placeholder={t('sh.option', { n: oi + 1 })} aria-label={t('sh.option', { n: oi + 1 })} onChange={(e) => setQ(q.key, { options: q.options.map((x, j) => (j === oi ? e.target.value : x)) })} />
                              </label>
                            ))}
                            <p className="hint sm:col-span-2">{t('sh.correctHint')}</p>
                          </div>
                        ) : (
                          <div className="mt-2 flex items-center gap-3"><span className="text-sm text-ags-slate">{t('sh.answerIs')}</span><Segmented size="sm" ariaLabel={t('sh.correct')} value={q.correct ? 't' : 'f'} onChange={(v) => setQ(q.key, { correct: v === 't' })} options={[{ value: 't', label: t('q.true') }, { value: 'f', label: t('q.false') }]} /></div>
                        )}
                      </li>
                    ))}
                  </ol>
                  {d.questions.length < 50 && <button type="button" className="btn btn-secondary mt-3" onClick={() => set({ questions: [...d.questions, newQ('mcq')] })}><Plus aria-hidden="true" className="w-4 h-4" />{t('sh.addQ')}</button>}
                  <Err k="quiz" />
                </div>
              )}
              <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                {d.kind !== 'quiz' && (
                  <label className="flex items-center gap-2 text-sm text-ags-navy">{t('sh.outOf')}
                    <select className="input !w-24 !min-h-[2.4rem]" value={d.outOf} onChange={(e) => set({ outOf: Number(e.target.value) })}>{[5, 10, 20, 30, 50, 100].map((n) => <option key={n} value={n}>{fmt.n(n)}</option>)}</select>
                  </label>
                )}
                {d.kind === 'quiz' && <p className="text-sm text-ags-slate flex items-center gap-2"><CheckCircle2 aria-hidden="true" className="w-4 h-4 text-emerald-600" />{t('sh.autoMarked')}</p>}
              </div>
              {d.kind !== 'quiz' && (
                <div>
                  {d.attachments.length > 0 && (
                    <ul className="mb-2 space-y-2">{d.attachments.map((x) => (
                      <li key={x.id} className="flex items-center gap-3 rounded-xl ring-1 ring-slate-200 p-2.5"><FileText aria-hidden="true" className="w-4 h-4 text-ags-indigo" /><span className="flex-1 truncate text-sm" dir="auto">{x.name}</span>
                        <button type="button" className="btn btn-ghost btn-icon" aria-label={`${t('photo.delete')}: ${x.name}`} onClick={() => set({ attachments: d.attachments.filter((y) => y.id !== x.id) })}><X aria-hidden="true" className="w-4 h-4" /></button></li>))}</ul>
                  )}
                  <label className={cx('btn btn-secondary btn-sm cursor-pointer', uploading && 'opacity-60 pointer-events-none')}>
                    {uploading ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <Upload aria-hidden="true" className="w-4 h-4" />}{t('x.attachWorksheet')}
                    <input type="file" className="sr-only" accept="application/pdf,image/*,.doc,.docx,.ppt,.pptx,.xls,.xlsx" onChange={addWorksheet} />
                  </label>
                  <p className="hint mt-1">{t('x.attachHint')}</p>
                </div>
              )}
            </div>
          </Step>
          <Step n={3} title={t('sh.step3')}>
            <p className="label" id="sh-cls">{t('sh.classes')}</p>
            <div role="group" aria-labelledby="sh-cls" className="flex flex-wrap gap-2">
              {classOptions.map((c) => { const on = d.classes.includes(c); return <button key={c} type="button" aria-pressed={on} onClick={() => set({ classes: on ? d.classes.filter((x) => x !== c) : [...d.classes, c].sort() })} className={pill(on)}>{on ? <Check aria-hidden="true" className="w-4 h-4" /> : <Plus aria-hidden="true" className="w-4 h-4" />}<bdi>{clsLabel(c, lang)}</bdi></button>; })}
            </div>
            <Err k="classes" />
            <p className="label mt-5" id="sh-due">{t('sh.due')}</p>
            <div role="radiogroup" aria-labelledby="sh-due" className="flex flex-wrap gap-2">
              {dueChips.map(([v, k]) => <button key={v} type="button" role="radio" aria-checked={d.due === v} onClick={() => set({ due: v })} className={pill(d.due === v)}>{t(k)}</button>)}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {d.due === 'custom' && <input type="date" className={cx('input !w-auto', errors.due && 'input-error')} aria-label={t('sh.dueDate')} value={d.dueDate} min={toYMD(now)} onChange={(e) => set({ dueDate: e.target.value })} />}
              <input type="time" className="input !w-auto" aria-label={t('sh.dueTime')} value={d.dueTime} onChange={(e) => set({ dueTime: e.target.value })} />
              <span className="text-sm text-ags-slate">{fmt.dateLong(due)} · {fmt.time(due)}</span>
            </div>
            <Err k="due" />
            <div className="mt-5 pt-4 border-t border-slate-100">
              <button type="button" className="text-sm font-medium text-ags-indigo inline-flex items-center gap-1.5 rounded" aria-expanded={d.more} onClick={() => set({ more: !d.more })}>{t('sh.more')}<ChevronDown aria-hidden="true" className={cx('w-4 h-4 transition-transform', d.more && 'rotate-180')} /></button>
              {d.more && (
                <div className="mt-4 space-y-4 ags-fade-up">
                  <Switch checked={d.acceptLate} onChange={(v) => set({ acceptLate: v })} label={t('sh.acceptLate')} hint={t('sh.acceptLate.hint')} />
                  <Switch checked={d.allowRedo} onChange={(v) => set({ allowRedo: v })} label={t('sh.allowRedo')} />
                  <Switch checked={d.sendLater} onChange={(v) => set({ sendLater: v })} label={t('sh.sendLater')} />
                  {d.sendLater && <div className="flex flex-wrap gap-2"><input type="date" className="input !w-auto" aria-label={t('sh.sendLater')} value={d.sendDate} min={toYMD(now)} onChange={(e) => set({ sendDate: e.target.value })} /><input type="time" className="input !w-auto" aria-label={t('sh.sendLater')} value={d.sendTime} onChange={(e) => set({ sendTime: e.target.value })} /></div>}
                </div>
              )}
            </div>
          </Step>
          <div className="flex flex-wrap gap-2 justify-end mt-6">
            <button type="button" className="btn btn-secondary btn-lg" onClick={() => setPreview(true)}><Eye aria-hidden="true" className="w-5 h-5" />{t('sh.preview')}</button>
            <button type="button" className="btn btn-gold btn-lg" onClick={send} disabled={busy || uploading}>{busy ? <Loader2 aria-hidden="true" className="w-5 h-5 animate-spin" /> : <Send aria-hidden="true" className="w-5 h-5 flip-rtl" />}{sendLabel}</button>
          </div>
        </>
      )}
      <Modal open={preview} onClose={() => setPreview(false)} title={t('sh.preview')} icon={Eye} size="lg" footer={<button type="button" className="btn btn-primary" onClick={() => setPreview(false)}>{t('close')}</button>}>
        {preview && <StudentPreview a={a} />}
      </Modal>
    </div>
  );
}


function StudentPreview({ a }) {
  const { t, fmt, lang, now } = useApp();
  const [answers, setAnswers] = useState({});
  return (
    <div>
      <p className="mb-4 rounded-xl bg-ags-gold-50 ring-1 ring-amber-200 px-4 py-3 text-sm text-ags-navy flex gap-2"><Eye aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0" />{t('sh.previewNote')}</p>
      <div className="card p-5 mb-4"><SubjectTag code={a.subject} /><h2 className="text-2xl font-bold text-ags-navy mt-1"><bdi>{a.title}</bdi></h2><p className="text-ags-slate mt-1">{teacherLabel(a.teacher, lang)} · {dueLabel(t, fmt, a.dueAt, now)}</p></div>
      {(a.instructions || a.attachments.length > 0) && <div className="card p-5 mb-4"><h3 className="font-bold text-ags-navy mb-2">{t('a.whatToDo')}</h3><p className="text-ags-navy/90 whitespace-pre-wrap" dir="auto">{a.instructions}</p><Attachments a={a} /></div>}
      <div className="space-y-4">{a.blocks.map((b, i) => <Question key={b.id} a={a} b={b} index={i} total={a.blocks.length} value={answers[b.id]} onChange={(v) => setAnswers((p) => ({ ...p, [b.id]: v }))} preview />)}</div>
    </div>
  );
}

/* ---------- one homework, one class ---------- */
export function ClassView({ id, cls }) {
  const { t, fmt, lang, now, navigate, toast, errMsg } = useApp();
  const { data, error, loading, reload } = useApi(`/api/teacher/assignments/${id}?class=${encodeURIComponent(cls || '')}`);
  if (loading && !data) return <Loading />;
  if (error) return <LoadError error={error} onRetry={reload} />;
  const a = data.assignment; const code = data.classCode;
  const groups = [
    ['toMark', data.rows.filter((r) => toMarkStatus(r.status)), Inbox],
    ['notIn', data.rows.filter((r) => r.status === 'missing' || r.status === 'notYet'), Clock],
    ['marked', data.rows.filter((r) => ['returned', 'revision'].includes(r.status)), CheckCircle2],
  ];
  const first = groups[0][1][0];
  const remind = async () => { try { const res = await post(`/api/teacher/assignments/${a.id}/remind`, { classCode: code }); toast(res.reminded ? t('rem.done', { n: res.reminded }) : t('rem.none'), { kind: 'success' }); } catch (e) { toast(errMsg(e), { kind: 'warn' }); } };
  const remove = async () => { if (!window.confirm(t('x.removeConfirm'))) return; try { await post(`/api/teacher/assignments/${a.id}/archive`); toast(t('x.removed'), { kind: 'info' }); navigate('/'); } catch (e) { toast(errMsg(e), { kind: 'warn' }); } };
  return (
    <div className="max-w-3xl mx-auto">
      <button type="button" onClick={() => navigate('/')} className="btn btn-ghost -ms-3 mb-3"><ArrowLeft aria-hidden="true" className="w-4 h-4 flip-rtl" />{t('tt.home')}</button>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
        <div>
          <SubjectTag code={a.subject} />
          <h1 className="text-2xl sm:text-3xl font-bold text-ags-navy mt-1"><bdi>{a.title}</bdi></h1>
          <p className="text-ags-slate mt-1"><bdi>{clsLabel(code, lang, true)}</bdi> · {a.dueAt > now ? dueLabel(t, fmt, a.dueAt, now) : t('card.wasDue', { day: fmt.date(a.dueAt) })}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {groups[1][1].length > 0 && <button type="button" className="btn btn-secondary" onClick={remind}><Bell aria-hidden="true" className="w-4 h-4" />{t('cv.remindAll', { n: groups[1][1].length })}</button>}
          {first && <button type="button" className="btn btn-primary" onClick={() => navigate(`/mark/${a.id}/${first.student.id}`)}><PenLine aria-hidden="true" className="w-4 h-4" />{t('th.startMarking')}</button>}
        </div>
      </div>
      {a.classes.length > 1 && <div className="mb-4 scroll-x"><Segmented ariaLabel={t('sh.classes')} value={code} onChange={(v) => navigate(`/class/${a.id}/${v}`)} options={a.classes.map((c) => ({ value: c, label: clsLabel(c, lang) }))} /></div>}
      {!data.rows.length && <div className="card"><EmptyState icon={Users} title={t('x.noStudents')} /></div>}
      {groups.map(([k, list, I]) => list.length > 0 && (
        <section key={k} className="card p-5 mb-4" aria-labelledby={`cv-${k}`}>
          <h2 id={`cv-${k}`} className="sr-only">{t(`cv.${k}`)}</h2>
          <H2 icon={I} count={list.length} tone={k === 'notIn' ? 'text-amber-700' : k === 'marked' ? 'text-emerald-700' : undefined}>{t(`cv.${k}`)}</H2>
          <ul className="divide-y divide-slate-100">
            {list.map((r) => (
              <li key={r.student.id} className="py-2.5 flex items-center gap-3">
                <Avatar name={r.student.nameEn} size="sm" />
                <span className="flex-1 min-w-0"><bdi className="font-medium text-ags-navy">{personName(r.student, lang)}</bdi>{r.late && HANDED_IN.includes(r.status) && <span className="ms-2 text-xs text-amber-800">{t('st.late')}</span>}</span>
                {k === 'marked' && typeof r.mark === 'number' && <span className="text-sm font-bold tabular text-ags-navy">{fmt.score(r.mark, a.points)}</span>}
                {k === 'notIn' ? <StatusChip status={r.status} size="sm" />
                  : <button type="button" className={cx('btn btn-sm', k === 'toMark' ? 'btn-primary' : 'btn-secondary')} onClick={() => navigate(`/mark/${a.id}/${r.student.id}`)}>{k === 'toMark' ? t('cv.mark') : t('cv.view')}</button>}
              </li>
            ))}
          </ul>
        </section>
      ))}
      <div className="mt-6 text-end"><button type="button" className="btn btn-ghost btn-sm text-rose-700" onClick={remove}><Trash2 aria-hidden="true" className="w-4 h-4" />{t('x.removeHomework')}</button></div>
    </div>
  );
}

/* ---------- marking one student's work ---------- */
const QUICK = ['qc.working', 'qc.signs', 'qc.improve', 'qc.simplify'];

export function MarkView({ id, sid }) {
  const { data, error, loading, reload } = useApi(`/api/teacher/assignments/${id}/students/${sid}`);
  if (loading && !data) return <Loading />;
  if (error) return <LoadError error={error} onRetry={reload} />;
  return <MarkForm data={data} />;
}

function MarkForm({ data }) {
  const { t, fmt, lang, now, navigate, toast, errMsg } = useApp();
  const { assignment: a, student: stu, submission: sub, classCode: code, queue } = data;
  const auto = sub ? autoScore(a, sub.answers) : { score: 0, max: 0, count: 0 };
  const [mark, setMark] = useState(() => (typeof sub?.mark === 'number' ? sub.mark : auto.count && auto.max === a.points ? auto.score : null));
  const [comment, setComment] = useState(sub?.comment || '');
  const [anns, setAnns] = useState(() => JSON.parse(JSON.stringify(sub?.annotations || {})));
  const [tool, setTool] = useState('tick');
  const [pageIdx, setPageIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const has = !!sub;
  const pages = has ? a.blocks.filter((b) => b.type === 'paper').flatMap((b) => sub.answers[b.id] || []) : [];
  const page = pages[clamp(pageIdx, 0, Math.max(0, pages.length - 1))];
  const others = a.blocks.filter((b) => b.type !== 'paper');
  const first = firstName(stu, lang);
  const left = queue.filter((x) => x !== stu.id).length + (data.status === 'submitted' || data.status === 'late' ? 1 : 0);
  const send = async (status) => {
    if (mark == null) return;
    setBusy(true);
    try {
      const res = await post(`/api/teacher/assignments/${a.id}/students/${stu.id}/mark`, { mark, comment: comment.trim(), annotations: anns, status });
      toast(t(status === 'revision' ? 'mk.sentRedo' : 'mk.sentOk', { name: first }), { kind: 'success' });
      navigate(res.next ? `/mark/${a.id}/${res.next}` : `/class/${a.id}/${res.classCode}`);
    } catch (e) { toast(errMsg(e), { kind: 'warn' }); setBusy(false); }
  };
  const tools = [['tick', Check, 'mk.tick'], ['cross', X, 'mk.cross'], ['pen', PenLine, 'mk.pen']];
  const range = a.points <= 20 ? Array.from({ length: a.points + 1 }, (_, i) => i) : null;
  return (
    <div className="max-w-6xl mx-auto">
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <button type="button" onClick={() => navigate(`/class/${a.id}/${code}`)} className="btn btn-ghost -ms-3"><ArrowLeft aria-hidden="true" className="w-4 h-4 flip-rtl" /><bdi>{a.title}</bdi> · <bdi>{clsLabel(code, lang)}</bdi></button>
        <span className="ms-auto text-sm text-ags-slate">{left ? t('mk.left', { n: left }) : t('mk.noneLeft')}</span>
      </div>
      <div className="flex flex-wrap items-center gap-3 mb-5">
        <Avatar name={stu.nameEn} size="lg" />
        <h1 className="text-2xl font-bold text-ags-navy flex-1"><bdi>{personName(stu, lang)}</bdi></h1>
        {has && <span className="text-sm text-ags-slate">{t('mk.handedIn', { when: agoLabel(t, sub.submittedAt, now) })}{sub.late && <span className="text-amber-800"> · {t('late.days', { n: lateDays(a.dueAt, sub.submittedAt) })}</span>}</span>}
      </div>
      {!has ? (
        <div className="card"><EmptyState icon={Clock} title={t('mk.notIn', { name: first })} /></div>
      ) : (
        <div className="grid lg:grid-cols-[minmax(0,1fr)_22rem] gap-5 items-start">
          <div className="space-y-5 min-w-0">
            {pages.length > 0 && (
              <section className="card p-4 sm:p-5" aria-label={t('mk.work')}>
                <div className="flex flex-wrap items-center gap-2 mb-3" role="toolbar" aria-label={t('mk.tools')}>
                  {tools.map(([k, I, label]) => <button key={k} type="button" aria-pressed={tool === k} onClick={() => setTool(k)} className={cx('btn', tool === k ? 'btn-primary' : 'btn-secondary')}><I aria-hidden="true" className="w-4 h-4" />{t(label)}</button>)}
                  <button type="button" className="btn btn-ghost" onClick={() => page && setAnns((m) => ({ ...m, [page.id]: (m[page.id] || []).slice(0, -1) }))} disabled={!(anns[page?.id] || []).length}><Undo2 aria-hidden="true" className="w-4 h-4" />{t('mk.undo')}</button>
                  {pages.length > 1 && <span className="ms-auto"><Segmented size="sm" ariaLabel={t('mk.work')} value={pageIdx} onChange={setPageIdx} options={pages.map((p, i) => ({ value: i, label: t('photo.page', { n: i + 1 }) }))} /></span>}
                </div>
                <p className="hint mb-3">{t('mk.hint')}</p>
                {page && <div className="max-w-xl mx-auto"><AnnotatedPage src={fileUrl(page.id)} annotations={anns[page.id] || []} editable tool={tool} onAdd={(an) => setAnns((m) => ({ ...m, [page.id]: [...(m[page.id] || []), an] }))} alt={t('photo.page', { n: pageIdx + 1 })} /></div>}
              </section>
            )}
            {others.length > 0 && (
              <section className="card p-4 sm:p-5" aria-label={t('mk.answers')}>
                {auto.count > 0 && <p className="mb-3 rounded-xl bg-emerald-50 ring-1 ring-emerald-200 p-3 text-sm text-emerald-950 flex items-center gap-2"><ListChecks aria-hidden="true" className="w-4 h-4" />{t('mk.auto', { score: fmt.score(auto.score, auto.max) })}</p>}
                <ol className="space-y-3">
                  {others.map((b) => {
                    const v = sub.answers[b.id]; const pts = isAuto(b) ? scoreBlock(b, v) : null;
                    let ans = '—';
                    if (b.type === 'mcq' && v != null) ans = b.options[v];
                    else if (b.type === 'tf' && v != null) ans = v ? t('q.true') : t('q.false');
                    else if (b.type === 'checkbox' && v) ans = v.map((i) => b.options[i]).join(' · ');
                    else if (b.type === 'match' && v) ans = b.pairs.map((p, i) => `${p.left} → ${b.pairs[v[i]]?.right ?? '—'}`).join(' · ');
                    else if (b.type !== 'file' && v) ans = String(v);
                    return (
                      <li key={b.id} className="rounded-xl ring-1 ring-slate-200 p-3.5">
                        <div className="flex items-start gap-2">
                          <p className="font-medium text-ags-navy flex-1" dir={a.lang === 'ar' ? 'rtl' : 'ltr'}>{b.prompt}</p>
                          {pts != null && <span className={cx('text-xs font-bold rounded-full px-2 py-0.5 ring-1 inline-flex items-center gap-1', pts >= b.points ? 'bg-emerald-50 text-emerald-800 ring-emerald-200' : 'bg-rose-50 text-rose-800 ring-rose-200')}>{pts >= b.points ? <Check aria-hidden="true" className="w-3 h-3" /> : <X aria-hidden="true" className="w-3 h-3" />}{pts >= b.points ? t('fb.correct') : t('fb.wrong')}</span>}
                        </div>
                        {b.type === 'file' ? (
                          <ul className="mt-2 space-y-1">{(v || []).map((f) => <li key={f.id}><a className="text-sm text-ags-indigo underline underline-offset-2" href={fileUrl(f.id)} target="_blank" rel="noopener noreferrer" dir="auto">{f.name}</a></li>)}</ul>
                        ) : <p className="mt-1.5 text-sm text-ags-navy/90 whitespace-pre-wrap" dir="auto">{ans}</p>}
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}
          </div>
          <aside className="card p-5 space-y-5 lg:sticky lg:top-24" aria-label={t('mk.panel')}>
            <div>
              <p className="label" id="mk-mark">{t('mk.mark', { n: a.points })}</p>
              {range ? (
                <div role="radiogroup" aria-labelledby="mk-mark" className="flex flex-wrap gap-1.5">
                  {range.map((v) => <button key={v} type="button" role="radio" aria-checked={mark === v} onClick={() => setMark(v)} className={cx('min-w-[2.6rem] h-11 rounded-xl text-base font-bold tabular ring-1 transition-colors', mark === v ? 'bg-ags-indigo text-white ring-ags-indigo' : 'bg-white text-ags-navy ring-slate-300 hover:ring-ags-indigo')}>{fmt.n(v)}</button>)}
                </div>
              ) : <input type="number" min={0} max={a.points} className="input !w-28 text-lg font-bold" aria-labelledby="mk-mark" value={mark ?? ''} onChange={(e) => setMark(e.target.value === '' ? null : clamp(Number(e.target.value), 0, a.points))} />}
            </div>
            <div>
              <label htmlFor="mk-c" className="label">{t('mk.comment')}</label>
              <textarea id="mk-c" className="input min-h-[6rem]" dir="auto" maxLength={3000} value={comment} placeholder={t('mk.commentPh')} onChange={(e) => setComment(e.target.value)} />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {QUICK.map((k) => <button key={k} type="button" onClick={() => setComment((c) => (c.trim() ? `${c.trim()} ${t(k)}.` : `${t(k)}.`))} className="rounded-full px-3 py-1 text-sm ring-1 ring-slate-300 bg-white hover:ring-ags-indigo hover:bg-ags-indigo-50 text-ags-navy min-h-[2.25rem]">+ {t(k)}</button>)}
              </div>
            </div>
            {(sub.status === 'returned' || sub.status === 'revision') && sub.returnedAt && <p role="status" className="rounded-xl bg-emerald-50 ring-1 ring-emerald-200 p-3 text-sm text-emerald-950 flex gap-2"><CheckCircle2 aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0" />{t('mk.sent', { when: agoLabel(t, sub.returnedAt, now) })}</p>}
            <div className="grid gap-2">
              <button type="button" className="btn btn-primary btn-lg" disabled={mark == null || busy} onClick={() => send('returned')}>{busy ? <Loader2 aria-hidden="true" className="w-5 h-5 animate-spin" /> : <Send aria-hidden="true" className="w-5 h-5 flip-rtl" />}{t('mk.send', { name: first })}</button>
              {mark == null && <p className="hint text-center">{t('mk.pick')}</p>}
              {a.allowResubmit && <button type="button" className="btn btn-secondary" disabled={mark == null || busy} onClick={() => send('revision')}><RotateCcw aria-hidden="true" className="w-4 h-4" />{t('mk.redo')}</button>}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

/* ---------- progress for one class ---------- */
export function Progress({ cls }) {
  const { t, fmt, lang, navigate } = useApp();
  const { data, error, loading, reload } = useApi(`/api/teacher/progress${cls ? `?class=${encodeURIComponent(cls)}` : ''}`);
  if (loading && !data) return <Loading />;
  if (error) return <LoadError error={error} onRetry={reload} />;
  const latest = [...data.list].reverse()[0];
  return (
    <div className="max-w-4xl mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
        <div><h1 className="text-3xl font-bold text-ags-navy">{t('pg.title')}</h1><p className="text-ags-slate mt-1">{t('x.pgSub')}</p></div>
        {data.classes.length > 0 && <Segmented ariaLabel={t('pg.class')} value={data.classCode} onChange={(v) => navigate(`/progress/${v}`)} options={data.classes.map((c) => ({ value: c, label: clsLabel(c, lang) }))} />}
      </div>
      <section className="card p-5 sm:p-6 mb-5" aria-labelledby="pg-h1">
        <h2 id="pg-h1" className="text-lg font-bold text-ags-navy">{t('pg.handedIn')}</h2>
        <p className="hint mb-4">{t('pg.handedIn.hint')}</p>
        {!data.list.length && <EmptyState icon={BarChart3} title={t('x.noHomeworkYet')} />}
        <ul className="space-y-3">
          {data.list.map((x) => {
            const open = x.dueAt > Date.now();
            return (
              <li key={x.id} className="grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,14rem)_1fr_auto] items-center gap-x-3 gap-y-1">
                <a href={`#/class/${x.id}/${data.classCode}`} className="text-sm text-ags-navy truncate hover:underline"><bdi>{x.title}</bdi>{open && <span className="ms-1.5 text-[0.68rem] font-bold text-ags-indigo bg-ags-indigo-50 rounded px-1.5">{t('pg.open')}</span>}</a>
                <span className="col-span-2 sm:col-span-1 order-3 sm:order-none h-4 bg-slate-100 rounded-e overflow-hidden"><Bar value={x.stats.rate} open={open} /></span>
                <span className="text-sm tabular text-ags-navy text-end whitespace-nowrap"><b>{fmt.pct(x.stats.rate)}</b> <span className="text-ags-slate">· {t('th.handedIn', { n: x.stats.handedIn, total: x.stats.total })}</span></span>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="card p-5 sm:p-6" aria-labelledby="pg-h2">
        <h2 id="pg-h2" className="text-lg font-bold text-ags-navy">{t('pg.help')}</h2>
        <p className="hint mb-4">{t('pg.help.hint')}</p>
        {data.help.length ? (
          <ul className="divide-y divide-slate-100">
            {data.help.map(({ student, missing, avg }) => (
              <li key={student.id} className="py-3 flex flex-wrap items-center gap-3">
                <Avatar name={student.nameEn} size="sm" />
                <span className="flex-1 min-w-[10rem]"><bdi className="block font-medium text-ags-navy">{personName(student, lang)}</bdi>
                  <span className="block text-sm text-ags-slate">{[missing >= 1 && t('pg.missed', { n: missing }), avg != null && avg < 0.5 && t('pg.lowAvg', { pct: fmt.pct(avg) })].filter(Boolean).join(' · ')}</span></span>
                {latest && <a className="btn btn-secondary btn-sm" href={`#/class/${latest.id}/${data.classCode}`}><Users aria-hidden="true" className="w-4 h-4" />{t('th.seeClass')}</a>}
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={CheckCircle2} title={t('pg.noHelp')} />}
      </section>
      <p className="mt-4 text-sm text-ags-slate flex items-center gap-2"><Lock aria-hidden="true" className="w-4 h-4" />{t('pg.privacy')}</p>
    </div>
  );
}
