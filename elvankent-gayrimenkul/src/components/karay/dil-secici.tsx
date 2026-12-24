'use client';

import { useState } from 'react';
import { useT } from '#i18n';
import { DIL_ADLARI, LOCALES, type Locale } from '@/i18n/cekirdek';
import { DIL } from '@/i18n/tr/site/dil';

/**
 * TR | EN: tanıtım sayfasının öteki dili. Bağlantıdır (JavaScript'siz ve klavyeyle çalışır); açık bölüm (#) korunur, hiçbir şey saklanmaz.
 * Bayrak kullanılmaz. Yalnız KARAY_DIL=1 iken çizilir (layout.tsx).
 */
export function KarayDilSecici({ adresler, className }: { adresler: Record<Locale, string>; className?: string }) {
  const t = useT(DIL);
  const [ek, setEk] = useState('');
  const tazele = () => setEk(window.location.hash);
  return (
    <nav aria-label={t('dilSecimi')} className={['ky-dil', className].filter(Boolean).join(' ')}>
      <ul>
        {LOCALES.map((dil) => (
          <li key={dil}>
            <a href={adresler[dil] + ek} lang={dil} hrefLang={dil} aria-current={dil === t.locale ? 'true' : undefined} onPointerDown={tazele} onFocus={tazele}>
              {DIL_ADLARI[dil].kisa}
              <span className="sr-only"> {DIL_ADLARI[dil].ad}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
