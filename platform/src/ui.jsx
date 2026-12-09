// Shared UI building blocks (design carried over from the demo).
import React, { useState, useEffect, useMemo, useRef, createContext, useContext } from 'react';
import { AlarmClock, AlertCircle, AlertTriangle, BadgeCheck, CalendarClock, CheckCircle2, Circle, Clock, Inbox, Info, PencilLine, RotateCcw, Send, X } from 'lucide-react';
import { BRAND } from './styles.js';
import { SUBJECTS } from './subjects.js';
import { cx, clamp, uid } from './i18n.js';
import { parseClassCode } from '../shared/domain.js';


export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);


/* ---------- people & classes (from real records) ---------- */
export const personName = (p, lang) => (p ? (lang === 'ar' && p.nameAr ? p.nameAr : p.nameEn) : '');
export const firstName = (p, lang) => personName(p, lang).split(' ')[0];
export const teacherLabel = (p, lang) => (p ? [lang === 'ar' ? p.titleAr : p.titleEn, personName(p, lang)].filter(Boolean).join(' ') : '');
export const teacherShort = (p, lang) => (p ? [lang === 'ar' ? p.titleAr : p.titleEn, firstName(p, lang)].filter(Boolean).join(' ') : '');
export const GRADE_AR = { 1: 'الأول', 2: 'الثاني', 3: 'الثالث', 4: 'الرابع', 5: 'الخامس', 6: 'السادس', 7: 'السابع', 8: 'الثامن', 9: 'التاسع', 10: 'العاشر', 11: 'الحادي عشر', 12: 'الثاني عشر' };
export const KG_AR = { 1: 'الأولى', 2: 'الثانية', 3: 'الثالثة' };
export const SEC_AR = { A: 'أ', B: 'ب', C: 'ج', D: 'د', E: 'هـ', F: 'و' };
export const toArDigits = (x) => String(x).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[d]);
/** Short labels are the school's own codes (8B1, 8G2, KG2-A) in both languages; long labels spell them out. */
export function clsLabel(code, lang, long = false) {
  if (!long) return code;
  const p = parseClassCode(code);
  if (!p.valid) return code;
  if (lang === 'ar') {
    if (p.kg) return `الروضة ${KG_AR[p.level] || p.level} – الشعبة ${SEC_AR[p.section] || p.section}`;
    return `الصف ${GRADE_AR[p.grade] || p.grade} – ${p.gender === 'G' ? 'بنات' : 'بنين'} ${toArDigits(p.n)} (${p.code})`;
  }
  return p.kg ? p.code : `Grade ${p.code}`;
}

export const subjName = (code, lang) => (SUBJECTS[code] ? SUBJECTS[code][lang === 'ar' ? 'ar' : 'en'] : code);
export const clsList = (codes, lang) => codes.map((c) => clsLabel(c, lang)).join(lang === 'ar' ? '، ' : ', ');
export const tint = (hex, a = '1A') => `${hex}${a}`;

export const STATUS = {
  notStarted: { tone: 'grey', icon: Circle },
  notYet: { tone: 'grey', icon: Circle },
  draft: { tone: 'blue', icon: PencilLine },
  submitted: { tone: 'indigo', icon: Send },
  submittedLate: { tone: 'amber', icon: Clock },
  late: { tone: 'amber', icon: Clock },
  overdue: { tone: 'amber', icon: AlarmClock },
  closed: { tone: 'red', icon: AlertCircle },
  missing: { tone: 'red', icon: AlertCircle },
  graded: { tone: 'green', icon: BadgeCheck },
  returned: { tone: 'green', icon: CheckCircle2 },
  revision: { tone: 'green', icon: RotateCcw },
  scheduled: { tone: 'blue', icon: CalendarClock },
};
export const TONE = {
  grey: 'bg-slate-100 text-slate-700 ring-slate-300',
  blue: 'bg-sky-50 text-sky-800 ring-sky-200',
  indigo: 'bg-ags-indigo-50 text-ags-indigo ring-indigo-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-rose-50 text-rose-800 ring-rose-200',
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
};

