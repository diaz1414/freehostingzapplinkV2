import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  FileText,
  KeyRound,
  Languages,
  Lock,
  ShieldCheck,
  TriangleAlert,
  UserRound,
} from 'lucide-react';
import { PageHeader } from '@/components/DashboardLayout';
import { LangSwitcher } from '@/components/LangSwitcher';
import { Spinner } from '@/components/PageState';
import { useToast } from '@/components/Toast';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { apiFetch, ApiRequestError, errorMessage } from '@/lib/api';
import type { SessionUser } from '@shared/types';

function CredentialRow({
  label,
  value,
  secret = false,
  hint,
}: {
  label: string;
  value: string;
  secret?: boolean;
  hint?: string;
}) {
  const { t } = useI18n();
  const toast = useToast();
  const [visible, setVisible] = useState(!secret);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(t('common.copied_to_clipboard'));
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      toast.error(t('common.copy_failed'));
    }
  };

  return (
    <div>
      <p className="field-label">{label}</p>
      <div className="flex items-stretch gap-2">
        <div className="flex min-h-[44px] min-w-0 flex-1 items-center border border-border-strong bg-obsidian px-3">
          <span className={`min-w-0 flex-1 truncate font-mono text-sm text-ink ${secret && !visible ? 'tracking-[0.2em]' : ''}`}>
            {secret && !visible ? '•'.repeat(Math.min(18, Math.max(8, value.length))) : value}
          </span>
        </div>
        {secret && (
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? t('common.hide') : t('common.show')}
            title={visible ? t('common.hide') : t('common.show')}
          >
            {visible ? <EyeOff size={16} /> : <Eye size={16} />}
          </button>
        )}
        <button type="button" className="btn btn-ghost btn-icon" onClick={copy} aria-label={t('common.copy')} title={t('common.copy')}>
          {copied ? <Check size={16} className="text-success" /> : <Copy size={16} />}
        </button>
      </div>
      {hint && <p className="mt-1.5 text-[11px] leading-relaxed text-ink-dim">{hint}</p>}
    </div>
  );
}

function LanguageCard() {
  const { t } = useI18n();
  return (
    <section className="surface p-5 sm:p-6">
      <div className="flex items-center gap-2.5">
        <Languages size={17} className="text-accent" />
        <h2 className="display-title text-lg text-ink">{t('dash.settings.language_title')}</h2>
      </div>
      <p className="mt-2 text-sm text-ink-muted leading-relaxed">{t('dash.settings.language_desc')}</p>
      <LangSwitcher variant="full" className="mt-4" />
    </section>
  );
}

