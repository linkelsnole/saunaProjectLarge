import { Check, Eye, EyeOff } from 'lucide-react';
import { ModuleSettings } from './ModuleSettings';
import { controllerRequest } from './controllerRequest';
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { fetchWithAuth } from '@/api/authApi';
import { validPassword } from '@/api/userManagementApi';
import { Dialog, DialogContent, DialogTitle } from '@/shared/ui/dialog';
import { UserManagementContent } from './UserManagementDialog';

import { primary, input } from './accountControls';
import './account.css';

interface Profile { fullName: string; phone: string; email: string }
interface Mail { mailHost: string; mailPort: number; mailBox: string; mailSecur: string; mailToSend: string; mailNotifycation: boolean }
type Tab = 'general' | 'mail' | 'users' | 'settings';
const action = primary + ' account-action';

async function request(path: string, method = 'GET', body?: unknown) {
  const response = await fetchWithAuth('/api/v1/' + path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.message || error?.error || 'HTTP ' + response.status);
  }
  return response.status === 204 ? null : response.json();
}

function Field({ label, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const { t } = useTranslation();
  if (props.type === 'password') {
    const hint = t(visible ? 'users.hidePassword' : 'users.showPassword');
    return <div className="account-label">
      <label htmlFor={id}>{label}</label>
      <div className="relative">
        <input {...props} id={id} type={visible ? 'text' : 'password'} data-password-field
          className={input + ' account-field w-full pr-12'}/>
        <button type="button" aria-label={hint + ' · ' + label} title={hint}
          className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-xl text-neutral-500 hover:text-neutral-900 focus-visible:outline-2"
          onClick={() => setVisible(v => !v)}>
          {visible ? <EyeOff size={18}/> : <Eye size={18}/>}
        </button>
      </div>
    </div>;
  }
  return <label className="account-label">{label}<input {...props} className={input + " account-field"}/></label>;
}

function AccountForm({ title, save, children, disabled = false }: {
  title?: string; save: (form: FormData) => Promise<void>; children: ReactNode; disabled?: boolean;
}) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [failed, setFailed] = useState(false);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const element = e.currentTarget;
    const values = new FormData(element);
    setBusy(true); setMessage('');
    try {
      await save(values);
      element.querySelectorAll<HTMLInputElement>('input[data-password-field]').forEach(input => { input.value = ''; });
      setFailed(false);
      setMessage(t('account.saved'));
    }
    catch (err) { setFailed(true); setMessage(err instanceof Error ? err.message : t('account.error')); }
    finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="account-card" onChange={() => setMessage('')}>
    {title && <h3 className="account-heading">{title}</h3>}
    <fieldset disabled={busy || disabled} className="grid min-w-0 gap-4">
      {children}
      <button className={action} type="submit">{t('account.save')}</button>
    </fieldset>
    {message && <p role="status" className={failed ? 'text-sm text-red-700' : 'text-sm text-emerald-700'}>{message}</p>}
  </form>;
}

