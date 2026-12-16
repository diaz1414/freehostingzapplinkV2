import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  ArrowUpRight,
  ExternalLink,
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
  Unlink,
  UserRound,
  UserCheck,
} from 'lucide-react';
import { PageHeader } from '@/components/DashboardLayout';
import { LangSwitcher } from '@/components/LangSwitcher';
import { Spinner } from '@/components/PageState';
import { useToast } from '@/components/Toast';
import { UserAvatar } from '@/components/UserAvatar';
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

function DiscordCard() {
  const { user, setUser, settings } = useAuth();
  const { t, lang } = useI18n();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');

  useEffect(() => setAvatarUrl(user?.avatarUrl || ''), [user?.avatarUrl]);

  useEffect(() => {
    const status = params.get('discord');
    if (status === 'linked') {
      toast.success(t('dash.settings.discord_linked'));
      const next = new URLSearchParams(params);
      next.delete('discord');
      setParams(next, { replace: true });
    } else if (status === 'error') {
      const reason = params.get('reason') || 'unknown';
      toast.error(t('auth.discord_error', { reason }));
      const next = new URLSearchParams(params);
      next.delete('discord');
      next.delete('reason');
      setParams(next, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!user) return null;
  const linked = Boolean(user.discordId);
  const configured = settings?.discordConfigured ?? false;

  const connect = () => {
    if (!configured) {
      toast.warning(t('auth.discord_unconfigured'));
      return;
    }
    setBusy(true);
    window.location.href = '/api/auth/discord?link=1&return=settings';
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ user: SessionUser }>('/api/auth/discord/disconnect', { method: 'POST' });
      setUser(res.user);
      toast.success(t('dash.settings.discord_disconnected'));
    } catch (err) {
      toast.error(errorMessage(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const saveAvatar = async (value: string | null) => {
    setBusy(true);
    try {
      const res = await apiFetch<{ user: SessionUser }>('/api/dashboard/profile', {
        method: 'PATCH',
        body: { avatarUrl: value === null ? '' : value, useDiscordAvatar: value === null },
      });
      setUser(res.user);
      toast.success(t('dash.settings.avatar_saved'));
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 401) return setUser(null);
      toast.error(errorMessage(err, lang));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="surface p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <UserCheck size={17} className="text-accent" />
          <h2 className="display-title text-lg text-ink">{t('dash.settings.avatar_title')}</h2>
        </div>
        {linked ? (
          <span className="badge badge-info">Discord</span>
        ) : (
          <span className="badge">{t('dash.settings.discord_not_linked')}</span>
        )}
      </div>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">{t('dash.settings.avatar_desc')}</p>

      <div className="mt-5 flex items-center gap-4">
        <UserAvatar username={user.username} avatarUrl={user.avatarUrl} discordLinked={linked} showDiscordRing size={72} />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink">{user.username}</p>
          <p className="text-xs text-ink-dim">
            {linked
              ? t('dash.settings.discord_linked_desc')
              : t('dash.settings.avatar_generated_desc')}
          </p>
        </div>
      </div>

      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        {linked ? (
          <button type="button" className="btn btn-ghost btn-sm" onClick={disconnect} disabled={busy}>
            {busy ? <Spinner size={14} /> : <Unlink size={14} />}
            {t('dash.settings.discord_disconnect')}
          </button>
        ) : (
          <button type="button" className="btn btn-subtle btn-sm" onClick={connect} disabled={busy || !configured} title={!configured ? t('auth.discord_unconfigured') : undefined}>
            {busy ? <Spinner size={14} /> : (
              <svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.06.06 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.418 2.156-2.418 1.21 0 2.176 1.096 2.157 2.418 0 1.334-.956 2.419-2.156 2.419zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.418 2.156-2.418 1.21 0 2.176 1.096 2.157 2.418 0 1.334-.946 2.419-2.156 2.419z" />
              </svg>
            )}
            {t('dash.settings.discord_connect')}
          </button>
        )}
        {linked && user.avatarUrl && (
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => void saveAvatar(null)} disabled={busy}>
            {t('dash.settings.avatar_use_discord')}
          </button>
        )}
      </div>

      {!configured && (
        <p className="mt-3 border border-warning/35 bg-warning-soft p-3 text-xs leading-relaxed text-ink">
          {t('auth.discord_unconfigured')}
        </p>
      )}

      <div className="mt-5 border-t border-border-hairline pt-4">
        <label className="field-label" htmlFor="avatar-url">{t('dash.settings.avatar_url_label')}</label>
        <div className="flex gap-2">
          <input
            id="avatar-url"
            className="input min-w-0 flex-1"
            placeholder="https://…"
            value={avatarUrl}
            onChange={(e) => setAvatarUrl(e.target.value)}
            maxLength={400}
            disabled={busy}
          />
          <button type="button" className="btn btn-primary btn-sm" onClick={() => void saveAvatar(avatarUrl.trim())} disabled={busy || avatarUrl.trim() === (user.avatarUrl || '')}>
            {t('common.save')}
          </button>
        </div>
        <p className="mt-1.5 text-[11px] text-ink-dim">{t('dash.settings.avatar_url_hint')}</p>
      </div>
    </section>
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
  const { user, setUser, updateLanguage, settings } = useAuth();
  const { t, formatDate, lang } = useI18n();
  const toast = useToast();

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [clientApiKey, setClientApiKey] = useState('');
  const [savingClientKey, setSavingClientKey] = useState(false);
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

  const saveClientApiKey = async () => {
    if (!clientApiKey.trim()) return;
    setSavingClientKey(true);
    try {
      const res = await apiFetch<{ user: SessionUser }>('/api/dashboard/profile', { method: 'PATCH', body: { pteroClientApiKey: clientApiKey.trim() } });
      setUser(res.user);
      setClientApiKey('');
      toast.success(lang === 'en' ? 'Pterodactyl Client API key verified and saved.' : 'Client API key Pterodactyl terverifikasi dan tersimpan.');
    } catch (err) { toast.error(errorMessage(err, lang)); }
    finally { setSavingClientKey(false); }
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

          <div className="mt-5 flex items-center gap-3">
            <UserAvatar username={user.username} avatarUrl={user.avatarUrl} discordLinked={Boolean(user.discordId)} showDiscordRing size={48} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{user.username}</p>
              <p className="text-[11px] text-ink-dim">{user.discordId ? t('dash.settings.discord_linked_desc') : t('dash.settings.avatar_generated_desc')}</p>
            </div>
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

        {/* Discord & avatar */}
        <DiscordCard />

        {/* Pterodactyl credentials */}
        <section className="surface p-5 sm:p-6 lg:col-span-2">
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
          <div className="mt-5 border-t border-border-hairline pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">{lang === 'en' ? 'Server controls' : 'Kontrol server'}</p><span className={`badge ${user.pteroClientApiKeySet ? 'badge-success' : 'badge-warning'}`}>{user.pteroClientApiKeySet ? (lang === 'en' ? 'API key connected' : 'API key terhubung') : (lang === 'en' ? 'API key required' : 'Perlu API key')}</span></div>
            <p className="mt-2 text-xs leading-relaxed text-ink-muted">{lang === 'en' ? 'Create a Client API key in your Pterodactyl account, then save it here to enable start, stop, and reinstall. Zapplink encrypts the key at rest.' : 'Buat Client API key di akun Pterodactyl, lalu simpan di sini agar bisa start, stop, dan reinstall. Key dienkripsi saat disimpan.'}</p>
            <div className="mt-3 flex flex-col gap-2 sm:flex-row">{settings?.pteroClientUrl && <a className="btn btn-subtle btn-sm" href={`${settings.pteroClientUrl.replace(/\/+$/, '')}/account/api`} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} />{lang === 'en' ? 'Open API credentials' : 'Buka API Credentials'}</a>}<input className="input min-w-0 flex-1 font-mono text-xs" type="password" autoComplete="new-password" value={clientApiKey} onChange={(e) => setClientApiKey(e.target.value)} placeholder={lang === 'en' ? 'Paste Client API key' : 'Tempel Client API key'} /></div>
            <button type="button" className="btn btn-primary btn-sm mt-2" onClick={() => void saveClientApiKey()} disabled={savingClientKey || !clientApiKey.trim()}>{savingClientKey ? <Spinner size={14} /> : <KeyRound size={14} />}{lang === 'en' ? 'Verify and save key' : 'Verifikasi dan simpan key'}</button>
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
