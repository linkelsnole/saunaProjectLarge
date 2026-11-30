import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '@/contexts/AuthContext';
import { fetchWithAuth } from '@/api/authApi';
import { validPassword } from '@/api/userManagementApi';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/shared/ui/dialog';
import { UserManagementContent } from './UserManagementDialog';

import { primary, input } from './accountControls';
import './account.css';

interface Profile { fullName: string; phone: string; email: string }
interface Mail { host: string; port: number; login: string; hasPassword: boolean; recipients: string[] }
type Tab = 'general' | 'mail' | 'users';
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
      element.querySelectorAll<HTMLInputElement>('input[type=password]').forEach(input => { input.value = ''; });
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
    request(tab === 'general' ? 'account/profile' : 'admin/mail')
      .then(data => { if (active) { if (tab === 'general') setProfile(data); else setMail(data); } })
      .catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [tab, attempt]);
  if (error) return <div role="alert">{error} <button className={action} onClick={() => setAttempt(n => n + 1)}>{t('account.retry')}</button></div>;
  if (tab === 'mail' && mail) return <AccountForm save={async values => {
    const password = text(values,'password');
    const recipients = values.getAll('recipient').map(v => String(v).trim()).filter(Boolean);
    await request('admin/mail','PUT',{ host:text(values,'host').trim(), port:Number(values.get('port')), login:text(values,'login'), password:password || null, recipients });
    setMail({ ...mail, hasPassword:mail.hasPassword || !!password });
  }}>
    <div className="account-mail-layout">
      <fieldset>
        <legend className="account-heading">{t('account.mail')}</legend>
        <div className="account-mail-fields">
          <Field name="host" label={t('account.server')} defaultValue={mail.host} required maxLength={253}/>
          <Field name="port" label={t('account.port')} type="number" min={1} max={65535} defaultValue={mail.port} required/>
          <Field name="login" label={t('account.login')} defaultValue={mail.login} maxLength={254}/>
          <Field name="password" label={t('account.smtpPassword')} type="password" autoComplete="new-password" maxLength={1024} placeholder={mail.hasPassword ? t('account.stored') : ''}/>
        </div>
      </fieldset>
      <fieldset>
        <legend className="account-heading">{t('account.recipients')}</legend>
        <div className="account-mail-addresses">
          {Array.from({length:5},(_,i) => <Field key={i} type="email" name="recipient" label={t('account.address')+' '+(i+1)} defaultValue={mail.recipients[i] || ''} maxLength={254}/>)}
        </div>
      </fieldset>
    </div>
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
  const tabs: Tab[] = isAdmin ? ['general','mail','users'] : ['general'];
  return <Dialog open={open} onOpenChange={next => { if (!busy) { onOpenChange(next); if (!next) setTab('general'); } }}>
    <DialogContent aria-describedby={undefined} className="account-sheet flex flex-col gap-5 rounded-3xl border-neutral-200 bg-white">
      <DialogHeader><DialogTitle>{t('account.title')}</DialogTitle></DialogHeader>
      {isAdmin && <nav aria-label={t('account.title')} className="account-tabs">{tabs.map(key =>
        <button key={key} type="button" aria-pressed={tab===key} disabled={busy} onClick={() => setTab(key)} className={primary + " account-tab"}>{t('account.'+key)}</button>
      )}</nav>}
      <div key={tab} className="account-body account-enter">
        {tab === 'users' && isAdmin ? <UserManagementContent open={open} busy={busy} setBusy={setBusy}/> : <Editor key={tab} tab={tab === 'mail' && isAdmin ? 'mail':'general'}/>}
      </div>
    </DialogContent>
  </Dialog>;
}