export function StatusChip({ status, label, size = 'md', className }) {
  const { t } = useApp();
  const s = STATUS[status] || STATUS.notStarted;
  const I = s.icon;
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full ring-1 ring-inset font-medium whitespace-nowrap', TONE[s.tone], size === 'sm' ? 'text-xs px-2 py-0.5' : size === 'lg' ? 'text-sm px-3 py-1.5' : 'text-xs px-2.5 py-1', className)}>
      <I aria-hidden="true" className={size === 'lg' ? 'w-4 h-4' : 'w-3.5 h-3.5'} />
      {label || t(`st.${status}`)}
    </span>
  );
}

export function SubjectTag({ code, className }) {
  const { lang } = useApp();
  const s = SUBJECTS[code];
  return (
    <span className={cx('inline-flex items-center gap-1.5 text-xs font-medium text-ags-slate', className)}>
      <span aria-hidden="true" className="w-2.5 h-2.5 rounded-full" style={{ background: s?.color }} />
      {subjName(code, lang)}
    </span>
  );
}

export function SubjectBadge({ code, size = 'md' }) {
  const s = SUBJECTS[code] || SUBJECTS.math; const I = s.icon;
  const dims = size === 'xl' ? 'w-20 h-20 rounded-3xl' : size === 'lg' ? 'w-14 h-14 rounded-2xl' : size === 'sm' ? 'w-8 h-8 rounded-lg' : 'w-11 h-11 rounded-xl';
  const ic = size === 'xl' ? 'w-10 h-10' : size === 'lg' ? 'w-7 h-7' : size === 'sm' ? 'w-4 h-4' : 'w-5 h-5';
  return (
    <span aria-hidden="true" className={cx('inline-flex items-center justify-center shrink-0', dims)} style={{ background: tint(s.color, '16'), color: s.color }}>
      <I className={ic} />
    </span>
  );
}

/** Friendly illustration for the early-years cards (simple shapes only). */
export function SubjectArt({ code }) {
  const s = SUBJECTS[code] || SUBJECTS.math; const c = s.color;
  const shapes = {
    math: <><circle cx="30" cy="40" r="14" fill="#D7263D" /><circle cx="62" cy="40" r="14" fill="#D7263D" /><circle cx="46" cy="66" r="14" fill="#D7263D" /><rect x="44" y="18" width="4" height="10" rx="2" fill="#5B3A1A" /></>,
    arabic: <><rect x="16" y="20" width="64" height="56" rx="10" fill="#fff" stroke={c} strokeWidth="3" /><text x="48" y="60" textAnchor="middle" fontSize="30" fill={c} fontWeight="700">ب</text></>,
    science: <><circle cx="48" cy="40" r="20" fill="#F3C52D" /><path d="M20 80 Q48 50 76 80" fill="#3FA34D" /></>,
    english: <><rect x="18" y="22" width="28" height="52" rx="4" fill={c} /><rect x="50" y="22" width="28" height="52" rx="4" fill="#F3C52D" /></>,
    islamic: <><polygon points="48,14 56,38 82,38 61,53 69,78 48,63 27,78 35,53 14,38 40,38" fill="#15803D" opacity=".85" /></>,
  };
  return (
    <svg viewBox="0 0 96 96" className="w-20 h-20" aria-hidden="true">
      <rect width="96" height="96" rx="24" fill={tint(c, '18')} />
      {shapes[code] || <circle cx="48" cy="48" r="22" fill={c} opacity=".8" />}
    </svg>
  );
}

export function Avatar({ name, size = 'md', tone = 'indigo' }) {
  const initials = (name || '?').split(/\s+/).filter((w) => w && !/^(of|and|the)$/i.test(w)).slice(0, 2).map((w) => w.replace(/^(Al-|ال)/, '')[0]).join('');
  const dims = size === 'sm' ? 'w-8 h-8 text-xs' : size === 'lg' ? 'w-12 h-12 text-base' : 'w-10 h-10 text-sm';
  const tones = { indigo: 'bg-ags-indigo-100 text-ags-indigo', gold: 'bg-ags-gold text-ags-navy', navy: 'bg-ags-navy text-ags-gold' };
  return <span aria-hidden="true" className={cx('inline-flex items-center justify-center rounded-full font-bold shrink-0', dims, tones[tone])}>{initials}</span>;
}

