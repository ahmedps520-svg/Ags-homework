// Student screens: one homework list, and a homework page with photos, answers, hand-in and feedback.
import React, { useState, useEffect, useRef } from 'react';
import {
  AlarmClock, AlertCircle, ArrowLeft, ArrowRight, Bell, Camera, Check, CheckCheck, CheckCircle2, ChevronDown, Clock, FileText,
  Info, ListChecks, Loader2, MessageSquareText, RotateCcw, RotateCw, Send, Star, Trash2, Upload, X,
} from 'lucide-react';
import { SUBJECTS } from '../subjects.js';
import { cx, startOfDay, dueLabel, agoLabel } from '../i18n.js';
import { DAY, studentState, canSubmit, isAuto, isAnswered, scoreBlock, lateDays } from '../../shared/domain.js';
import { useApp, Hero, StatusChip, SubjectTag, SubjectBadge, SubjectArt, EmptyState, ViewSkeleton, SuccessCheck, teacherLabel, teacherShort, firstName } from '../ui.jsx';
import { AnnotatedPage, downscaleImage, rotateImage } from '../annotate.jsx';
import { useApi, post, put, del, uploadFile, fileUrl, dataUrlToBlob } from '../api.js';

export function LoadError({ error, onRetry }) {
  const { t, errMsg } = useApp();
  return <div className="card max-w-3xl mx-auto"><EmptyState icon={AlertCircle} title={errMsg(error)} action={onRetry && <button type="button" className="btn btn-secondary" onClick={() => onRetry()}>{t('x.retry')}</button>} /></div>;
}

function H2({ icon: I, children, count, tone }) {
  const { fmt } = useApp();
  return (
    <h2 className="text-lg font-bold text-ags-navy flex items-center gap-2.5 mb-3">
      {I && <I aria-hidden="true" className={cx('w-5 h-5', tone || 'text-ags-indigo')} />}{children}
      {count != null && <span className="text-xs font-bold tabular bg-ags-indigo-50 text-ags-indigo rounded-full px-2 py-0.5">{fmt.n(count)}</span>}
    </h2>
  );
}

function lateText(t, fmt, a, now) {
  const was = t('card.wasDue', { day: fmt.weekday(a.dueAt) });
  return `${was} · ${canSubmit(a, now) ? t('card.lateAny') : t('card.askTeacher')}`;
}

function HomeworkCard({ a, sub, st }) {
  const { t, fmt, lang, stage, now, navigate } = useApp();
  const subj = SUBJECTS[a.subject] || SUBJECTS.math;
  const late = st === 'overdue' || st === 'closed';
  const ret = st === 'returned' || st === 'revision';
  const done = st === 'submitted' || st === 'submittedLate';
  const isNew = st === 'notStarted' && now - a.publishAt < DAY;
  const action = { notStarted: 'act.start', draft: sub?.resubmitting ? 'act.redo' : 'act.continue', overdue: 'act.late', closed: 'act.open', returned: 'act.feedback', revision: 'act.redo', submitted: 'act.view', submittedLate: 'act.view' }[st];
  const primary = ['notStarted', 'draft', 'overdue', 'revision'].includes(st);
  const when = late ? lateText(t, fmt, a, now)
    : ret ? t('card.returned', { when: agoLabel(t, sub.returnedAt, now) })
      : done ? t('card.handedIn', { when: agoLabel(t, sub.submittedAt, now) })
        : stage === 'early' ? (Math.round((startOfDay(a.dueAt) - startOfDay(now)) / DAY) === 1 ? t('due.early.tomorrow') : fmt.weekday(a.dueAt)) : dueLabel(t, fmt, a.dueAt, now);
  const big = stage === 'early'; const compact = stage === 'senior';
  return (
    <button type="button" onClick={() => navigate(`/hw/${a.id}`)}
      className={cx('card lift group w-full text-start flex items-center gap-4 relative overflow-hidden', big ? 'p-5 min-h-[7rem]' : compact ? 'px-4 py-3' : 'p-4', late && 'ring-1 ring-amber-300')}>
      <span aria-hidden="true" className="absolute inset-y-0 start-0 w-1.5" style={{ background: subj.color }} />
      {big ? <SubjectArt code={a.subject} /> : !compact && <SubjectBadge code={a.subject} />}
      <span className="flex-1 min-w-0">
        <SubjectTag code={a.subject} />
        <span className={cx('block font-bold text-ags-navy leading-snug mt-0.5', big ? 'text-xl' : compact ? 'text-base' : 'text-[1.08rem]')}>
          <bdi>{a.title}</bdi>{isNew && <span className="ms-2 align-middle text-[0.68rem] font-bold rounded-full bg-ags-gold text-ags-navy px-2 py-0.5">{t('card.new')}</span>}
        </span>
        <span className={cx('mt-1 flex items-center gap-1.5', big ? 'text-base' : 'text-sm', late ? 'text-amber-900' : 'text-ags-slate')}>
          {late ? <AlarmClock aria-hidden="true" className="w-4 h-4 shrink-0" /> : ret ? <MessageSquareText aria-hidden="true" className="w-4 h-4 shrink-0" /> : <Clock aria-hidden="true" className="w-4 h-4 shrink-0" />}
          <span>{when}{!compact && a.teacher ? '' : ''}</span>
        </span>
        {!ret && !compact && <span className="block text-xs text-ags-slate mt-0.5">{teacherLabel(a.teacher, lang)}</span>}
        {ret && sub.comment && !compact && <span className="mt-1.5 block text-sm text-ags-navy/90 line-clamp-1"><bdi>“{sub.comment}”</bdi></span>}
      </span>
      <span className="flex flex-col items-end gap-2 shrink-0">
        {ret && typeof sub.mark === 'number' && <span className="rounded-lg bg-emerald-50 text-emerald-900 ring-1 ring-emerald-200 px-2.5 py-1 font-bold tabular">{fmt.score(sub.mark, a.points)}</span>}
        {(late || st === 'revision' || done) && <StatusChip status={st} size="sm" />}
        <span className={cx('btn pointer-events-none', primary ? 'btn-primary' : 'btn-secondary', big ? 'btn-lg' : 'btn-sm')}>{t(action)}<ArrowRight aria-hidden="true" className="w-4 h-4 flip-rtl" /></span>
      </span>
    </button>
  );
}

