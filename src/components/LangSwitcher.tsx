import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import type { Lang } from '@shared/constants';

export function LangSwitcher({ variant = 'compact', className = '' }: { variant?: 'compact' | 'full'; className?: string }) {
  const { lang, t } = useI18n();
  const { updateLanguage, user } = useAuth();

  const pick = (next: Lang) => {
    if (next === lang) return;
    void updateLanguage(next);
  };

  if (variant === 'full') {
    return (
      <div className={`grid grid-cols-2 gap-2 ${className}`} role="radiogroup" aria-label={t('nav.language')}>
        {(['id', 'en'] as Lang[]).map((l) => {
          const active = lang === l;
          return (
            <button
              key={l}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => pick(l)}
              className={`flex min-h-[52px] items-center justify-between border px-4 text-left transition-colors ${
                active ? 'border-accent bg-accent-soft text-ink' : 'border-border-strong bg-obsidian text-ink-muted hover:border-[#3f3f48] hover:text-ink'
              }`}
            >
              <span className="flex flex-col">
                <span className="text-sm font-semibold">{l === 'id' ? t('dash.settings.language_id') : t('dash.settings.language_en')}</span>
                <span className="text-[11px] uppercase tracking-[0.18em] text-ink-dim">{l.toUpperCase()}</span>
              </span>
              <span className={`h-2.5 w-2.5 border ${active ? 'border-accent bg-accent' : 'border-border-strong'}`} />
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div
      className={`inline-flex items-center border border-border-hairline bg-surface text-[11px] font-semibold tracking-[0.08em] ${className}`}
      role="group"
      aria-label={user ? t('nav.language') : t('nav.language')}
    >
      {(['id', 'en'] as Lang[]).map((l) => {
        const active = lang === l;
        return (
          <button
            key={l}
            type="button"
            aria-pressed={active}
            onClick={() => pick(l)}
            className={`h-8 px-2.5 uppercase transition-colors ${active ? 'bg-ink text-obsidian' : 'text-ink-muted hover:text-ink'}`}
          >
            {l}
          </button>
        );
      })}
    </div>
  );
}

export default LangSwitcher;
