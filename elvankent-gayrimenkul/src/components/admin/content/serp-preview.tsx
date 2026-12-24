/** Arama sonucu önizlemesi (yaklaşık görünüm; kesin görünümü arama motoru belirler) */
export function SerpPreview({ host, path, title, description }: { host: string; path: string; title: string; description: string }) {
  const t = useT(ICERIK_DUZENLEYICI);
  const crumbs = path.split('/').filter(Boolean).join(' › ');
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="truncate text-[12.5px] text-serp-muted">
        {host}
        {crumbs && ` › ${crumbs}`}
      </p>
      <p className="mt-1 line-clamp-2 text-[17px] leading-snug text-serp-title">{title || t('baslik')}</p>
      <p className="mt-1 line-clamp-3 text-[13px] leading-relaxed text-serp-muted">{description || t('aciklamaBos')}</p>
    </div>
  );
}
import { useT } from '#i18n';
import { ICERIK_DUZENLEYICI } from '@/i18n/tr/panel/icerik-duzenleyici';