export function ProgressBar({ value, max = 1, tone = 'indigo', label, className, height = 'h-2' }) {
  const pct = max ? clamp(value / max, 0, 1) : 0;
  const [shown, setShown] = useState(0);
  useEffect(() => { const id = requestAnimationFrame(() => setShown(pct)); return () => cancelAnimationFrame(id); }, [pct]);
  const fills = { indigo: 'bg-ags-indigo', gold: 'bg-ags-gold', green: 'bg-emerald-600', amber: 'bg-amber-500' };
  return (
    <div role="progressbar" aria-valuemin={0} aria-valuemax={max} aria-valuenow={value} aria-label={label} className={cx('w-full rounded-full bg-slate-200/80 overflow-hidden', height, className)}>
      <div className={cx('h-full rounded-full transition-[width] duration-700 ease-out', fills[tone])} style={{ width: `${shown * 100}%` }} />
    </div>
  );
}

export function Segmented({ options, value, onChange, ariaLabel, dark = false, muted = false, size = 'md', full = false, className }) {
  const { dir } = useApp();
  const refs = useRef([]);
  const onKey = (e) => {
    const i = options.findIndex((o) => o.value === value);
    let d = 0;
    if (e.key === 'ArrowRight') d = dir === 'rtl' ? -1 : 1;
    if (e.key === 'ArrowLeft') d = dir === 'rtl' ? 1 : -1;
    if (e.key === 'ArrowDown') d = 1;
    if (e.key === 'ArrowUp') d = -1;
    if (!d) return;
    e.preventDefault();
    const n = (i + d + options.length) % options.length;
    onChange(options[n].value); refs.current[n]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={ariaLabel} onKeyDown={onKey}
      className={cx('inline-flex items-stretch rounded-xl p-1 gap-1', dark ? 'bg-white/10 ring-1 ring-white/15' : muted ? 'bg-slate-100 ring-1 ring-slate-200/70' : 'bg-white ring-1 ring-slate-200', full && 'w-full', className)}>
      {options.map((o, i) => {
        const active = o.value === value; const I = o.icon;
        return (
          <button key={o.value} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={active} tabIndex={active ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cx('inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors whitespace-nowrap', full && 'flex-1',
              size === 'lg' ? 'px-4 py-2 text-[0.95rem] min-h-[2.6rem]' : size === 'sm' ? 'px-2.5 py-1 text-sm min-h-[2.1rem]' : 'px-3 py-1.5 text-sm min-h-[2.4rem]',
              dark ? (active ? 'bg-ags-gold text-ags-navy shadow' : 'text-white/85 hover:bg-white/10 hover:text-white')
                : (active ? 'bg-ags-indigo text-white shadow-sm' : 'text-ags-slate hover:bg-ags-indigo-50 hover:text-ags-indigo'))}>
            {I && <I aria-hidden="true" className="w-4 h-4 shrink-0" />}
            <span>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Switch({ checked, onChange, label, hint, id }) {
  const sid = useMemo(() => id || uid('sw'), [id]);
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <label htmlFor={sid} className="font-medium text-ags-navy text-sm cursor-pointer">{label}</label>
        {hint && <p className="hint mt-0.5">{hint}</p>}
      </div>
      <button id={sid} type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)}
        className={cx('relative shrink-0 w-12 h-7 rounded-full transition-colors', checked ? 'bg-ags-indigo' : 'bg-slate-300')}>
        <span className={cx('absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-all', checked ? 'start-6' : 'start-1')} />
      </button>
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, size = 'md', icon: I }) {
  const ref = useRef(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;
  const titleId = useMemo(() => uid('mt'), []);
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement;
    const el = ref.current;
    const list = () => [...el.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled);
    el.focus();
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); closeRef.current(); }
      if (e.key === 'Tab') {
        const f = list(); if (!f.length) return;
        if (e.shiftKey && (document.activeElement === f[0] || document.activeElement === el)) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    const ov = document.body.style.overflow; document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ov; if (prev && prev.focus) prev.focus(); };
  }, [open]);
  const { t } = useApp();
  if (!open) return null;
  const widths = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' };
  return (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-6">
      <div className="absolute inset-0 bg-ags-navy/50 backdrop-blur-[2px]" onClick={() => closeRef.current()} aria-hidden="true" />
      <div ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className={cx('relative w-full bg-white sm:rounded-2xl rounded-t-2xl shadow-2xl ags-fade-up flex flex-col max-h-[92vh]', widths[size])}>
        <div className="flex items-center gap-3 px-5 sm:px-6 py-4 border-b border-slate-100">
          {I && <span className="w-9 h-9 rounded-xl bg-ags-indigo-50 text-ags-indigo inline-flex items-center justify-center"><I className="w-5 h-5" aria-hidden="true" /></span>}
          <h2 id={titleId} className="text-lg font-bold text-ags-navy flex-1">{title}</h2>
          <button type="button" className="btn btn-ghost btn-icon" onClick={() => closeRef.current()} aria-label={t('close')}><X className="w-5 h-5" aria-hidden="true" /></button>
        </div>
        <div className="px-5 sm:px-6 py-5 overflow-y-auto">{children}</div>
        {footer && <div className="px-5 sm:px-6 py-4 border-t border-slate-100 flex flex-wrap justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

export function StatCard({ icon: I, label, value, tone = 'indigo', hint, onClick, size = 'md' }) {
  const tones = { indigo: 'bg-ags-indigo-50 text-ags-indigo', gold: 'bg-ags-gold-100 text-ags-navy', amber: 'bg-amber-50 text-amber-700', green: 'bg-emerald-50 text-emerald-700', red: 'bg-rose-50 text-rose-700', grey: 'bg-slate-100 text-slate-600' };
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} onClick={onClick} className={cx('card text-start w-full flex items-center gap-4 transition-shadow', size === 'lg' ? 'p-5 sm:p-6' : size === 'sm' ? 'p-3' : 'p-4', onClick && 'hover:shadow-md')}>
      <span aria-hidden="true" className={cx('inline-flex items-center justify-center shrink-0', tones[tone], size === 'lg' ? 'w-14 h-14 rounded-2xl' : size === 'sm' ? 'w-9 h-9 rounded-lg' : 'w-11 h-11 rounded-xl')}>
        <I className={size === 'lg' ? 'w-7 h-7' : size === 'sm' ? 'w-4 h-4' : 'w-5 h-5'} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cx('block font-bold text-ags-navy tabular leading-none', size === 'lg' ? 'text-3xl' : size === 'sm' ? 'text-xl' : 'text-2xl')}>{value}</span>
        <span className={cx('block text-ags-slate mt-1.5 leading-snug', size === 'lg' ? 'text-base' : 'text-sm')}>{label}</span>
        {hint && <span className="block text-xs text-ags-slate/90 mt-0.5">{hint}</span>}
      </span>
    </Tag>
  );
}

