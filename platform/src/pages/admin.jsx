// Admin screens: school overview, people (import, passwords, access), classes.
import React, { useState, useRef } from 'react';
import {
  AlertTriangle, Bell, CheckCircle2, ChevronLeft, ChevronRight, Download, FileSpreadsheet, Inbox, KeyRound, Loader2, Search,
  Send, ShieldCheck, Upload, UserPlus, Users, UserX, UserCheck, School, Clock, Copy,
} from 'lucide-react';
import { cx, agoLabel } from '../i18n.js';
import { useApp, Hero, Segmented, Modal, StatusChip, EmptyState, ViewSkeleton, Avatar, CountUp, Bar, personName, clsLabel, subjName } from '../ui.jsx';
import { useApi, post } from '../api.js';
import { LoadError } from './student.jsx';

const Loading = () => <div className="max-w-5xl mx-auto"><ViewSkeleton /></div>;
const gradeName = (g, t) => (g === 0 ? t('x.kg') : t('x.gradeN', { n: g }));

function downloadCSV(name, rows) {
  const esc = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const blob = new Blob(['﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ---------- overview ---------- */
export function AdminOverview() {
  const { t, fmt, lang, now, toast, errMsg, me } = useApp();
  const [week, setWeek] = useState(0);
  const { data, error, loading, reload } = useApi(`/api/admin/overview?week=${week}`);
  const [sent, setSent] = useState({});
  if (loading && !data) return <Loading />;
  if (error) return <LoadError error={error} onRetry={reload} />;
  const hour = new Date(now).getHours();
  const max = Math.max(1, ...data.load.flatMap((r) => r.counts));
  const heavy = data.load.flatMap((r) => r.counts.map((n, i) => ({ code: r.code, n, i }))).filter((x) => x.n >= 3);
  const notify = async (s) => {
    try { await post('/api/admin/followup', { studentId: s.id }); setSent((m) => ({ ...m, [s.id]: true })); toast(t('ad.notified', { name: personName(s, lang) }), { kind: 'success' }); }
    catch (e) { toast(errMsg(e), { kind: 'warn' }); }
  };
  const weekLabel = `${fmt.date(data.days[0])} – ${fmt.date(data.days[4])}`;
  return (
    <div className="max-w-5xl mx-auto">
      <Hero>
        <div className="flex flex-wrap items-end justify-between gap-5">
          <div>
            <p className="text-sm text-white/75">{fmt.dateLong(now)} <span aria-hidden="true">·</span> {fmt.hijri(now)}</p>
            <h1 className="text-3xl sm:text-[2.15rem] font-bold mt-1">{t(hour < 12 ? 'greet.morning' : hour < 17 ? 'greet.afternoon' : 'greet.evening', { name: personName(me.user, lang).split(' ')[0] })}</h1>
            <p className="text-white/80 mt-1">{t('x.adSub')}</p>
          </div>
          <div className="flex items-center gap-1 rounded-xl bg-white/10 ring-1 ring-white/15 p-1" role="group" aria-label={t('x.week')}>
            <button type="button" className="btn btn-ghost btn-icon !text-white hover:!bg-white/10" aria-label={t('x.prevWeek')} disabled={week <= -4} onClick={() => setWeek((w) => w - 1)}><ChevronLeft aria-hidden="true" className="w-5 h-5 flip-rtl" /></button>
            <span className="px-2 text-sm font-medium whitespace-nowrap">{week === 0 ? t('x.thisWeek') : weekLabel}</span>
            <button type="button" className="btn btn-ghost btn-icon !text-white hover:!bg-white/10" aria-label={t('x.nextWeek')} disabled={week >= 1} onClick={() => setWeek((w) => w + 1)}><ChevronRight aria-hidden="true" className="w-5 h-5 flip-rtl" /></button>
          </div>
        </div>
      </Hero>

      <div className="grid sm:grid-cols-3 gap-4 mb-5">
        {[
          [CheckCircle2, 'ad.k.handedIn', data.handedInRate == null ? '—' : <CountUp value={Math.round(data.handedInRate * 100)} format={(v) => fmt.pct(Math.round(v) / 100)} />, 'ad.k.handedIn.hint'],
          [Inbox, 'ad.k.toMark', <CountUp value={data.toMark} format={(v) => fmt.n(Math.round(v))} />, 'x.toMarkHint'],
          [AlertTriangle, 'ad.k.followUp', <CountUp value={data.followUp.length} format={(v) => fmt.n(Math.round(v))} />, 'x.followUpHint'],
        ].map(([I, k, v, h], i) => (
          <div key={k} className="card p-5 ags-rise" style={{ animationDelay: `${i * 70}ms` }}>
            <div className="flex items-center gap-2 text-sm text-ags-slate"><I aria-hidden="true" className="w-4 h-4 text-ags-indigo" />{t(k)}</div>
            <p className="text-3xl font-bold text-ags-navy mt-2">{v}</p>
            <p className="hint mt-1">{t(h)}</p>
          </div>
        ))}
      </div>

      <section className="card p-5 sm:p-6 mb-5" aria-labelledby="ad-load">
        <h2 id="ad-load" className="text-lg font-bold text-ags-navy">{t('ad.load')}</h2>
        <p className="hint mb-4">{t('ad.load.hint')}</p>
        {heavy.length > 0 && (
          <ul className="mb-4 space-y-2">
            {heavy.map((x) => <li key={x.code + x.i} className="rounded-xl bg-amber-50 ring-1 ring-amber-200 px-3 py-2 text-sm text-amber-950 flex items-center gap-2"><AlertTriangle aria-hidden="true" className="w-4 h-4 shrink-0" />{t('ad.heavy', { cls: `⁨${clsLabel(x.code, lang)}⁩`, n: x.n, day: fmt.weekday(data.days[x.i]) })}</li>)}
          </ul>
        )}
        {data.load.length ? (
          <div className="scroll-x">
            <table className="w-full text-sm min-w-[30rem]">
              <thead><tr className="text-ags-slate"><th scope="col" className="text-start font-medium py-2 pe-3">{t('x.class')}</th>{data.days.map((d) => <th key={d} scope="col" className="font-medium py-2 px-1 text-center">{fmt.weekdayShort(d)}<span className="block text-xs font-normal">{fmt.dateNoWd(d)}</span></th>)}</tr></thead>
              <tbody>
                {data.load.map((r) => (
                  <tr key={r.code} className="border-t border-slate-100">
                    <th scope="row" className="text-start font-bold text-ags-navy py-2 pe-3 whitespace-nowrap"><bdi>{clsLabel(r.code, lang)}</bdi></th>
                    {r.counts.map((n, i) => (
                      <td key={i} className="py-1.5 px-1 text-center">
                        <span className={cx('inline-flex items-center justify-center w-10 h-9 rounded-lg font-bold tabular', n >= 3 ? 'bg-amber-100 text-amber-900 ring-1 ring-amber-300' : n ? 'text-ags-navy' : 'text-slate-300')} style={n && n < 3 ? { background: `rgba(44,42,115,${0.06 + (n / max) * 0.16})` } : undefined}>
                          {n ? fmt.n(n) : '·'}{n >= 3 && <span className="sr-only"> — {t('x.tooMuch')}</span>}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : <EmptyState icon={School} title={t('x.noLoad')} />}
      </section>

      <div className="grid lg:grid-cols-2 gap-5">
        <section className="card p-5 sm:p-6" aria-labelledby="ad-grade">
          <h2 id="ad-grade" className="text-lg font-bold text-ags-navy">{t('ad.byGrade')}</h2>
          <p className="hint mb-4">{t('x.byGradeHint')}</p>
          {data.byGrade.length ? (
            <ul className="space-y-2.5">
              {data.byGrade.map((g) => (
                <li key={g.grade} className="grid grid-cols-[5.5rem_1fr_3.5rem] items-center gap-3 text-sm">
                  <span className="text-ags-navy font-medium">{gradeName(g.grade, t)}</span>
                  <span className="h-4 bg-slate-100 rounded-e overflow-hidden"><Bar value={g.rate} /></span>
                  <span className="text-end font-bold tabular text-ags-navy">{fmt.pct(g.rate)}</span>
                </li>
              ))}
            </ul>
          ) : <EmptyState icon={CheckCircle2} title={t('x.noDueYet')} />}
        </section>

        <section className="card p-5 sm:p-6" aria-labelledby="ad-fu">
          <h2 id="ad-fu" className="text-lg font-bold text-ags-navy">{t('ad.followUp')}</h2>
          <p className="hint mb-4">{t('ad.followUp.hint')}</p>
          {data.followUp.length ? (
            <ul className="divide-y divide-slate-100">
              {data.followUp.map((s) => {
                const done = s.notified || sent[s.id];
                return (
                  <li key={s.id} className="py-2.5 flex flex-wrap items-center gap-3">
                    <Avatar name={s.nameEn} size="sm" />
                    <span className="flex-1 min-w-[9rem]"><bdi className="block font-medium text-ags-navy">{personName(s, lang)}</bdi><span className="block text-sm text-ags-slate"><bdi>{clsLabel(s.classCode, lang)}</bdi> · {t('pg.missed', { n: s.missing })}</span></span>
                    {done ? <span className="text-sm text-emerald-800 inline-flex items-center gap-1.5"><CheckCircle2 aria-hidden="true" className="w-4 h-4" />{t('x.notified')}</span>
                      : <button type="button" className="btn btn-secondary btn-sm" onClick={() => notify(s)}><Bell aria-hidden="true" className="w-4 h-4" />{t('ad.notify')}</button>}
                  </li>
                );
              })}
            </ul>
          ) : <EmptyState icon={CheckCircle2} title={t('ad.noFollowUp')} />}
        </section>
      </div>

      <section className="card p-5 sm:p-6 mt-5" aria-labelledby="ad-act">
        <h2 id="ad-act" className="text-lg font-bold text-ags-navy mb-3">{t('ad.activity')}</h2>
        {data.activity.length ? (
          <ul className="divide-y divide-slate-100">
            {data.activity.map((e, i) => (
              <li key={i} className="py-2.5 flex items-center gap-3 text-sm">
                <span className={cx('w-8 h-8 rounded-full inline-flex items-center justify-center shrink-0', e.kind === 'in' ? 'bg-ags-indigo-50 text-ags-indigo' : e.kind === 'back' ? 'bg-emerald-50 text-emerald-700' : 'bg-ags-gold-50 text-amber-800')}>
                  {e.kind === 'in' ? <Upload aria-hidden="true" className="w-4 h-4" /> : e.kind === 'back' ? <CheckCircle2 aria-hidden="true" className="w-4 h-4" /> : <Send aria-hidden="true" className="w-4 h-4 flip-rtl" />}
                </span>
                <span className="flex-1 text-ags-navy">{t(`x.act.${e.kind}`, { name: `⁨${personName(e, lang)}⁩`, title: `⁨${e.title}⁩`, subject: subjName(e.subject, lang) })}</span>
                <span className="text-ags-slate whitespace-nowrap">{agoLabel(t, e.at, now)}</span>
              </li>
            ))}
          </ul>
        ) : <EmptyState icon={Clock} title={t('x.noActivity')} />}
      </section>
    </div>
  );
}

/* ---------- people ---------- */
const TEMPLATE = [
  ['role', 'username', 'name_en', 'name_ar', 'class', 'subject', 'title_en', 'title_ar', 'homeroom'],
  ['teacher', 'n.omari', 'Nabil Al-Omari', 'نبيل العمري', '8B1 8B2 8B3', 'math', 'Mr.', 'الأستاذ', '8B1'],
  ['student', 's24001', 'Omar Al-Harbi', 'عمر الحربي', '8B1', '', '', '', ''],
  ['student', 's24002', 'Lina Al-Qahtani', 'لينا القحطاني', '8G1', '', '', '', ''],
];

function PasswordsModal({ list, onClose }) {
  const { t, lang, toast } = useApp();
  const open = !!list?.length;
  const download = () => downloadCSV(`ags-sign-in-${new Date().toISOString().slice(0, 10)}.csv`, [['username', 'name', 'temporary_password', 'role'], ...list.map((x) => [x.username, x.nameEn, x.tempPassword, x.role])]);
  const copy = async (x) => { try { await navigator.clipboard.writeText(x.tempPassword); toast(t('x.copied'), { kind: 'success' }); } catch { /* clipboard blocked */ } };
  return (
    <Modal open={open} onClose={onClose} title={t('x.pwTitle')} icon={KeyRound} size="lg"
      footer={<><button type="button" className="btn btn-secondary" onClick={download}><Download aria-hidden="true" className="w-4 h-4" />{t('x.pwDownload')}</button><button type="button" className="btn btn-primary" onClick={onClose}>{t('x.pwDone')}</button></>}>
      {open && (
        <>
          <p className="mb-4 rounded-xl bg-amber-50 ring-1 ring-amber-200 p-3 text-sm text-amber-950 flex gap-2"><ShieldCheck aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0" />{t('x.pwOnce')}</p>
          <div className="scroll-x">
            <table className="w-full text-sm min-w-[26rem]">
              <thead><tr className="text-ags-slate"><th scope="col" className="text-start font-medium py-2">{t('x.name')}</th><th scope="col" className="text-start font-medium py-2">{t('x.username')}</th><th scope="col" className="text-start font-medium py-2">{t('x.tempPassword')}</th><th scope="col"><span className="sr-only">{t('x.copy')}</span></th></tr></thead>
              <tbody>
                {list.map((x) => (
                  <tr key={x.username} className="border-t border-slate-100">
                    <td className="py-2 text-ags-navy"><bdi>{lang === 'ar' && x.nameAr ? x.nameAr : x.nameEn}</bdi></td>
                    <td className="py-2"><code dir="ltr" className="font-mono">{x.username}</code></td>
                    <td className="py-2"><code dir="ltr" className="font-mono font-bold text-ags-indigo bg-ags-indigo-50 rounded px-1.5 py-0.5">{x.tempPassword}</code></td>
                    <td className="py-2 text-end"><button type="button" className="btn btn-ghost btn-icon" aria-label={`${t('x.copy')} — ${x.username}`} onClick={() => copy(x)}><Copy aria-hidden="true" className="w-4 h-4" /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Modal>
  );
}

function AddPeople({ onDone }) {
  const { t, toast, errMsg } = useApp();
  const [mode, setMode] = useState('one');
  const [one, setOne] = useState({ role: 'student', username: '', nameEn: '', nameAr: '', classes: '', subjects: '', titleEn: '', titleAr: '', homeroom: '' });
  const [csv, setCsv] = useState('');
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState([]);
  const fileRef = useRef(null);
  const set = (p) => setOne((o) => ({ ...o, ...p }));
  const submit = async (text) => {
    setBusy(true); setErrors([]);
    try {
      const res = await post('/api/admin/import', { csv: text });
      if (res.errors?.length) setErrors(res.errors);
      onDone(res);
      if (mode === 'one') setOne((o) => ({ ...o, username: '', nameEn: '', nameAr: '' }));
      else setCsv('');
      toast(t('x.importDone', { created: res.created.length, updated: res.updated }), { kind: 'success' });
    } catch (e) {
      if (e.body?.errors?.length) setErrors(e.body.errors); else toast(errMsg(e), { kind: 'warn' });
    }
    setBusy(false);
  };
  const addOne = (e) => {
    e.preventDefault();
    const row = [one.role, one.username.trim(), one.nameEn.trim(), one.nameAr.trim(), one.classes, one.role === 'teacher' ? one.subjects : '', one.role === 'teacher' ? one.titleEn : '', one.role === 'teacher' ? one.titleAr : '', one.role === 'teacher' ? one.homeroom : ''];
    const esc = (v) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
    submit(`${TEMPLATE[0].join(',')}\n${row.map(esc).join(',')}`);
  };
  const readFile = async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setCsv(await f.text()); };
  return (
    <section className="card p-5 sm:p-6 mb-5" aria-labelledby="pp-add">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <h2 id="pp-add" className="text-lg font-bold text-ags-navy flex items-center gap-2"><UserPlus aria-hidden="true" className="w-5 h-5 text-ags-indigo" />{t('x.addPeople')}</h2>
        <Segmented size="sm" ariaLabel={t('x.addPeople')} value={mode} onChange={(v) => { setMode(v); setErrors([]); }} options={[{ value: 'one', label: t('x.addOne') }, { value: 'csv', label: t('x.addMany') }]} />
      </div>
      {mode === 'one' ? (
        <form onSubmit={addOne} className="grid sm:grid-cols-2 gap-4">
          <div className="sm:col-span-2"><p className="label">{t('x.role')}</p><Segmented ariaLabel={t('x.role')} value={one.role} onChange={(v) => set({ role: v })} options={['student', 'teacher', 'admin'].map((r) => ({ value: r, label: t(`role.${r}`) }))} /></div>
          <div><label className="label" htmlFor="ap-en">{t('x.nameEn')}</label><input id="ap-en" className="input" required maxLength={120} value={one.nameEn} onChange={(e) => set({ nameEn: e.target.value })} dir="ltr" /></div>
          <div><label className="label" htmlFor="ap-ar">{t('x.nameAr')}</label><input id="ap-ar" className="input" maxLength={120} value={one.nameAr} onChange={(e) => set({ nameAr: e.target.value })} dir="rtl" /></div>
          <div><label className="label" htmlFor="ap-u">{t('x.username')}</label><input id="ap-u" className="input" required pattern="[A-Za-z0-9._\-]{3,64}" value={one.username} onChange={(e) => set({ username: e.target.value })} dir="ltr" autoComplete="off" /><p className="hint mt-1">{t('x.usernameHint')}</p></div>
          {one.role !== 'admin' && <div><label className="label" htmlFor="ap-c">{t(one.role === 'student' ? 'x.class' : 'x.classesTaught')}</label><input id="ap-c" className="input" required={one.role === 'student'} value={one.classes} onChange={(e) => set({ classes: e.target.value.toUpperCase() })} dir="ltr" placeholder={one.role === 'student' ? '8B1' : '8B1 8B2 8B3'} /><p className="hint mt-1">{t('x.classHint')}</p></div>}
          {one.role === 'teacher' && (
            <>
              <div><label className="label" htmlFor="ap-s">{t('x.subjects')}</label><input id="ap-s" className="input" value={one.subjects} onChange={(e) => set({ subjects: e.target.value.toLowerCase() })} dir="ltr" placeholder="math" /><p className="hint mt-1">{t('x.subjectHint')}</p></div>
              <div className="grid grid-cols-2 gap-2">
                <div><label className="label" htmlFor="ap-te">{t('x.titleEn')}</label><input id="ap-te" className="input" maxLength={20} value={one.titleEn} onChange={(e) => set({ titleEn: e.target.value })} dir="ltr" placeholder="Mr." /></div>
                <div><label className="label" htmlFor="ap-ta">{t('x.titleAr')}</label><input id="ap-ta" className="input" maxLength={30} value={one.titleAr} onChange={(e) => set({ titleAr: e.target.value })} dir="rtl" placeholder="الأستاذ" /></div>
              </div>
              <div><label className="label" htmlFor="ap-h">{t('x.homeroom')}</label><input id="ap-h" className="input" value={one.homeroom} onChange={(e) => set({ homeroom: e.target.value.toUpperCase() })} dir="ltr" placeholder="8B1" /></div>
            </>
          )}
          <div className="sm:col-span-2 flex justify-end"><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <UserPlus aria-hidden="true" className="w-4 h-4" />}{t('x.addPerson')}</button></div>
        </form>
      ) : (
        <div>
          <p className="text-sm text-ags-slate mb-3">{t('x.csvHelp')}</p>
          <div className="flex flex-wrap gap-2 mb-3">
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => downloadCSV('ags-people-template.csv', TEMPLATE)}><Download aria-hidden="true" className="w-4 h-4" />{t('x.csvTemplate')}</button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => fileRef.current?.click()}><FileSpreadsheet aria-hidden="true" className="w-4 h-4" />{t('x.csvChoose')}</button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" className="sr-only" tabIndex={-1} onChange={readFile} />
          </div>
          <label className="sr-only" htmlFor="ap-csv">CSV</label>
          <textarea id="ap-csv" className="input font-mono text-sm min-h-[10rem]" dir="ltr" value={csv} onChange={(e) => setCsv(e.target.value)} placeholder={TEMPLATE.map((r) => r.join(',')).join('\n')} />
          <div className="flex justify-end mt-3"><button type="button" className="btn btn-primary" disabled={busy || !csv.trim()} onClick={() => submit(csv)}>{busy ? <Loader2 aria-hidden="true" className="w-4 h-4 animate-spin" /> : <Upload aria-hidden="true" className="w-4 h-4" />}{t('x.csvImport')}</button></div>
        </div>
      )}
      {errors.length > 0 && (
        <div role="alert" className="mt-4 rounded-xl bg-rose-50 ring-1 ring-rose-200 p-3 text-sm text-rose-900">
          <p className="font-bold mb-1">{t('x.importErrors')}</p>
          <ul className="list-disc ps-5 space-y-0.5" dir="ltr">{errors.slice(0, 30).map((e, i) => <li key={i}>{mode === 'csv' ? `${t('x.line')} ${e.line}: ` : ''}{e.message}</li>)}</ul>
        </div>
      )}
    </section>
  );
}

export function People() {
  const { t, lang, me, toast, errMsg } = useApp();
  const [role, setRole] = useState('all');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const { data, error, loading, reload } = useApi(`/api/admin/users?role=${role === 'all' ? '' : role}&q=${encodeURIComponent(query)}`);
  const [pw, setPw] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const timer = useRef(null);
  const onSearch = (v) => { setQ(v); clearTimeout(timer.current); timer.current = setTimeout(() => setQuery(v.trim()), 300); };
  const reset = async (u) => {
    if (!window.confirm(t('x.resetConfirm', { name: personName(u, lang) }))) return;
    setBusyId(u.id);
    try { const res = await post(`/api/admin/users/${u.id}/reset-password`); setPw([{ ...u, tempPassword: res.tempPassword }]); reload(true); }
    catch (e) { toast(errMsg(e), { kind: 'warn' }); }
    setBusyId(null);
  };
  const toggle = async (u) => {
    if (u.active && !window.confirm(t('x.deactivateConfirm', { name: personName(u, lang) }))) return;
    setBusyId(u.id);
    try { await post(`/api/admin/users/${u.id}/active`, { active: !u.active }); toast(t(u.active ? 'x.deactivated' : 'x.activated', { name: personName(u, lang) }), { kind: 'info' }); reload(true); }
    catch (e) { toast(errMsg(e), { kind: 'warn' }); }
    setBusyId(null);
  };
  const detail = (u) => {
    if (u.role === 'student') return u.classes.map((c) => clsLabel(c, lang)).join(', ');
    if (u.role === 'teacher') {
      const by = {};
      u.teaching.forEach((x) => { const [c, s] = x.split(':'); (by[s] = by[s] || []).push(clsLabel(c, lang)); });
      return Object.entries(by).map(([s, cs]) => `${subjName(s, lang)}: ${cs.join(', ')}`).join(' · ');
    }
    return t('role.admin');
  };
  return (
    <div className="max-w-5xl mx-auto">
      <h1 className="text-3xl font-bold text-ags-navy mb-1">{t('nav.people')}</h1>
      <p className="text-ags-slate mb-6">{t('x.peopleSub')}</p>
      <AddPeople onDone={(res) => { if (res.created?.length) setPw(res.created); reload(true); }} />
      <section className="card p-5 sm:p-6" aria-labelledby="pp-list">
        <h2 id="pp-list" className="sr-only">{t('nav.people')}</h2>
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div className="relative flex-1 min-w-[12rem]">
            <Search aria-hidden="true" className="w-4 h-4 text-ags-slate absolute top-1/2 -translate-y-1/2 start-3" />
            <label htmlFor="pp-q" className="sr-only">{t('x.search')}</label>
            <input id="pp-q" type="search" className="input !ps-9" placeholder={t('x.searchPh')} value={q} onChange={(e) => onSearch(e.target.value)} />
          </div>
          <Segmented size="sm" ariaLabel={t('x.role')} value={role} onChange={setRole} options={[{ value: 'all', label: t('x.all') }, ...['student', 'teacher', 'admin'].map((r) => ({ value: r, label: t(`x.roles.${r}`) }))]} />
        </div>
        {error ? <LoadError error={error} onRetry={reload} /> : loading && !data ? <ViewSkeleton /> : !data.users.length ? <EmptyState icon={Users} title={t('x.noPeople')} /> : (
          <>
            <p className="hint mb-2">{t('x.peopleCount', { n: data.users.length })}</p>
            <ul className="divide-y divide-slate-100">
              {data.users.map((u) => (
                <li key={u.id} className={cx('py-3 flex flex-wrap items-center gap-3', !u.active && 'opacity-60')}>
                  <Avatar name={u.nameEn} size="sm" tone={u.role === 'teacher' ? 'gold' : 'indigo'} />
                  <span className="flex-1 min-w-[12rem]">
                    <span className="block font-medium text-ags-navy"><bdi>{personName(u, lang)}</bdi> <code dir="ltr" className="text-xs text-ags-slate font-mono">{u.username}</code></span>
                    <span className="block text-sm text-ags-slate">{t(`role.${u.role}`)} · {detail(u) || '—'}</span>
                  </span>
                  {!u.active && <StatusChip status="closed" label={t('x.inactive')} size="sm" />}
                  {u.active && u.mustChangePassword && <span className="text-xs text-ags-slate">{t('x.notSignedInYet')}</span>}
                  <span className="flex gap-1">
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busyId === u.id || !u.active} onClick={() => reset(u)}><KeyRound aria-hidden="true" className="w-4 h-4" />{t('x.resetPw')}</button>
                    {u.id !== me.user.id && <button type="button" className={cx('btn btn-ghost btn-sm', u.active && 'text-rose-700')} disabled={busyId === u.id} onClick={() => toggle(u)}>{u.active ? <UserX aria-hidden="true" className="w-4 h-4" /> : <UserCheck aria-hidden="true" className="w-4 h-4" />}{t(u.active ? 'x.deactivate' : 'x.activate')}</button>}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <PasswordsModal list={pw} onClose={() => setPw(null)} />
    </div>
  );
}

/* ---------- classes ---------- */
export function Classes() {
  const { t, fmt, lang } = useApp();
  const { data, error, loading, reload } = useApi('/api/admin/classes');
  if (loading && !data) return <Loading />;
  if (error) return <LoadError error={error} onRetry={reload} />;
  const grades = [...new Set(data.classes.map((c) => c.grade))];
  return (
    <div className="max-w-5xl mx-auto">
      <h1 className="text-3xl font-bold text-ags-navy mb-1">{t('nav.classes')}</h1>
      <p className="text-ags-slate mb-6">{t('x.classesSub')}</p>
      {!data.classes.length && <div className="card"><EmptyState icon={School} title={t('x.noClasses')} body={t('x.noClassesBody')} action={<a className="btn btn-primary" href="#/people"><UserPlus aria-hidden="true" className="w-4 h-4" />{t('x.addPeople')}</a>} /></div>}
      {grades.map((g) => (
        <section key={g} className="card p-5 sm:p-6 mb-4" aria-labelledby={`cg-${g}`}>
          <h2 id={`cg-${g}`} className="text-lg font-bold text-ags-navy mb-3">{gradeName(g, t)}</h2>
          <ul className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {data.classes.filter((c) => c.grade === g).map((c) => (
              <li key={c.id} className="rounded-xl ring-1 ring-slate-200 p-4">
                <div className="flex items-center justify-between gap-2"><span className="font-bold text-ags-navy text-lg"><bdi>{clsLabel(c.code, lang)}</bdi></span><span className="text-sm text-ags-slate inline-flex items-center gap-1"><Users aria-hidden="true" className="w-4 h-4" />{fmt.n(c.students)}</span></div>
                <p className="text-sm text-ags-slate mt-1">{t('x.homeroom')}: <bdi className="text-ags-navy">{c.homeroom ? personName(c.homeroom, lang) : '—'}</bdi></p>
                {c.teachers && <p className="text-xs text-ags-slate mt-1.5 leading-relaxed" dir="ltr">{c.teachers}</p>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
