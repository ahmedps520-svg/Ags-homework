// AGS Homework Hub — web app shell: sign-in gate, routing, header, settings.
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { Settings, LogOut, KeyRound, LayoutDashboard, PlusCircle, BarChart3, Users, School } from 'lucide-react';
import { GLOBAL_CSS } from './styles.js';
import { makeI18n, cx, uid } from './i18n.js';
import { AppCtx, useApp, Segmented, Switch, Modal, Toasts, ViewSkeleton, Avatar, personName, teacherLabel, clsList } from './ui.jsx';
import { get, post } from './api.js';
import { Login, Setup, ChangePassword } from './pages/auth.jsx';
import { StudentHome, AssignmentPage } from './pages/student.jsx';
import { TeacherHome, SetHomework, ClassView, MarkView, Progress } from './pages/teacher.jsx';
import { AdminOverview, People, Classes } from './pages/admin.jsx';

const TEXT_SIZES = { s: '87.5%', m: '100%', l: '112.5%', xl: '125%' };
const store = {
  get: (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private mode */ } },
};
function parseHash() {
  const parts = (window.location.hash || '#/').slice(1).split('/').filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
  return { name: parts[0] || 'home', a: parts[1], b: parts[2] };
}

function Logo() {
  const { t } = useApp();
  return (
    <a href="#/" className="flex items-center gap-3 min-w-0 rounded-lg">
      <img src="/ags-logo.webp" alt={t('app.school')} className="h-11 sm:h-14 w-auto object-contain shrink-0" />
      <span aria-hidden="true" className="hidden sm:block w-px h-8 bg-slate-200" />
      <span className="hidden sm:block font-bold text-ags-navy text-[1.05rem] whitespace-nowrap">{t('app.name')}</span>
    </a>
  );
}

function LangToggle() {
  const { lang, setLang, t } = useApp();
  return (
    <div role="group" aria-label={t('lang.label')} className="inline-flex rounded-xl bg-slate-100 ring-1 ring-slate-200/70 p-1">
      {[['en', 'EN', 'English'], ['ar', 'ع', 'العربية']].map(([code, short, full]) => (
        <button key={code} type="button" lang={code} aria-pressed={lang === code} aria-label={full} onClick={() => setLang(code)}
          className={cx('min-w-[2.4rem] min-h-[2.1rem] px-2 rounded-lg text-sm font-bold transition-all', lang === code ? 'bg-white text-ags-indigo shadow-sm ring-1 ring-slate-200' : 'text-ags-slate hover:text-ags-navy')}>{short}</button>
      ))}
    </div>
  );
}

const NAV = {
  teacher: [['home', '/', 'tt.home', LayoutDashboard], ['create', '/create', 'tt.create', PlusCircle], ['progress', '/progress', 'tt.progress', BarChart3]],
  admin: [['home', '/', 'nav.overview', School], ['people', '/people', 'nav.people', Users], ['classes', '/classes', 'nav.classes', LayoutDashboard]],
};
const ACTIVE = { home: 'home', hw: 'home', class: 'home', mark: 'home', create: 'create', progress: 'progress', people: 'people', classes: 'classes' };

function NavTabs() {
  const { t, me, route } = useApp();
  const items = me && NAV[me.user.role];
  if (!items) return null;
  const active = ACTIVE[route.name] || 'home';
  return (
    <nav aria-label={t('nav.main')} className="scroll-x">
      <div className="flex gap-1.5 w-max">
        {items.map(([id, href, k, I]) => (
          <a key={id} href={`#${href}`} aria-current={active === id ? 'page' : undefined}
            className={cx('inline-flex items-center gap-2 rounded-xl px-3 sm:px-3.5 py-2 text-[0.92rem] sm:text-[0.95rem] font-medium whitespace-nowrap min-h-[2.6rem] transition-colors', active === id ? 'bg-ags-indigo text-white shadow-sm' : 'text-ags-navy hover:bg-slate-100')}>
            <I aria-hidden="true" className="hidden sm:block w-4 h-4" />{t(k)}
          </a>
        ))}
      </div>
    </nav>
  );
}