export function EmptyState({ icon: I = Inbox, title, body, action }) {
  return (
    <div className="text-center py-8 px-4">
      <span className="mx-auto mb-3 w-12 h-12 rounded-2xl bg-ags-indigo-50 text-ags-indigo inline-flex items-center justify-center"><I className="w-6 h-6" aria-hidden="true" /></span>
      <p className="font-medium text-ags-navy">{title}</p>
      {body && <p className="text-sm text-ags-slate mt-1">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ViewSkeleton() {
  const { t } = useApp();
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">{t('loading')}</span>
      <div className="shimmer h-8 w-64 rounded-lg mb-2" />
      <div className="shimmer h-4 w-80 max-w-full rounded mb-7" />
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {[0, 1, 2, 3].map((i) => <div key={i} className="card p-4 flex gap-3 items-center"><div className="shimmer w-11 h-11 rounded-xl" /><div className="flex-1"><div className="shimmer h-6 w-10 rounded mb-2" /><div className="shimmer h-3 w-24 rounded" /></div></div>)}
      </div>
      {[0, 1, 2].map((i) => <div key={i} className="card p-4 mb-3 flex gap-4 items-center"><div className="shimmer w-11 h-11 rounded-xl" /><div className="flex-1"><div className="shimmer h-4 w-1/2 rounded mb-2" /><div className="shimmer h-3 w-1/3 rounded" /></div><div className="shimmer h-6 w-20 rounded-full" /></div>)}
    </div>
  );
}

export function Toasts({ toasts, dismiss }) {
  const { t } = useApp();
  const icons = { success: CheckCircle2, info: Info, warn: AlertTriangle };
  const tones = { success: 'text-emerald-600', info: 'text-ags-indigo', warn: 'text-amber-600' };
  return (
    <div aria-live="polite" role="status" className="fixed z-[80] bottom-24 lg:bottom-6 inset-x-0 flex flex-col items-center gap-2 px-4 pointer-events-none">
      {toasts.map((x) => {
        const I = icons[x.kind] || Info;
        return (
          <div key={x.id} className="ags-toast pointer-events-auto max-w-lg w-full sm:w-auto bg-ags-navy text-white rounded-xl shadow-2xl ps-4 pe-2 py-2.5 flex items-center gap-3 on-dark">
            <I aria-hidden="true" className={cx('w-5 h-5 shrink-0', x.kind === 'success' ? 'text-emerald-300' : x.kind === 'warn' ? 'text-amber-300' : 'text-ags-gold')} />
            <span className="text-sm flex-1">{x.msg}</span>
            {x.action && <button type="button" className="btn btn-sm btn-gold" onClick={() => { x.action.onClick(); dismiss(x.id); }}>{x.action.label}</button>}
            <button type="button" className="btn btn-icon text-white/80 hover:bg-white/10" onClick={() => dismiss(x.id)} aria-label={t('dismiss')}><X aria-hidden="true" className="w-4 h-4" /></button>
            <span className={cx('sr-only', tones[x.kind])} />
          </div>
        );
      })}
    </div>
  );
}

/** Numbers that count up gently when they first appear (instant with reduced motion). */
export function CountUp({ value, format = (v) => v }) {
  const { settings } = useApp();
  const still = settings.reduceMotion || (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [v, setV] = useState(still ? value : 0);
  useEffect(() => {
    if (still) { setV(value); return undefined; }
    let raf; const t0 = performance.now();
    const step = (tm) => { const p = Math.min(1, (tm - t0) / 700); setV(value * (1 - (1 - p) ** 3)); if (p < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, still]);
  return <span className="tabular">{format(v)}</span>;
}

/** A horizontal bar that grows from zero. */
export function Bar({ value, open = false }) {
  const [w, setW] = useState(0);
  useEffect(() => { const id = requestAnimationFrame(() => setW(clamp(value, 0, 1))); return () => cancelAnimationFrame(id); }, [value]);
  return <span className={cx('block h-full rounded-e transition-[width] duration-700 ease-out', open ? 'bg-ags-indigo/60' : 'bg-ags-indigo')} style={{ width: `${w * 100}%` }} />;
}

/** Brand banner used at the top of each home screen. */
export function Hero({ children, className }) {
  return (
    <section className={cx('hero on-dark p-6 sm:p-8 mb-8', className)}>
      <div aria-hidden="true" className="hero-pattern" />
      <div aria-hidden="true" className="hero-glow" />
      <div className="relative">{children}</div>
    </section>
  );
}

/** Calm celebration on hand-in: a drawn check, one soft ring and a few sparkles. */
export function SuccessCheck({ early = false }) {
  const sparks = [[-64, -44], [66, -48], [-82, 14], [84, 18], [-38, 62], [42, 64]];
  return (
    <div className="relative w-28 h-28 mx-auto" aria-hidden="true">
      <span className={cx('absolute inset-2 rounded-full ags-ring', early ? 'bg-amber-300/50' : 'bg-emerald-300/50')} />
      {sparks.map(([dx, dy], i) => (
        <span key={i} className="ags-spark absolute left-1/2 top-1/2 -ml-1.5 -mt-1.5 w-3 h-3" style={{ '--dx': `${dx}px`, '--dy': `${dy}px`, animationDelay: `${0.35 + i * 0.05}s` }}>
          <svg viewBox="0 0 10 10" className="w-3 h-3"><polygon points="5,0 6.2,3.8 10,3.8 7,6.1 8.1,10 5,7.6 1.9,10 3,6.1 0,3.8 3.8,3.8" fill={BRAND.gold} /></svg>
        </span>
      ))}
      {early ? (
        <svg viewBox="0 0 100 100" className="relative w-28 h-28 ags-star">
          <polygon points="50,6 61,38 95,38 67,58 78,92 50,72 22,92 33,58 5,38 39,38" fill={BRAND.gold} stroke={BRAND.goldHover} strokeWidth="2" strokeLinejoin="round" />
          <path d="M34 52 l11 11 l22 -24" fill="none" stroke={BRAND.navy} strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" className="ags-draw-check" />
        </svg>
      ) : (
        <svg viewBox="0 0 56 56" className="relative w-28 h-28">
          <circle cx="28" cy="28" r="24" fill="#ECFDF5" />
          <circle cx="28" cy="28" r="24" fill="none" stroke="#059669" strokeWidth="3" className="ags-draw-circle" />
          <path d="M17 29 l7.5 7.5 l15 -16" fill="none" stroke="#059669" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" className="ags-draw-check" />
        </svg>
      )}
    </div>
  );
}

