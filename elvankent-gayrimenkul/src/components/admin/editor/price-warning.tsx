'use client';

import { useT } from '#i18n';
import { useEffect, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { BICIM } from '@/i18n/tr/ortak/bicim';
import { ILAN_DUZENLEYICI } from '@/i18n/tr/panel/ilan-duzenleyici';
import type { PropertyCategory } from '@/modules/properties/constants';
import { useEditor } from './editor-context';
import { unusualPrice } from './price-check';

/** Yazarken her rakamda uyarı çıkıp kaybolmasın (4 → 45 → 450 …): metin, yazma durunca gösterilir */
const SETTLE_MS = 900;

/** Olağan dışı fiyat uyarısı (price-check.ts): yalnız bilgi verir, kaydı ve yayını durdurmaz */
export function PriceWarning() {
  const [t, bicim] = [useT(ILAN_DUZENLEYICI), useT(BICIM)];
  const { values, loadedPrice, taxonomy, readOnly } = useEditor();
  const comparable = loadedPrice.currency === values.currency && loadedPrice.listingType === values.listing_type;
  const text = readOnly
    ? null
    : unusualPrice(
        {
          price: values.price,
          currency: values.currency,
          listingType: values.listing_type,
          category: taxonomy.propertyTypes.find((x) => x.id === values.property_type_id)?.category as PropertyCategory | undefined,
          grossM2: values.gross_m2,
          previous: comparable ? loadedPrice.price : null,
        },
        [t, bicim],
      );
  const [shown, setShown] = useState(text);
  useEffect(() => {
    if (text === shown) return;
    const timer = setTimeout(() => setShown(text), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [text, shown]);
  return (
    // Kutu hep sayfadadır: metin sonradan girince ekran okuyucu duyurur
    <div role="status" data-price-warning="">
      {shown && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-warning-soft p-3 text-[13px] text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {shown} {t('fiyatKontrol')}
          </span>
        </p>
      )}
    </div>
  );
}