function TopBar({ onSettings }) {
  const { t, me, lang } = useApp();
  const u = me?.user;
  const who = u ? (u.role === 'teacher' ? teacherLabel(u, lang) : personName(u, lang)) : '';
  return (
    <header className="sticky top-0 z-50 bg-white/95 backdrop-blur border-b border-slate-200/70 shadow-[0_10px_30px_-24px_rgba(32,31,60,.45)]">
      <div className="max-w-6xl mx-auto flex items-center gap-3 px-4 h-[4.75rem]">
        <Logo />
        <div className="hidden md:flex flex-1 justify-center"><NavTabs /></div>
        <div className="ms-auto md:ms-0 flex items-center gap-1.5">
          <LangToggle />
          {u && (
            <button type="button" onClick={onSettings} className="btn btn-ghost !px-2 gap-2" aria-label={`${t('settings')} — ${who}`}>
              <Avatar name={personName(u, 'en')} size="sm" tone="gold" />
              <span className="hidden lg:block text-sm text-ags-navy max-w-[11rem] truncate">{who}</span>
              <Settings aria-hidden="true" className="w-4 h-4 text-ags-slate" />
            </button>
          )}
        </div>
      </div>
      {u && NAV[u.role] && <div className="md:hidden px-4 pb-3"><NavTabs /></div>}
      <div aria-hidden="true" className="h-[3px] bg-gradient-to-r from-ags-indigo via-ags-gold to-ags-indigo" />
    </header>
  );
}

function SettingsModal({ open, onClose, onPassword }) {
  const { t, lang, setLang, settings, setSettings, me, signOut } = useApp();
  const u = me?.user;
  return (
    <Modal open={open} onClose={onClose} title={t('settings')} icon={Settings} size="sm" footer={<button type="button" className="btn btn-primary" onClick={onClose}>{t('close')}</button>}>
      <div className="space-y-6">
        {u && (
          <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
            <Avatar name={personName(u, 'en')} tone="gold" />
            <div className="min-w-0"><p className="font-bold text-ags-navy truncate">{u.role === 'teacher' ? teacherLabel(u, lang) : personName(u, lang)}</p>
              <p className="text-sm text-ags-slate"><span dir="ltr">{u.username}</span> · {t(`role.${u.role}`)}{me.classes?.length ? ` · ${clsList(me.classes, lang)}` : ''}</p></div>
          </div>
        )}
        <div><p className="label">{t('lang.label')}</p><Segmented full ariaLabel={t('lang.label')} value={lang} onChange={setLang} options={[{ value: 'en', label: 'English' }, { value: 'ar', label: 'العربية' }]} /></div>
        <div><p className="label">{t('settings.textSize')}</p>
          <Segmented full ariaLabel={t('settings.textSize')} value={settings.textSize} onChange={(v) => setSettings((s) => ({ ...s, textSize: v }))}
            options={[{ value: 's', label: t('settings.size.s') }, { value: 'm', label: t('settings.size.m') }, { value: 'l', label: t('settings.size.l') }, { value: 'xl', label: t('settings.size.xl') }]} /></div>
        <Switch checked={settings.reduceMotion} onChange={(v) => setSettings((s) => ({ ...s, reduceMotion: v }))} label={t('settings.motion')} hint={t('settings.motion.hint')} />
        {u && (
          <div className="flex flex-wrap gap-2 pt-4 border-t border-slate-100">
            <button type="button" className="btn btn-secondary" onClick={() => { onClose(); onPassword(); }}><KeyRound aria-hidden="true" className="w-4 h-4" />{t('x.changePassword')}</button>
            <button type="button" className="btn btn-ghost" onClick={() => { onClose(); signOut(); }}><LogOut aria-hidden="true" className="w-4 h-4 flip-rtl" />{t('x.signOut')}</button>
          </div>
        )}
      </div>
    </Modal>
  );
}

function Footer() {
  const { t } = useApp();
  return (
    <footer className="max-w-5xl mx-auto mt-14 pt-5 border-t border-slate-200 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-ags-slate">
      <span>{t('app.school')}</span><span aria-hidden="true">·</span><span className="font-medium text-ags-indigo">{t('app.name')}</span>
    </footer>
  );
}