const text = (data: FormData, key: string) => String(data.get(key) ?? '');
function Editor({ tab }: { tab: 'general' | 'mail' }) {
  const { t } = useTranslation();
  const { username, role, logout } = useAuth();
  const [profile, setProfile] = useState<Profile>();
  const [mail, setMail] = useState<Mail>();
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    (tab === 'general' ? request('account/profile') : controllerRequest('mail'))
      .then(data => { if (active) { if (tab === 'general') setProfile(data); else setMail(data); } })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [tab, attempt]);
  if (error) return <div role="alert">{error} <button className={action} onClick={() => setAttempt(n => n + 1)}>{t('account.retry')}</button></div>;
  if (tab === 'mail' && mail) return <AccountForm save={async values => {
    const update = { mailHost:text(values,'host').trim(), mailPort:Number(values.get('port')), mailBox:text(values,'login').trim(),
      mailPass:text(values,'password'), mailSecur:text(values,'security'), mailToSend:text(values,'recipient').trim() };
    const saved: Mail = await controllerRequest('mail','POST',update);
    setMail(saved);
    if (saved.mailHost !== update.mailHost || saved.mailPort !== update.mailPort || saved.mailBox !== update.mailBox ||
        saved.mailSecur !== update.mailSecur || saved.mailToSend !== update.mailToSend) throw new Error('При проверке сервер вернул другие параметры почты.');
    const enable = values.has('enable');
    if (saved.mailNotifycation !== enable) {
      try {
        const updated: Mail = await controllerRequest('mail/enable?enable=' + enable, 'POST');
        setMail(updated);
        if (updated.mailNotifycation !== enable) throw new Error();
      } catch {
        throw new Error('Параметры почты сохранены. Сервер не подтвердил изменение рассылки.');
      }
    }
  }}>
    <div className="account-mail-layout">
      <fieldset>
        <legend className="account-heading">{t('account.mail')}</legend>
        <div className="account-mail-fields">
          <Field name="host" label={t('account.server')} defaultValue={mail.mailHost} required maxLength={253}/>
          <Field name="port" label={t('account.port')} type="number" min={1} max={65535} defaultValue={mail.mailPort} required/>
          <Field name="login" label={t('account.login')} defaultValue={mail.mailBox} maxLength={254}/>
          <Field name="password" label={t('account.smtpPassword')} type="password" autoComplete="new-password" maxLength={1024} placeholder="Оставьте пустым, чтобы сохранить текущий"/>
        </div>
      </fieldset>
      <fieldset>
        <legend className="account-heading">{t('account.recipients')}</legend>
        <div className="account-mail-addresses">
          <Field type="email" autoComplete="email" name="recipient" label={t('account.address')} defaultValue={mail.mailToSend} required/>
          <label className="account-label">Защита соединения<select className={input} name="security" defaultValue={mail.mailSecur}>
            {Array.from(new Set([mail.mailSecur,'starttls','ssl/tls'])).filter(Boolean).map(v => <option key={v}>{v}</option>)}
          </select></label>
        </div>
      </fieldset>
    </div>
    <label className="inline-flex min-h-10 w-fit cursor-pointer items-center gap-2.5 text-sm font-medium">
      <span className="relative inline-flex size-5 shrink-0">
        <input type="checkbox" name="enable" defaultChecked={mail.mailNotifycation}
          className="peer size-5 appearance-none rounded-md border border-zinc-400 bg-white checked:border-zinc-950 checked:bg-zinc-950 focus-visible:outline-2 focus-visible:outline-offset-2"/>
        <Check aria-hidden="true" size={16} className="pointer-events-none absolute inset-0 m-auto hidden text-white peer-checked:block"/>
      </span>
      Отправлять уведомления
    </label>
  </AccountForm>;
  if (tab === 'general' && profile) return <div className="account-columns">
    <AccountForm title={t('account.general')} save={async values => {
      await request('account/profile','PUT',{ fullName:text(values,'fullName').trim(),phone:text(values,'phone').trim(),email:text(values,'email').trim() });
    }}>
      <div className="grid gap-3 sm:grid-cols-2"><Field label={t('account.login')} value={username ?? ''} readOnly/><Field label={t('account.role')} value={t('users.roles.'+role)} readOnly/></div>
      <Field name="fullName" label={t('account.name')} autoComplete="name" defaultValue={profile.fullName} maxLength={160}/>
      <Field name="phone" type="tel" label={t('account.phone')} autoComplete="tel" defaultValue={profile.phone} maxLength={40}/>
      <Field name="email" type="email" label={t('account.email')} autoComplete="email" defaultValue={profile.email} maxLength={254}/>
    </AccountForm>
    <AccountForm title={t('users.changePassword')} save={async values => {
      const password = text(values,'newPassword');
      if (password !== text(values,'repeat')) throw new Error(t('users.passwordMismatch'));
      if (!validPassword(password)) throw new Error(t('users.passwordHint'));
      await request('account/password','POST',{ currentPassword:text(values,'currentPassword'),newPassword:password });
      logout();
    }}>
      <Field name="currentPassword" label={t('account.current')} type="password" autoComplete="current-password" required/>
      <Field name="newPassword" label={t('users.newPassword')} type="password" autoComplete="new-password" minLength={6} maxLength={72} required/>
      <Field name="repeat" label={t('users.repeatPassword')} type="password" autoComplete="new-password" required/>
    </AccountForm>
  </div>;
  return <p role="status">{t('account.loading')}</p>;
}

export function AccountDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open:boolean) => void }) {
  const { t } = useTranslation();
  const { role } = useAuth();
  const [tab,setTab] = useState<Tab>('general');
  const [busy,setBusy] = useState(false);
  const isAdmin = role === 'ROLE_ADMIN';
  const tabs: Tab[] = isAdmin ? ['general','mail','users','settings'] : ['general'];
  return <Dialog open={open} onOpenChange={next => { if (!busy) { onOpenChange(next); if (!next) setTab('general'); } }}>
    <DialogContent aria-describedby={undefined} className="account-sheet flex flex-col gap-5 rounded-3xl border-neutral-200 bg-white">
      <DialogTitle className="sr-only">{t('account.title')}</DialogTitle>
      {isAdmin && <nav aria-label={t('account.title')} className="account-tabs pr-8">{tabs.map(key =>
        <button key={key} type="button" aria-pressed={tab===key} disabled={busy} onClick={() => setTab(key)} className={primary + " account-tab"}>{key === 'settings' ? 'Уставки' : t('account.'+key)}</button>
      )}</nav>}
      <div key={tab} className="account-body account-enter">
        {tab === 'settings' && isAdmin ? <ModuleSettings/> : tab === 'users' && isAdmin ? <UserManagementContent open={open} busy={busy} setBusy={setBusy}/> : <Editor key={tab} tab={tab === 'mail' && isAdmin ? 'mail':'general'}/>}
      </div>
    </DialogContent>
  </Dialog>;
}
