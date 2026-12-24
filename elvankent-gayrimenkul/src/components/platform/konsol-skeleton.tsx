import { getT } from '#i18n';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import Image from 'next/image';
import emblem from '@/platform/branding/assets/karays-amblem.webp';

/**
 * Suspense yedeği (route düzeyinde loading.tsx yok, AT-08): KARAYS amblemi ve parsel biçimli iskelet. Yalnızca görsel;
 * ekran okuyucuya tek bir "yükleniyor" durumu bildirilir. Hareket seviyesi 0'da ışıltı durur.
 */
export function KonsolSkeleton({ rows = 3 }: { rows?: number }) {
  const t = getT(KONSOL_KABUK);
  return (
    <div className="k-sk" role="status" aria-live="polite">
      <span className="k-sr">{t('yukleniyor')}</span>
      <div className="k-sk__brand" aria-hidden>
        <Image src={emblem} alt="" width={28} height={30} sizes="28px" className="k-sk__emb" />
        <span className="k-mono">KARAYS</span>
      </div>
      <div className="k-sk__map" aria-hidden>
        {Array.from({ length: 3 }, (_, i) => (
          <span key={i} className="k-sk__b" />
        ))}
      </div>
      <div className="k-sk__rows" aria-hidden>
        {Array.from({ length: rows }, (_, i) => (
          <span key={i} className="k-sk__l" />
        ))}
      </div>
    </div>
  );
}