export function SettingsPage() {
  const { user, setUser, updateLanguage } = useAuth();
  const { t, formatDate, lang } = useI18n();
  const toast = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  if (!user) return null;

  const savePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordMessage(null);
    if (!newPassword || newPassword.length < 8) {
      setPasswordMessage({ kind: 'err', text: lang === 'en' ? 'New password must be at least 8 characters.' : 'Password baru minimal 8 karakter.' });
      return;
    }
    setSavingPassword(true);
    try {
      const res = await apiFetch<{ user: SessionUser }>('/api/dashboard/profile', {
        method: 'PATCH',
        body: { currentPassword: currentPassword || undefined, password: newPassword },
      });
      setUser(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setPasswordMessage({ kind: 'ok', text: t('dash.settings.save_password') });
      toast.success(t('dash.settings.save_password'));
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) {
        setUser(null);
        return;
      }
      setPasswordMessage({ kind: 'err', text: errorMessage(err, lang) });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t('dash.nav.settings')} title={t('dash.settings.title')} subtitle={t('dash.settings.subtitle')} />

      <div className="grid gap-5 lg:grid-cols-[0.9fr_1.1fr]">
        {/* Profile */}
        <section className="surface p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <UserRound size={17} className="text-accent" />
              <h2 className="display-title text-lg text-ink">{t('dash.settings.profile')}</h2>
            </div>
            <span className={`badge ${user.role === 'admin' ? 'badge-accent' : ''}`}>
              {user.role === 'admin' ? t('common.admin') : t('common.user')}
            </span>
          </div>

          <dl className="mt-5 space-y-px bg-border-hairline">
            <div className="bg-obsidian px-4 py-3">
              <dt className="text-[10px] uppercase tracking-[0.16em] text-ink-dim">{t('dash.settings.username')}</dt>
              <dd className="mt-1 font-semibold text-ink">{user.username}</dd>
            </div>
            <div className="bg-obsidian px-4 py-3">
              <dt className="text-[10px] uppercase tracking-[0.16em] text-ink-dim">{t('dash.settings.email')}</dt>
              <dd className="mt-1 break-all font-medium text-ink">{user.email}</dd>
            </div>
            <div className="bg-obsidian px-4 py-3">
              <dt className="text-[10px] uppercase tracking-[0.16em] text-ink-dim">{t('dash.settings.joined')}</dt>
              <dd className="mt-1 text-ink">{formatDate(user.createdAt)}</dd>
            </div>
          </dl>

          <div className="mt-5">
            <LanguageCard />
          </div>
        </section>

        {/* Pterodactyl credentials */}
        <section className="surface p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <KeyRound size={17} className="text-accent" />
              <h2 className="display-title text-lg text-ink">{t('dash.settings.ptero_title')}</h2>
            </div>
            {user.pteroUserId ? (
              <span className="badge badge-success">
                <ShieldCheck size={12} /> {t('dash.settings.ptero_ready')}
              </span>
            ) : (
              <span className="badge badge-warning">
                <TriangleAlert size={12} /> {t('dash.settings.ptero_pending')}
              </span>
            )}
          </div>
          <p className="mt-2 text-sm leading-relaxed text-ink-muted">{t('dash.settings.ptero_desc')}</p>

          {!user.pteroUserId && (
            <div className="mt-4 border border-warning/35 bg-warning-soft p-3.5 text-xs leading-relaxed text-ink">
              {t('dash.settings.ptero_not_ready')}
            </div>
          )}

          <div className="mt-5 space-y-4">
            <CredentialRow label={t('dash.settings.ptero_id')} value={user.pteroUserId ? String(user.pteroUserId) : '—'} />
            <CredentialRow label={t('dash.create.ptero_username')} value={user.pteroUsername || '—'} />
            <CredentialRow
              label={t('dash.create.ptero_email')}
              value={user.pteroEmail || '—'}
              hint={lang === 'en' ? 'Separate from your Zapplink login email.' : 'Berbeda dari email login Zapplink-mu.'}
            />
            <CredentialRow label={t('dash.create.ptero_password')} value={user.pteroPassword || '—'} secret />
          </div>
        </section>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        {/* Security */}
        <section className="surface p-5 sm:p-6">
          <div className="flex items-center gap-2.5">
            <Lock size={17} className="text-accent" />
            <h2 className="display-title text-lg text-ink">{t('dash.settings.security_title')}</h2>
          </div>
          <p className="mt-2 text-sm text-ink-muted leading-relaxed">{t('dash.settings.security_desc')}</p>

          <form onSubmit={savePassword} className="mt-5 space-y-4" noValidate>
            <div>
              <label className="field-label" htmlFor="current-password">{t('dash.settings.current_password')}</label>
              <input
                id="current-password"
                type="password"
                className="input"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>
            <div>
              <label className="field-label" htmlFor="new-password">{t('dash.settings.new_password')}</label>
              <input
                id="new-password"
                type="password"
                className="input"
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder={t('auth.password_placeholder')}
              />
            </div>
            {passwordMessage && (
              <p role="status" className={`border p-3 text-xs ${passwordMessage.kind === 'ok' ? 'border-success/35 bg-success-soft text-success' : 'border-danger/35 bg-danger-soft text-danger'}`}>
                {passwordMessage.text}
              </p>
            )}
            <button type="submit" className="btn btn-primary" disabled={savingPassword}>
              {savingPassword ? <Spinner size={15} /> : <Check size={15} />}
              {savingPassword ? t('common.saving') : t('common.save')}
            </button>
          </form>
        </section>

        {/* Legal */}
        <section className="surface p-5 sm:p-6">
          <div className="flex items-center gap-2.5">
            <FileText size={17} className="text-accent" />
            <h2 className="display-title text-lg text-ink">{t('dash.settings.legal_title')}</h2>
          </div>
          <p className="mt-2 text-sm text-ink-muted leading-relaxed">{t('dash.settings.legal_desc')}</p>
          <div className="mt-5 flex flex-col gap-2">
            <Link to="/tos" className="btn btn-subtle justify-between">
              {t('dash.settings.open_tos')}
              <ArrowUpRight size={15} />
            </Link>
            <Link to="/privacy" className="btn btn-subtle justify-between">
              {t('dash.settings.open_privacy')}
              <ArrowUpRight size={15} />
            </Link>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-sm mt-5 w-full"
            onClick={() => void updateLanguage(lang === 'id' ? 'en' : 'id')}
          >
            <Languages size={14} />
            {lang === 'id' ? 'Switch to English' : 'Ganti ke Bahasa Indonesia'}
          </button>
        </section>
      </div>
    </div>
  );
}

export default SettingsPage;
