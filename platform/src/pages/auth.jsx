// Sign in, first-run setup and password change.
import React, { useState } from 'react';
import { Eye, EyeOff, LogIn, KeyRound, ShieldCheck, AlertCircle, Loader2 } from 'lucide-react';
import { useApp } from '../ui.jsx';
import { post } from '../api.js';
import { cx } from '../i18n.js';

function Field({ id, label, hint, error, ...props }) {
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <input id={id} className={cx('input', error && 'input-error')} aria-invalid={!!error} aria-describedby={hint ? `${id}-h` : undefined} {...props} />
      {hint && <p id={`${id}-h`} className="hint mt-1">{hint}</p>}
    </div>
  );
}
function PasswordField({ id, label, hint, value, onChange, autoComplete }) {
  const { t } = useApp();
  const [show, setShow] = useState(false);
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <div className="relative">
        <input id={id} type={show ? 'text' : 'password'} className="input pe-12" dir="ltr" value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} required />
        <button type="button" className="absolute inset-y-0 end-0 px-3 text-ags-slate hover:text-ags-navy rounded-e-xl" onClick={() => setShow((v) => !v)} aria-label={show ? t('x.hidePassword') : t('x.showPassword')} aria-pressed={show}>
          {show ? <EyeOff aria-hidden="true" className="w-5 h-5" /> : <Eye aria-hidden="true" className="w-5 h-5" />}
        </button>
      </div>
      {hint && <p className="hint mt-1">{hint}</p>}
    </div>
  );
}
function ErrorBox({ text }) {
  if (!text) return null;
  return <p role="alert" className="rounded-xl bg-rose-50 ring-1 ring-rose-200 text-rose-900 px-3 py-2.5 text-sm flex gap-2"><AlertCircle aria-hidden="true" className="w-4 h-4 mt-0.5 shrink-0" />{text}</p>;
}
function Card({ icon: I, title, sub, children }) {
  return (
    <div className="max-w-md mx-auto">
      <div className="card p-6 sm:p-8 ags-fade-up">
        <div className="text-center mb-6">
          <img src="/ags-logo.webp" alt="" className="h-20 w-auto mx-auto mb-4" />
          <h1 className="text-2xl font-bold text-ags-navy flex items-center justify-center gap-2"><I aria-hidden="true" className="w-6 h-6 text-ags-indigo" />{title}</h1>
          {sub && <p className="text-ags-slate mt-2">{sub}</p>}
        </div>
        {children}
      </div>
    </div>
  );
}

export function Login({ onDone }) {
  const { t, errMsg } = useApp();
  const [username, setUsername] = useState(''); const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { onDone(await post('/api/auth/login', { username: username.trim(), password })); }
    catch (err) { setError(errMsg(err)); setPassword(''); }
    setBusy(false);
  };
  return (
    <Card icon={LogIn} title={t('x.signInTitle')} sub={t('x.signInSub')}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field id="lg-u" label={t('x.username')} value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} dir="ltr" required />
        <PasswordField id="lg-p" label={t('x.password')} value={password} onChange={setPassword} autoComplete="current-password" />
        <ErrorBox text={error} />
        <button type="submit" className="btn btn-primary btn-lg w-full" disabled={busy || !username || !password}>
          {busy ? <Loader2 aria-hidden="true" className="w-5 h-5 animate-spin" /> : <LogIn aria-hidden="true" className="w-5 h-5 flip-rtl" />}{t('x.signIn')}
        </button>
        <p className="hint text-center">{t('x.signInHelp')}</p>
      </form>
    </Card>
  );
}

export function Setup({ configured, onDone }) {
  const { t, errMsg } = useApp();
  const [f, setF] = useState({ token: '', nameEn: '', nameAr: '', username: '', password: '', confirm: '' });
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target ? e.target.value : e }));
  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (f.password.length < 10) return setError(t('x.pwTooShort10'));
    if (f.password !== f.confirm) return setError(t('x.pwMismatch'));
    setBusy(true);
    try { onDone(await post('/api/setup', { token: f.token.trim(), nameEn: f.nameEn, nameAr: f.nameAr, username: f.username.trim(), password: f.password })); }
    catch (err) { setError(errMsg(err)); }
    setBusy(false);
  };
  return (
    <Card icon={ShieldCheck} title={t('x.setupTitle')} sub={t('x.setupSub')}>
      {!configured && <ErrorBox text={t('x.setupNotConfigured')} />}
      <form onSubmit={submit} className="space-y-4 mt-2" noValidate>
        <Field id="su-t" label={t('x.setupCode')} hint={t('x.setupCodeHint')} value={f.token} onChange={set('token')} autoComplete="off" dir="ltr" required />
        <Field id="su-ne" label={t('x.nameEn')} value={f.nameEn} onChange={set('nameEn')} placeholder={t('ad.user')} dir="ltr" required />
        <Field id="su-na" label={t('x.nameAr')} value={f.nameAr} onChange={set('nameAr')} dir="rtl" />
        <Field id="su-u" label={t('x.username')} hint={t('x.usernameHint')} value={f.username} onChange={set('username')} autoComplete="username" autoCapitalize="none" dir="ltr" required />
        <PasswordField id="su-p" label={t('x.password')} hint={t('x.pwHint10')} value={f.password} onChange={set('password')} autoComplete="new-password" />
        <PasswordField id="su-c" label={t('x.confirmPassword')} value={f.confirm} onChange={set('confirm')} autoComplete="new-password" />
        <ErrorBox text={error} />
        <button type="submit" className="btn btn-primary btn-lg w-full" disabled={busy || !configured}>{busy && <Loader2 aria-hidden="true" className="w-5 h-5 animate-spin" />}{t('x.setupDo')}</button>
      </form>
    </Card>
  );
}

export function ChangePassword({ forced = false, onDone }) {
  const { t, errMsg } = useApp();
  const [f, setF] = useState({ current: '', next: '', confirm: '' });
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const submit = async (e) => {
    e.preventDefault(); setError('');
    if (f.next.length < 8) return setError(t('x.pwTooShort'));
    if (f.next !== f.confirm) return setError(t('x.pwMismatch'));
    setBusy(true);
    try { onDone(await post('/api/me/password', { current: f.current, next: f.next })); }
    catch (err) { setError(errMsg(err)); }
    setBusy(false);
  };
  const form = (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <PasswordField id="cp-c" label={forced ? t('x.tempPassword') : t('x.currentPassword')} value={f.current} onChange={set('current')} autoComplete="current-password" />
      <PasswordField id="cp-n" label={t('x.newPassword')} hint={t('x.pwHint')} value={f.next} onChange={set('next')} autoComplete="new-password" />
      <PasswordField id="cp-r" label={t('x.confirmPassword')} value={f.confirm} onChange={set('confirm')} autoComplete="new-password" />
      <ErrorBox text={error} />
      <button type="submit" className="btn btn-primary btn-lg w-full" disabled={busy}>{busy && <Loader2 aria-hidden="true" className="w-5 h-5 animate-spin" />}{t('x.savePassword')}</button>
    </form>
  );
  return forced ? <Card icon={KeyRound} title={t('x.firstPwTitle')} sub={t('x.firstPwSub')}>{form}</Card> : form;
}