export default function App() {
  const [lang, setLangState] = useState(() => store.get('ags-lang', (navigator.language || '').toLowerCase().startsWith('ar') ? 'ar' : 'en'));
  const [me, setMe] = useState(undefined); // undefined while loading, null when signed out
  const [setup, setSetup] = useState(null);
  const [route, setRoute] = useState(parseHash);
  const [now, setNow] = useState(() => Date.now());
  const [toasts, setToasts] = useState([]);
  const [settings, setSettings] = useState(() => store.get('ags-settings', { textSize: 'm', reduceMotion: false }));
  const [modal, setModal] = useState(null);
  const i18n = useMemo(() => makeI18n(lang), [lang]);
  const { t, fmt, dir } = i18n;

  const loadMe = useCallback(async () => {
    try {
      const m = await get('/api/me');
      if (m.user) { setMe(m); if (m.user.lang) { setLangState(m.user.lang); store.set('ags-lang', m.user.lang); } }
      else { setMe(null); setSetup(await get('/api/setup')); }
    } catch { setMe(null); }
  }, []);
  useEffect(() => { loadMe(); }, [loadMe]);
  useEffect(() => { const on = () => { setRoute(parseHash()); setNow(Date.now()); window.scrollTo({ top: 0 }); }; window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  useEffect(() => { const on = () => setMe(null); window.addEventListener('ags:signed-out', on); return () => window.removeEventListener('ags:signed-out', on); }, []);
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(id); }, []);
  useEffect(() => { document.documentElement.lang = lang; document.documentElement.dir = dir; document.title = lang === 'ar' ? 'منصة الواجبات — مدارس الأجيال المتطورة العالمية' : 'AGS Homework Hub'; }, [lang, dir]);
  useEffect(() => { document.documentElement.style.fontSize = TEXT_SIZES[settings.textSize] || '100%'; store.set('ags-settings', settings); }, [settings]);

  const toast = useCallback((msg, opts = {}) => {
    const id = uid('t');
    setToasts((ts) => [...ts.slice(-2), { id, msg, ...opts }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), opts.action ? 7000 : 4500);
  }, []);
  const navigate = useCallback((path) => { if (window.location.hash === `#${path}`) { setRoute(parseHash()); setNow(Date.now()); } else window.location.hash = path; }, []);
  const setLang = (l) => { setLangState(l); store.set('ags-lang', l); if (me?.user) post('/api/me/lang', { lang: l }).catch(() => {}); };
  const signOut = async () => { await post('/api/auth/logout').catch(() => {}); setMe(null); setSetup(null); window.location.hash = '/'; toast(t('x.signedOut'), { kind: 'info' }); };
  const errMsg = (e) => { const k = `err.${e?.code}`; return t.has(k) ? t(k, { detail: e?.detail || '' }) : t('err.server_error'); };

  const ctx = { lang, setLang, t, fmt, dir, now, me, setMe, reloadMe: loadMe, stage: me?.stage || 'middle', route, navigate, toast, errMsg, settings, setSettings, signOut };

  let content;
  if (me === undefined) content = <div className="max-w-3xl mx-auto"><ViewSkeleton /></div>;
  else if (!me) content = setup?.needed ? <Setup configured={setup.configured} onDone={(m) => { setToasts([]); setMe(m); navigate('/'); }} /> : <Login onDone={(m) => { setToasts([]); setMe(m); if (m.user.lang) setLangState(m.user.lang); navigate('/'); }} />;
  else if (me.user.mustChangePassword) content = <ChangePassword forced onDone={(m) => setMe(m)} />;
  else {
    const role = me.user.role; const r = route;
    if (role === 'student') content = r.name === 'hw' && r.a ? <AssignmentPage key={r.a} id={r.a} /> : <StudentHome />;
    else if (role === 'teacher') {
      content = r.name === 'create' ? <SetHomework />
        : r.name === 'class' && r.a ? <ClassView key={`${r.a}${r.b}`} id={r.a} cls={r.b} />
          : r.name === 'mark' && r.a && r.b ? <MarkView key={`${r.a}${r.b}`} id={r.a} sid={r.b} />
            : r.name === 'progress' ? <Progress key={r.a || 'x'} cls={r.a} />
              : <TeacherHome />;
    } else content = r.name === 'people' ? <People /> : r.name === 'classes' ? <Classes /> : <AdminOverview />;
  }

  return (
    <AppCtx.Provider value={ctx}>
      <style>{GLOBAL_CSS}</style>
      <div className={cx('ags-root', settings.reduceMotion && 'reduce-motion')} dir={dir} lang={lang}>
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:start-2 focus:z-[100] btn btn-gold">{t('skip')}</a>
        <TopBar onSettings={() => setModal('settings')} />
        <main id="main" tabIndex={-1} className="px-4 sm:px-6 py-6 sm:py-8 pb-24">
          <div key={`${route.name}${route.a || ''}${route.b || ''}${me ? me.user.id : ''}`} className="ags-fade-up">{content}</div>
          <Footer />
        </main>
        <Toasts toasts={toasts} dismiss={(id) => setToasts((ts) => ts.filter((x) => x.id !== id))} />
        <SettingsModal open={modal === 'settings'} onClose={() => setModal(null)} onPassword={() => setModal('password')} />
        <Modal open={modal === 'password'} onClose={() => setModal(null)} title={t('x.changePassword')} icon={KeyRound} size="sm">
          {modal === 'password' && <ChangePassword onDone={(m) => { setMe(m); setModal(null); toast(t('x.passwordChanged'), { kind: 'success' }); }} />}
        </Modal>
      </div>
    </AppCtx.Provider>
  );
}