export function StudentHome() {
  const { t, fmt, lang, stage, me, now, navigate, toast, errMsg } = useApp();
  const { data, error, loading, reload } = useApi('/api/student/home');
  const [showDone, setShowDone] = useState(false);
  if (loading && !data) return <div className="max-w-3xl mx-auto"><ViewSkeleton /></div>;
  if (error) return <LoadError error={error} onRetry={reload} />;
  const items = data.items.map((x) => ({ a: x.assignment, sub: x.submission, st: studentState(x.assignment, x.submission, now) }));
  const upcoming = items.filter((x) => ['notStarted', 'draft'].includes(x.st) && (x.a.dueAt >= now || x.sub?.resubmitting)).sort((p, q) => p.a.dueAt - q.a.dueAt || q.a.publishAt - p.a.publishAt);
  const late = items.filter((x) => x.st === 'overdue' || (x.st === 'closed' && now - x.a.dueAt < 7 * DAY)).sort((p, q) => p.a.dueAt - q.a.dueAt);
  const feedback = items.filter((x) => x.st === 'revision' || (x.st === 'returned' && now - (x.sub.returnedAt || 0) < 7 * DAY)).sort((p, q) => (q.sub.returnedAt || 0) - (p.sub.returnedAt || 0));
  const done = items.filter((x) => ['submitted', 'submittedLate'].includes(x.st) || (x.st === 'returned' && !feedback.includes(x))).sort((p, q) => (q.sub.submittedAt || 0) - (p.sub.submittedAt || 0));
  const todoCount = upcoming.length + late.filter((x) => x.st === 'overdue').length;
  const next = upcoming[0] || late.find((x) => x.st === 'overdue');
  const hour = new Date(now).getHours();
  const name = firstName(me.user, lang);
  const greet = stage === 'early' ? t('greet.early', { name }) : t(hour < 12 ? 'greet.morning' : hour < 17 ? 'greet.afternoon' : 'greet.evening', { name });
  const summary = todoCount ? t.s('home.summary', stage, { n: todoCount }) : t.s('home.allDone', stage);
  const dismiss = async (id) => { try { await post(`/api/student/notices/${id}/dismiss`); reload(true); } catch (e) { toast(errMsg(e), { kind: 'warn' }); } };
  const List = ({ xs }) => <div className={cx('grid gap-3', stage === 'early' && 'gap-4')}>{xs.map((x, i) => <div key={x.a.id} className="ags-rise" style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}><HomeworkCard {...x} /></div>)}</div>;
  return (
    <div className={cx('max-w-3xl mx-auto', stage === 'early' && 'stage-early')}>
      <Hero>
        <p className="text-sm text-white/75">{fmt.dateLong(now)} <span aria-hidden="true">·</span> {fmt.hijri(now)}</p>
        <h1 className={cx('font-bold mt-1 leading-tight', stage === 'early' ? 'text-4xl' : 'text-3xl sm:text-[2.15rem]')}>{greet}</h1>
        <p className={cx('mt-3 text-white/90 flex items-center gap-2', stage === 'early' ? 'text-xl' : 'text-lg')}>
          {todoCount ? <ListChecks aria-hidden="true" className="w-5 h-5 text-ags-gold shrink-0" /> : <Star aria-hidden="true" className="w-5 h-5 text-ags-gold fill-current shrink-0" />}{summary}
        </p>
        {next && <button type="button" onClick={() => navigate(`/hw/${next.a.id}`)} className={cx('btn btn-gold mt-5 shadow-lg', stage === 'early' && 'btn-lg')}>{t('home.startWith', { title: next.a.title })}<ArrowRight aria-hidden="true" className="w-4 h-4 flip-rtl" /></button>}
      </Hero>

      {data.notices.map((n) => (
        <div key={n.id} className="card p-4 mb-5 flex flex-wrap items-center gap-3 border-s-4 border-ags-gold">
          <Bell aria-hidden="true" className="w-5 h-5 text-ags-indigo" />
          <p className="flex-1 text-sm text-ags-navy min-w-[12rem]">{t('reminder.text', { teacher: teacherLabel(n.from, lang), title: `⁨${n.title}⁩` })}</p>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => navigate(`/hw/${n.assignmentId}`)}>{t('act.open')}</button>
          <button type="button" className="btn btn-ghost btn-icon" aria-label={t('dismiss')} onClick={() => dismiss(n.id)}><X aria-hidden="true" className="w-4 h-4" /></button>
        </div>
      ))}

      <section aria-labelledby="todo-h">
        <h2 id="todo-h" className="sr-only">{t('home.todo')}</h2>
        <H2 icon={ListChecks} count={upcoming.length}>{t.s('home.todo', stage)}</H2>
        {upcoming.length ? <List xs={upcoming} /> : <div className="card"><EmptyState icon={CheckCircle2} title={t.s('home.nothing', stage)} /></div>}
      </section>
      {late.length > 0 && (
        <section className="mt-8 rounded-2xl bg-amber-50/70 ring-1 ring-amber-200 p-3 sm:p-4" aria-labelledby="late-h">
          <h2 id="late-h" className="text-lg font-bold text-amber-950 flex items-center gap-2.5"><AlarmClock aria-hidden="true" className="w-5 h-5 text-amber-700" />{t('home.late')}</h2>
          <p className="text-sm text-amber-900 mt-0.5 mb-3">{t('home.late.hint')}</p>
          <List xs={late} />
        </section>
      )}
      <section className="mt-10" aria-labelledby="fb-h">
        <h2 id="fb-h" className="sr-only">{t('home.feedback')}</h2>
        <H2 icon={MessageSquareText} tone="text-emerald-700" count={feedback.length}>{t.s('home.feedback', stage)}</H2>
        {feedback.length ? <List xs={feedback} /> : <div className="card"><EmptyState icon={MessageSquareText} title={t('home.noFeedback')} /></div>}
      </section>
      {done.length > 0 && (
        <section className="mt-10">
          <button type="button" className="btn btn-ghost -ms-3" aria-expanded={showDone} aria-controls="done-list" onClick={() => setShowDone((v) => !v)}>
            <CheckCheck aria-hidden="true" className="w-5 h-5" />{showDone ? t('home.hideDone') : t('home.showDone', { n: done.length })}<ChevronDown aria-hidden="true" className={cx('w-4 h-4 transition-transform', showDone && 'rotate-180')} />
          </button>
          <div id="done-list" hidden={!showDone} className="mt-3">{showDone && <List xs={done} />}</div>
        </section>
      )}
    </div>
  );
}

