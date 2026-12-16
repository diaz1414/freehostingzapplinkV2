import { Link } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { BrandMark } from '@/components/BrandMark';
import { useI18n } from '@/lib/i18n';

export default function NotFoundPage() {
  const { t } = useI18n();
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-obsidian px-4 text-center">
      <BrandMark size={44} className="text-ink" />
      <p className="ceremonial mt-8 text-accent">404</p>
      <h1 className="display-section mt-3 text-ink">{t('error.404')}</h1>
      <p className="mt-3 max-w-sm text-sm text-ink-muted">{t('error.404_desc')}</p>
      <Link to="/" className="btn btn-primary mt-8">
        <ArrowLeft size={15} />
        {t('error.404_cta')}
      </Link>
    </div>
  );
}
