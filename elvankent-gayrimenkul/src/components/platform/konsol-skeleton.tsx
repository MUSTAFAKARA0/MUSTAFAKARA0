import Image from 'next/image';
import emblem from '@/platform/branding/assets/karays-amblem.webp';

/**
 * Suspense yedeği (route düzeyinde loading.tsx yok, AT-08): KARAYS amblemi ve genel bakışın iskeleti (KPI satırı, iki kart,
 * satırlar). Yalnızca görsel; ekran okuyucuya tek bir "yükleniyor" durumu bildirilir. "Hareketi azalt"ta ışıltı durur.
 */
export function KonsolSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="k-sk" role="status" aria-live="polite">
      <span className="k-sr">Konsol yükleniyor…</span>
      <div className="k-sk__brand" aria-hidden>
        <Image src={emblem} alt="" width={28} height={30} sizes="28px" className="k-sk__emb" />
        <span>KARAYS verileri hazırlanıyor</span>
      </div>
      <div className="k-sk__kpis" aria-hidden>
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className="k-sk__k" />
        ))}
      </div>
      <div className="k-sk__map" aria-hidden>
        <span className="k-sk__b" />
        <span className="k-sk__b" />
      </div>
      <div className="k-sk__rows" aria-hidden>
        {Array.from({ length: rows }, (_, i) => (
          <span key={i} className="k-sk__l" />
        ))}
      </div>
    </div>
  );
}