/* ---------- photos of written work: taken or uploaded, stored privately ---------- */
function PhotoPages({ assignmentId, pages, onChange, editable, preview }) {
  const { t, stage, toast, errMsg } = useApp();
  const [busy, setBusy] = useState(0);
  const camRef = useRef(null); const galRef = useRef(null);
  const latest = useRef(pages); latest.current = pages;
  const big = stage === 'early';
  const onFiles = async (e) => {
    const files = [...(e.target.files || [])]; e.target.value = '';
    for (const f of files) {
      if (!f.type.startsWith('image/')) { toast(t('photo.notImage'), { kind: 'warn' }); continue; }
      setBusy((n) => n + 1);
      const url = URL.createObjectURL(f);
      try {
        const small = await downscaleImage(url, 1600);
        const up = await uploadFile(await dataUrlToBlob(small.src), 'page', assignmentId, `${(f.name || 'page').replace(/\.[^.]+$/, '')}.jpg`);
        onChange([...latest.current, { id: up.id, name: up.name }]);
      } catch (err) { toast(err?.code ? errMsg(err) : t('photo.err'), { kind: 'warn' }); }
      finally { URL.revokeObjectURL(url); setBusy((n) => n - 1); }
    }
  };
  const rotate = async (i) => {
    const p = latest.current[i]; setBusy((n) => n + 1);
    try {
      const up = await uploadFile(await dataUrlToBlob(await rotateImage(fileUrl(p.id))), 'page', assignmentId, p.name);
      onChange(latest.current.map((x, j) => (j === i ? { id: up.id, name: up.name } : x)));
      del(fileUrl(p.id)).catch(() => {});
    } catch (err) { toast(err?.code ? errMsg(err) : t('photo.err'), { kind: 'warn' }); }
    setBusy((n) => n - 1);
  };
  const remove = (i) => {
    const p = latest.current[i];
    onChange(latest.current.filter((_, j) => j !== i));
    del(fileUrl(p.id)).catch(() => {});
    toast(t('photo.deleted'), { kind: 'info' });
  };
  return (
    <div>
      {editable && (
        <>
          <input ref={camRef} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onFiles} />
          <input ref={galRef} type="file" accept="image/*" multiple className="sr-only" tabIndex={-1} aria-hidden="true" onChange={onFiles} />
          <div className="grid sm:grid-cols-2 gap-3">
            <button type="button" disabled={preview} onClick={() => camRef.current?.click()} className={cx('btn btn-gold btn-lg w-full', big && 'min-h-[4.5rem] text-xl')}><Camera aria-hidden="true" className="w-6 h-6" />{t('photo.take')}</button>
            <button type="button" disabled={preview} onClick={() => galRef.current?.click()} className={cx('btn btn-secondary btn-lg w-full', big && 'min-h-[4.5rem] text-xl')}><Upload aria-hidden="true" className="w-5 h-5" />{t('photo.upload')}</button>
          </div>
          <p className="mt-2.5 text-sm text-ags-slate">{t('photo.tip')}</p>
        </>
      )}
      {busy > 0 && <p role="status" className="mt-3 text-sm text-ags-slate inline-flex items-center gap-2"><Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />{t('x.uploading')}</p>}
      {pages.length > 0 && (
        <ol className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-3" aria-label={t('photo.count', { n: pages.length })}>
          {pages.map((p, i) => (
            <li key={p.id} className="relative ags-pop">
              <img src={fileUrl(p.id)} alt={t('photo.page', { n: i + 1 })} className="w-full aspect-[3/4] object-cover rounded-xl ring-1 ring-slate-200 bg-white" />
              <span className="absolute top-2 start-2 text-xs font-bold bg-ags-navy text-white rounded-md px-2 py-0.5">{t('photo.page', { n: i + 1 })}</span>
              {editable && (
                <span className="absolute bottom-2 inset-x-2 flex justify-center gap-2">
                  <button type="button" onClick={() => rotate(i)} disabled={busy > 0} className="btn btn-sm bg-white/95 text-ags-navy shadow ring-1 ring-slate-200" aria-label={`${t('photo.rotate')} — ${t('photo.page', { n: i + 1 })}`}><RotateCw aria-hidden="true" className="w-4 h-4" /><span className="hidden sm:inline">{t('photo.rotate')}</span></button>
                  <button type="button" onClick={() => remove(i)} disabled={busy > 0} className="btn btn-sm bg-white/95 text-rose-700 shadow ring-1 ring-slate-200" aria-label={`${t('photo.delete')} — ${t('photo.page', { n: i + 1 })}`}><Trash2 aria-hidden="true" className="w-4 h-4" /></button>
                </span>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

const MATCH_ORDER = (b) => b.pairs.map((_, i) => i).sort((x, y) => ((x * 7 + b.id.length) % b.pairs.length) - ((y * 7 + b.id.length) % b.pairs.length));

/** One question: the prompt and the answer, nothing else. */
export function Question({ a, b, index, total, value, onChange, readOnly, showResults, highlight, preview }) {
  const { t, stage, toast, errMsg } = useApp();
  const cdir = a.lang === 'ar' ? 'rtl' : 'ltr';
  const big = stage === 'early';
  const name = `q_${b.id}`;
  const ok = showResults && isAuto(b) && 'correct' in b ? scoreBlock(b, value) >= b.points : null;
  const opt = (on, good, bad) => cx('flex items-center gap-3 rounded-xl px-4 py-3 transition-colors', big && 'py-4 text-lg',
    good ? 'ring-1 ring-emerald-300 bg-emerald-50' : bad ? 'ring-1 ring-rose-300 bg-rose-50' : on ? 'ring-2 ring-ags-indigo bg-ags-indigo-50' : 'ring-1 ring-slate-200 bg-white', !readOnly && 'cursor-pointer hover:ring-ags-indigo');
  let body = null;
  if (b.type === 'paper') body = <PhotoPages assignmentId={a.id} pages={Array.isArray(value) ? value : []} onChange={onChange} editable={!readOnly} preview={preview} />;
  else if (b.type === 'mcq' || b.type === 'tf') {
    const opts = b.type === 'tf' ? [{ v: true, l: t('q.true') }, { v: false, l: t('q.false') }] : b.options.map((o, i) => ({ v: i, l: o }));
    body = (
      <div className={cx('grid gap-2', b.type === 'tf' && 'grid-cols-2')} role="radiogroup" aria-labelledby={`${name}_p`}>
        {opts.map((o) => {
          const on = value === o.v; const good = showResults && 'correct' in b && o.v === b.correct; const bad = showResults && on && 'correct' in b && !good;
          return (
            <label key={String(o.v)} className={opt(on, good, bad)}>
              <input type="radio" name={name} checked={on} disabled={readOnly} onChange={() => onChange(o.v)} />
              <span className="flex-1" dir={b.type === 'tf' ? undefined : cdir}>{o.l}</span>
              {good && <CheckCircle2 aria-label={t('fb.correctAnswer')} className="w-5 h-5 text-emerald-600" />}
              {bad && <X aria-label={t('fb.yourAnswer')} className="w-5 h-5 text-rose-600" />}
            </label>
          );
        })}
      </div>
    );
  } else if (b.type === 'checkbox') {
    const cur = Array.isArray(value) ? value : [];
    body = <div className="grid gap-2">{b.options.map((o, i) => { const on = cur.includes(i); return <label key={i} className={opt(on, false, false)}><input type="checkbox" checked={on} disabled={readOnly} onChange={() => onChange(on ? cur.filter((x) => x !== i) : [...cur, i])} /><span className="flex-1" dir={cdir}>{o}</span></label>; })}</div>;
  } else if (b.type === 'short') {
    body = <input className={cx('input', big && 'text-lg')} dir="auto" value={value || ''} readOnly={readOnly} placeholder={readOnly ? '' : t('q.typeHere')} aria-labelledby={`${name}_p`} onChange={(e) => onChange(e.target.value)} />;
  } else if (b.type === 'long') {
    body = <textarea className="input min-h-[10rem]" dir="auto" value={value || ''} readOnly={readOnly} placeholder={readOnly ? '' : t('q.typeHere')} aria-labelledby={`${name}_p`} onChange={(e) => onChange(e.target.value)} />;
  } else if (b.type === 'match') {
    const cur = value || {};
    body = (
      <div className="grid gap-2">
        {b.pairs.map((p, i) => (
          <div key={i} className="grid sm:grid-cols-[1fr_1.4fr] gap-2 items-center rounded-xl p-2.5 ring-1 ring-slate-200 bg-white">
            <span id={`${name}_l${i}`} className="font-bold text-ags-navy px-1" dir={cdir}>{p.left}</span>
            <select className="input" dir={cdir} aria-labelledby={`${name}_l${i}`} disabled={readOnly} value={cur[i] ?? ''} onChange={(e) => onChange({ ...cur, [i]: e.target.value === '' ? undefined : Number(e.target.value) })}>
              <option value="">{t('q.choose')}</option>
              {MATCH_ORDER(b).map((j) => <option key={j} value={j}>{b.pairs[j].right}</option>)}
            </select>
          </div>
        ))}
      </div>
    );
  } else if (b.type === 'file') {
    const files = Array.isArray(value) ? value : [];
    const add = async (e) => {
      const list = [...e.target.files]; e.target.value = '';
      for (const f of list) { try { const up = await uploadFile(f, 'file', a.id); onChange([...files, { id: up.id, name: up.name }]); } catch (err) { toast(errMsg(err), { kind: 'warn' }); } }
    };
    body = (
      <div>
        {files.length > 0 && <ul className="grid gap-2 mb-3">{files.map((f) => (
          <li key={f.id} className="flex items-center gap-3 rounded-xl ring-1 ring-slate-200 bg-white p-2.5">
            <FileText aria-hidden="true" className="w-5 h-5 text-ags-indigo" />
            <a className="flex-1 min-w-0 text-sm font-medium truncate text-ags-indigo underline underline-offset-2" href={fileUrl(f.id)} target="_blank" rel="noopener noreferrer" dir="auto">{f.name}</a>
            {!readOnly && <button type="button" className="btn btn-ghost btn-icon" aria-label={`${t('photo.delete')}: ${f.name}`} onClick={() => { onChange(files.filter((x) => x.id !== f.id)); del(fileUrl(f.id)).catch(() => {}); }}><Trash2 aria-hidden="true" className="w-4 h-4" /></button>}
          </li>))}</ul>}
        {!readOnly && <label className={cx('btn btn-secondary cursor-pointer', preview && 'pointer-events-none opacity-60')}><Upload aria-hidden="true" className="w-4 h-4" />{t('q.addFile')}<input type="file" className="sr-only" multiple disabled={preview} onChange={add} /></label>}
      </div>
    );
  }
  return (
    <section id={`q-${b.id}`} aria-labelledby={`${name}_p`} className={cx('card p-5 sm:p-6 scroll-mt-28', highlight && 'ring-2 ring-amber-400')}>
      {total > 1 && <p className="text-xs font-bold text-ags-indigo mb-1">{t('q.of', { n: index + 1, total })}</p>}
      <div className="flex items-start gap-3 mb-3">
        <h2 id={`${name}_p`} className={cx('font-bold text-ags-navy flex-1 leading-relaxed', big ? 'text-xl' : 'text-[1.06rem]')} dir={b.type === 'paper' ? undefined : cdir}>{b.type === 'paper' ? t('photo.title') : b.prompt}</h2>
        {ok === true && <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 bg-emerald-50 ring-1 ring-emerald-200 rounded-full px-2 py-0.5"><Check aria-hidden="true" className="w-3.5 h-3.5" />{t('fb.correct')}</span>}
        {ok === false && <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-800 bg-rose-50 ring-1 ring-rose-200 rounded-full px-2 py-0.5"><X aria-hidden="true" className="w-3.5 h-3.5" />{t('fb.wrong')}</span>}
      </div>
      {b.type === 'paper' && b.prompt && <p className="text-sm text-ags-slate -mt-2 mb-4" dir="auto">{b.prompt}</p>}
      {highlight && <p className="text-sm text-amber-900 mb-3 flex items-center gap-1.5"><AlertCircle aria-hidden="true" className="w-4 h-4" />{t('q.needed')}</p>}
      {body}
    </section>
  );
}

export function Attachments({ a }) {
  const { t } = useApp();
  if (!a.attachments?.length) return null;
  return (
    <div className="mt-4 flex flex-wrap gap-2">
      {a.attachments.map((x) => (
        <a key={x.id} className="btn btn-secondary" href={fileUrl(x.id)} target="_blank" rel="noopener noreferrer">
          <FileText aria-hidden="true" className="w-4 h-4" /><bdi>{x.name}</bdi>
        </a>
      ))}
    </div>
  );
}

function FeedbackBox({ a, sub, onRedo }) {
  const { t, fmt, lang, now } = useApp();
  const pages = a.blocks.filter((b) => b.type === 'paper').flatMap((b) => sub.answers[b.id] || []);
  const marked = pages.filter((p) => (sub.annotations || {})[p.id]?.length);
  return (
    <section aria-labelledby="fb-title" className="card p-5 sm:p-6 mb-5 border-t-4 border-emerald-500">
      <div className="flex flex-wrap items-start gap-5">
        <div className="text-center rounded-2xl bg-emerald-50 ring-1 ring-emerald-200 px-6 py-4">
          <p className="text-xs text-emerald-900 font-medium">{t('fb.mark')}</p>
          <p className="text-3xl font-bold text-emerald-900 tabular mt-1">{fmt.n(sub.mark ?? 0)}<span className="text-lg text-emerald-800"> / {fmt.n(a.points)}</span></p>
        </div>
        <div className="flex-1 min-w-[14rem]">
          <h2 id="fb-title" className="font-bold text-ags-navy text-lg">{t('fb.from', { teacher: teacherShort(a.teacher, lang) })}</h2>
          {sub.returnedAt && <p className="text-xs text-ags-slate">{agoLabel(t, sub.returnedAt, now)}</p>}
          {sub.comment && <blockquote className="mt-3 rounded-xl bg-slate-50 p-3.5 text-ags-navy leading-relaxed" dir="auto">{sub.comment}</blockquote>}
        </div>
      </div>
      {sub.status === 'revision' && (
        <div className="mt-5 rounded-xl bg-amber-50 ring-1 ring-amber-200 p-4 flex flex-wrap items-center gap-3">
          <RotateCcw aria-hidden="true" className="w-5 h-5 text-amber-700" />
          <p className="flex-1 text-amber-950 min-w-[12rem]">{t('fb.redo')}</p>
          <button type="button" className="btn btn-primary" onClick={onRedo}>{t('act.redo')}</button>
        </div>
      )}
      {marked.length > 0 && (
        <div className="mt-5">
          <p className="text-sm font-bold text-ags-navy mb-2">{t('fb.onPhotos')}</p>
          <div className="grid sm:grid-cols-2 gap-4">{marked.map((p) => <AnnotatedPage key={p.id} src={fileUrl(p.id)} annotations={sub.annotations[p.id]} alt={t('photo.page', { n: pages.indexOf(p) + 1 })} />)}</div>
        </div>
      )}
    </section>
  );
}

export function AssignmentPage({ id }) {
  const { t, fmt, lang, stage, now, navigate, toast, errMsg } = useApp();
  const { data, error, loading, reload } = useApi(`/api/student/assignments/${id}`);
  const [answers, setAnswers] = useState({});
  const [saveState, setSaveState] = useState('idle');
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState(null);
  const [sending, setSending] = useState(false);
  const timer = useRef(null); const latest = useRef(answers); latest.current = answers;
  const sub = data?.submission;
  useEffect(() => { if (data) setAnswers({ ...(data.submission?.answers || {}) }); }, [data]);
  const a = data?.assignment;
  const editable = !!a && (!sub || sub.status === 'draft') && canSubmit(a, now, sub);
  const save = async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (!editable) return;
    setSaveState('saving');
    try { await put(`/api/student/assignments/${id}/draft`, { answers: latest.current }); setSaveState('saved'); }
    catch (e) { setSaveState('error'); toast(errMsg(e), { kind: 'warn' }); }
  };
  useEffect(() => () => { if (timer.current) { clearTimeout(timer.current); put(`/api/student/assignments/${id}/draft`, { answers: latest.current }).catch(() => {}); } }, [id]);

  if (loading && !data) return <div className="max-w-3xl mx-auto"><ViewSkeleton /></div>;
  if (error) return <LoadError error={error} onRetry={reload} />;

  const st = studentState(a, sub, now);
  const showResults = ['returned', 'revision'].includes(sub?.status);
  const missing = a.blocks.filter((b) => b.required && !isAnswered(b, answers[b.id]));
  const setAnswer = (bid, v, immediate = false) => {
    setAnswers((p) => { const next = { ...p, [bid]: v }; latest.current = next; return next; });
    setSaveState('pending');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(save, immediate ? 50 : 800);
  };
  const handIn = async () => {
    if (missing.length) { setTried(true); document.getElementById(`q-${missing[0].id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); return; }
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    setSending(true);
    try { setDone(await post(`/api/student/assignments/${id}/submit`, { answers: latest.current })); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    catch (e) { toast(errMsg(e), { kind: 'warn' }); }
    setSending(false);
  };
  const redo = async () => { try { await post(`/api/student/assignments/${id}/redo`); toast(t('fb.redoStarted'), { kind: 'info' }); reload(); } catch (e) { toast(errMsg(e), { kind: 'warn' }); } };

  if (done) {
    const early = stage === 'early';
    return (
      <div className="max-w-xl mx-auto text-center card p-8 sm:p-10 ags-fade-up">
        <SuccessCheck early={early} />
        <h1 role="status" className={cx('font-bold text-ags-navy mt-5', early ? 'text-3xl' : 'text-2xl')}>{early ? t('done.early') : done.late ? t('done.late', { n: done.daysLate }) : t('done.onTime')}</h1>
        <p className="text-ags-slate mt-2">{t('done.next', { teacher: teacherShort(a.teacher, lang) })}</p>
        <button type="button" className="btn btn-primary btn-lg mt-7" onClick={() => navigate('/')}><ArrowLeft aria-hidden="true" className="w-4 h-4 flip-rtl" />{t('back.home')}</button>
      </div>
    );
  }

  const over = now > a.dueAt;
  return (
    <div className={cx('max-w-3xl mx-auto', stage === 'early' && 'stage-early')}>
      <button type="button" onClick={async () => { if (timer.current) await save(); navigate('/'); }} className="btn btn-ghost -ms-3 mb-3"><ArrowLeft aria-hidden="true" className="w-4 h-4 flip-rtl" />{t('back.home')}</button>
      <header className="card p-5 sm:p-6 mb-5 relative overflow-hidden">
        <span aria-hidden="true" className="absolute inset-y-0 start-0 w-1.5" style={{ background: SUBJECTS[a.subject]?.color }} />
        <SubjectTag code={a.subject} />
        <h1 className={cx('font-bold text-ags-navy mt-1 leading-tight', stage === 'early' ? 'text-3xl' : 'text-2xl sm:text-3xl')}><bdi>{a.title}</bdi></h1>
        <p className="text-ags-slate mt-1.5">{teacherLabel(a.teacher, lang)} · {over ? t('card.wasDue', { day: `${fmt.date(a.dueAt)}, ${fmt.time(a.dueAt)}` }) : dueLabel(t, fmt, a.dueAt, now)}</p>
        {sub?.status === 'submitted' && <p className="mt-3 inline-flex items-center gap-2 rounded-lg bg-ags-indigo-50 text-ags-indigo px-3 py-1.5 text-sm font-medium"><Send aria-hidden="true" className="w-4 h-4 flip-rtl" />{t('a.handedIn', { when: `${fmt.date(sub.submittedAt)}, ${fmt.time(sub.submittedAt)}` })}{sub.late ? ` · ${t('late.days', { n: lateDays(a.dueAt, sub.submittedAt) })}` : ''}</p>}
        {st === 'overdue' && editable && <p className="mt-3 rounded-lg bg-amber-50 ring-1 ring-amber-200 text-amber-950 px-3 py-2 text-sm flex gap-2"><AlarmClock aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0" />{t('a.lateAny')}</p>}
        {!editable && (!sub || sub.status === 'draft') && <p className="mt-3 rounded-lg bg-rose-50 ring-1 ring-rose-200 text-rose-950 px-3 py-2 text-sm flex gap-2"><Info aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0" />{t('a.closed')}</p>}
      </header>
      {showResults && <FeedbackBox a={a} sub={sub} onRedo={redo} />}
      {(a.instructions || a.attachments?.length > 0) && (
        <section className="card p-5 sm:p-6 mb-5" aria-labelledby="todo-instr">
          <h2 id="todo-instr" className="font-bold text-ags-navy mb-2">{t('a.whatToDo')}</h2>
          {a.instructions && <p className={cx('text-ags-navy/90 leading-relaxed whitespace-pre-wrap', stage === 'early' && 'text-lg')} dir={a.lang === 'ar' ? 'rtl' : 'auto'}>{a.instructions}</p>}
          <Attachments a={a} />
        </section>
      )}
      <div className="space-y-4">
        {a.blocks.map((b, i) => (
          <Question key={b.id} a={a} b={b} index={i} total={a.blocks.length} value={answers[b.id]} onChange={(v) => setAnswer(b.id, v, b.type === 'paper' || b.type === 'file')} readOnly={!editable} showResults={showResults} highlight={tried && missing.includes(b)} />
        ))}
      </div>
      {editable && (
        <div className="sticky bottom-0 z-20 mt-6 -mx-4 px-4 pb-4 pt-3 bg-gradient-to-t from-ags-bg via-ags-bg to-ags-bg/0">
          <div className="card p-3 sm:p-4 flex flex-wrap items-center gap-3 shadow-lg">
            <span className="text-sm flex-1 min-w-[10rem]" aria-live="polite">
              {tried && missing.length ? <span className="text-amber-900 inline-flex items-center gap-1.5"><AlertCircle aria-hidden="true" className="w-4 h-4" />{t('a.missing', { n: missing.length })}</span>
                : saveState === 'saving' || saveState === 'pending' ? <span className="text-ags-slate inline-flex items-center gap-1.5"><Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" />{t('x.saving')}</span>
                  : saveState === 'error' ? <span className="text-rose-800 inline-flex items-center gap-1.5"><AlertCircle aria-hidden="true" className="w-4 h-4" />{t('x.notSaved')}</span>
                    : <span className="text-ags-slate inline-flex items-center gap-1.5"><CheckCircle2 aria-hidden="true" className="w-4 h-4 text-emerald-600" />{saveState === 'saved' || sub?.draftSavedAt ? t('a.saved') : t('a.autosave')}</span>}
            </span>
            <button type="button" className={cx('btn btn-primary btn-lg', stage === 'early' && 'min-h-[3.75rem] text-xl px-8')} onClick={handIn} disabled={sending}>
              {sending ? <Loader2 aria-hidden="true" className="w-5 h-5 animate-spin" /> : <Send aria-hidden="true" className="w-5 h-5 flip-rtl" />}{sub?.resubmitting ? t('resubmit') : t('submit')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
