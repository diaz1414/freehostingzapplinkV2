import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, Eye, EyeOff, Gift, ShieldCheck, TriangleAlert } from 'lucide-react';
import { PublicHeader } from '@/components/PublicLayout';
import { BrandMark } from '@/components/BrandMark';
import { XoinIcon } from '@/components/XoinIcon';
import { Spinner } from '@/components/PageState';
import { useAuth, storeRefCode, safeGetRefCode } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { errorMessage } from '@/lib/api';
import { validateEmail, validatePassword, validateUsername, isValidReferralCode } from '@shared/validation';

type Mode = 'login' | 'register';

export function AuthPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { user, loading, login, register, settings } = useAuth();
  const { t, lang } = useI18n();

  const initialMode: Mode = params.get('mode') === 'register' ? 'register' : 'login';
  const [mode, setMode] = useState<Mode>(initialMode);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register fields
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const discordStatus = params.get('discord');
  const discordReason = params.get('reason');
  const nextPath = params.get('next') || '/dashboard';

  // Referral capture: query > localStorage > cookie
  useEffect(() => {
    const refFromQuery = params.get('ref');
    if (refFromQuery && isValidReferralCode(refFromQuery.toUpperCase())) {
      const clean = refFromQuery.toUpperCase();
      storeRefCode(clean);
      setReferralCode(clean);
      // Record click server-side (sets cookie too)
      fetch(`/api/auth/ref/${encodeURIComponent(clean)}`, { credentials: 'include' }).catch(() => undefined);
    } else {
      const stored = safeGetRefCode();
      if (stored) setReferralCode(stored);
      else {
        const match = /(?:^|;\s*)zpl_ref=([^;]+)/.exec(document.cookie);
        if (match && isValidReferralCode(decodeURIComponent(match[1]).toUpperCase())) {
          setReferralCode(decodeURIComponent(match[1]).toUpperCase());
        }
      }
    }
  }, [params]);

  // Keep mode in sync with the query param
  useEffect(() => {
    const m: Mode = params.get('mode') === 'register' ? 'register' : 'login';
    setMode(m);
    setFormError(null);
    setFieldErrors({});
  }, [params]);

  // Already signed in? Redirect to dashboard.
  useEffect(() => {
    if (!loading && user) navigate(nextPath.startsWith('/') ? nextPath : '/dashboard', { replace: true });
  }, [loading, user, navigate, nextPath]);

  const switchMode = (next: Mode) => {
    const p = new URLSearchParams(params);
    if (next === 'register') p.set('mode', 'register');
    else p.delete('mode');
    p.delete('discord');
    p.delete('reason');
    setParams(p, { replace: true });
  };

  const discordMessage = useMemo(() => {
    if (!discordStatus) return null;
    if (discordStatus === 'unconfigured') return { kind: 'warn' as const, text: t('auth.discord_unconfigured') };
    if (discordStatus === 'banned') return { kind: 'error' as const, text: t('auth.discord_banned') };
    if (discordStatus === 'error') return { kind: 'error' as const, text: t('auth.discord_error', { reason: discordReason || 'unknown' }) };
    return null;
  }, [discordStatus, discordReason, t]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!identifier.trim() || !loginPassword) {
      setFormError(lang === 'en' ? 'Email/username and password are required.' : 'Email/username dan password wajib diisi.');
      return;
    }
    setBusy(true);
    try {
      const u = await login(identifier.trim(), loginPassword);
      void u;
      navigate(nextPath.startsWith('/') ? nextPath : '/dashboard', { replace: true });
    } catch (err) {
      setFormError(errorMessage(err, lang));
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const errs: Record<string, string> = {};
    const uIssue = validateUsername(username.trim());
    if (uIssue) errs.username = lang === 'en' ? uIssue.messageEn : uIssue.messageId;
    const eIssue = validateEmail(email.trim());
    if (eIssue) errs.email = lang === 'en' ? eIssue.messageEn : eIssue.messageId;
    const pIssue = validatePassword(regPassword);
    if (pIssue) errs.password = lang === 'en' ? pIssue.messageEn : pIssue.messageId;
    setFieldErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setBusy(true);
    try {
      await register({
        username: username.trim(),
        email: email.trim().toLowerCase(),
        password: regPassword,
        referralCode: referralCode.trim().toUpperCase() || undefined,
      });
      navigate(nextPath.startsWith('/') ? nextPath : '/dashboard', { replace: true });
    } catch (err) {
      setFormError(errorMessage(err, lang));
    } finally {
      setBusy(false);
    }
  };

  // Start Discord OAuth with fingerprint query for device tracking
  const startDiscord = async () => {
    setFormError(null);
    if (settings && !settings.discordConfigured) {
      setFormError(t('auth.discord_unconfigured'));
      return;
    }
    setBusy(true);
    try {
      const { getDeviceFingerprint } = await import('@/lib/fingerprint');
      const fp = await getDeviceFingerprint();
      const params2 = new URLSearchParams({ fp });
      // If a session exists, /api/auth/discord turns this into a LINK flow
      // (returns to Settings); otherwise it signs in / registers as usual.
      if (user) {
        params2.set('link', '1');
        params2.set('return', 'settings');
      }
      if (referralCode && isValidReferralCode(referralCode.toUpperCase())) params2.set('ref', referralCode.toUpperCase());
      window.location.href = `/api/auth/discord?${params2.toString()}`;
    } catch {
      window.location.href = user ? '/api/auth/discord?link=1&return=settings' : '/api/auth/discord';
    }
  };

  return (
    <div className="flex min-h-dvh flex-col bg-obsidian">
      <PublicHeader />
      <div className="relative flex flex-1 items-center justify-center overflow-hidden px-4 py-10 sm:py-14">
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[55%] bg-[radial-gradient(ellipse_70%_60%_at_50%_100%,rgba(249,115,22,0.14),transparent_65%)]" aria-hidden="true" />

        <div className="relative w-full max-w-[460px]">
          <div className="mb-7 flex flex-col items-center text-center">
            <Link to="/" className="inline-flex items-center gap-2.5" aria-label={t('brand.name')}>
              <BrandMark size={34} className="text-ink" />
            </Link>
            <h1 className="display-title mt-4 text-2xl text-ink sm:text-[28px]">
              {mode === 'login' ? t('auth.title.login') : t('auth.title.register')}
            </h1>
            <p className="mt-2 max-w-sm text-sm text-ink-muted">{mode === 'login' ? t('auth.subtitle.login') : t('auth.subtitle.register')}</p>
          </div>

          <div className="surface p-5 sm:p-7">
            {/* Tabs */}
            <div className="grid grid-cols-2 border border-border-hairline bg-obsidian" role="tablist" aria-label="Authentication mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'login'}
                onClick={() => switchMode('login')}
                className={`h-11 text-sm font-semibold transition-colors ${mode === 'login' ? 'bg-ink text-obsidian' : 'text-ink-muted hover:text-ink'}`}
              >
                {t('auth.tab.login')}
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === 'register'}
                onClick={() => switchMode('register')}
                className={`h-11 text-sm font-semibold transition-colors ${mode === 'register' ? 'bg-ink text-obsidian' : 'text-ink-muted hover:text-ink'}`}
              >
                {t('auth.tab.register')}
              </button>
            </div>

            {discordMessage && (
              <div
                role="alert"
                className={`mt-4 flex items-start gap-2 border p-3 text-xs leading-relaxed ${discordMessage.kind === 'warn' ? 'border-warning/35 bg-warning-soft text-warning' : 'border-danger/35 bg-danger-soft text-danger'
                  }`}
              >
                <TriangleAlert size={15} className="mt-0.5 shrink-0" />
                <span className="text-ink">{discordMessage.text}</span>
              </div>
            )}

            {formError && (
              <div role="alert" className="mt-4 flex items-start gap-2 border border-danger/35 bg-danger-soft p-3 text-xs leading-relaxed text-ink">
                <TriangleAlert size={15} className="mt-0.5 shrink-0 text-danger" />
                <span>{formError}</span>
              </div>
            )}

            {mode === 'login' ? (
              <form onSubmit={handleLogin} className="mt-5 space-y-4" noValidate>
                <div>
                  <label className="field-label" htmlFor="identifier">{t('auth.identifier')}</label>
                  <input
                    id="identifier"
                    name="identifier"
                    type="text"
                    autoComplete="username"
                    className="input"
                    placeholder={t('auth.identifier_placeholder')}
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    disabled={busy}
                    required
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="login-password">{t('auth.password')}</label>
                  <div className="relative">
                    <input
                      id="login-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      className="input pr-11"
                      placeholder="••••••••"
                      value={loginPassword}
                      onChange={(e) => setLoginPassword(e.target.value)}
                      disabled={busy}
                      required
                    />
                    <button
                      type="button"
                      className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center text-ink-dim hover:text-ink"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={t('auth.password_toggle')}
                    >
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </div>

                {referralCode && (
                  <div className="flex items-start gap-2 border border-accent/30 bg-accent-soft p-3 text-xs text-ink">
                    <Gift size={15} className="mt-0.5 shrink-0 text-accent" />
                    <span>{t('auth.ref_applied', { code: referralCode })}</span>
                  </div>
                )}

                <button type="submit" className="btn btn-primary w-full" disabled={busy}>
                  {busy ? <Spinner size={16} /> : null}
                  {busy ? t('common.loading') : t('auth.submit.login')}
                  {!busy && <ArrowRight size={16} />}
                </button>
              </form>
            ) : (
              <form onSubmit={handleRegister} className="mt-5 space-y-4" noValidate>
                <div>
                  <label className="field-label" htmlFor="reg-username">{t('auth.username')} <span className="normal-case tracking-normal text-ink-dim">({t('common.required')})</span></label>
                  <input
                    id="reg-username"
                    name="username"
                    type="text"
                    autoComplete="username"
                    className={`input ${fieldErrors.username ? 'input-error' : ''}`}
                    placeholder={t('auth.username_placeholder')}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    disabled={busy}
                    minLength={3}
                    maxLength={20}
                    required
                  />
                  {fieldErrors.username && <p className="mt-1.5 text-xs text-danger">{fieldErrors.username}</p>}
                </div>
                <div>
                  <label className="field-label" htmlFor="reg-email">{t('auth.email')} <span className="normal-case tracking-normal text-ink-dim">({t('common.required')})</span></label>
                  <input
                    id="reg-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    className={`input ${fieldErrors.email ? 'input-error' : ''}`}
                    placeholder={t('auth.email_placeholder')}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={busy}
                    required
                  />
                  {fieldErrors.email && <p className="mt-1.5 text-xs text-danger">{fieldErrors.email}</p>}
                </div>
                <div>
                  <label className="field-label" htmlFor="reg-password">{t('auth.password')} <span className="normal-case tracking-normal text-ink-dim">({t('common.required')})</span></label>
                  <div className="relative">
                    <input
                      id="reg-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      className={`input pr-11 ${fieldErrors.password ? 'input-error' : ''}`}
                      placeholder={t('auth.password_placeholder')}
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      disabled={busy}
                      required
                    />
                    <button
                      type="button"
                      className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center text-ink-dim hover:text-ink"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={t('auth.password_toggle')}
                    >
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                  {fieldErrors.password && <p className="mt-1.5 text-xs text-danger">{fieldErrors.password}</p>}
                </div>
                <div>
                  <label className="field-label" htmlFor="reg-ref">{t('auth.ref_code')} <span className="normal-case tracking-normal text-ink-dim">({t('common.optional')})</span></label>
                  <input
                    id="reg-ref"
                    name="referralCode"
                    type="text"
                    className="input font-mono uppercase"
                    placeholder={t('auth.ref_code_placeholder')}
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 16))}
                    disabled={busy}
                  />
                </div>

                <p className="text-xs leading-relaxed text-ink-dim">
                  {t('auth.agree_prefix')}{' '}
                  <Link to="/tos" className="link" target="_blank" rel="noreferrer">{t('auth.agree_tos')}</Link>{' '}
                  {t('auth.agree_and')}{' '}
                  <Link to="/privacy" className="link" target="_blank" rel="noreferrer">{t('auth.agree_privacy')}</Link>.
                </p>

                <button type="submit" className="btn btn-primary w-full" disabled={busy}>
                  {busy ? <Spinner size={16} /> : null}
                  {busy ? t('common.loading') : t('auth.submit.register')}
                  {!busy && <ArrowRight size={16} />}
                </button>
              </form>
            )}

            {/* Divider + Discord */}
            <div className="my-5 flex items-center gap-3">
              <span className="h-px flex-1 bg-border-hairline" />
              <span className="text-[10px] font-semibold uppercase tracking-[0.24em] text-ink-dim">{t('auth.or')}</span>
              <span className="h-px flex-1 bg-border-hairline" />
            </div>

            <button type="button" className="btn btn-ghost w-full" onClick={startDiscord} disabled={busy}>
              {/* Discord glyph (official mark, no external asset) */}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057a.082.082 0 0 0 .031.057 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.3 12.3 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.06.06 0 0 0-.031-.028zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.418 2.156-2.418 1.21 0 2.176 1.096 2.157 2.418 0 1.334-.956 2.419-2.156 2.419zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.418 2.156-2.418 1.21 0 2.176 1.096 2.157 2.418 0 1.334-.946 2.419-2.156 2.419z" />
              </svg>
              {t('auth.discord')}
            </button>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span>{mode === 'login' ? t('auth.footer_no') : t('auth.footer_have')}</span>
            <button type="button" className="link font-semibold" onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}>
              {mode === 'login' ? t('auth.register_link') : t('auth.login_link')}
            </button>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[11px] text-ink-dim">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck size={13} className="text-success" />
              {t('landing.hero.free_lifetime')}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <XoinIcon size={13} accent />
              {lang === 'en' ? '5 Xoin daily claims' : 'Klaim harian 5 Xoin'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AuthPage;
