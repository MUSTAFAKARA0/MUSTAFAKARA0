'use client';

import { TriangleAlert } from 'lucide-react';
import { unusualPrice } from '@/modules/properties/price-check';
import type { PropertyCategory } from '@/modules/properties/constants';
import { useEditor } from './editor-context';

/** Olağan dışı fiyat uyarısı (price-check.ts): yalnız bilgi verir, kaydı ve yayını durdurmaz */
export function PriceWarning({ previous = null }: { previous?: number | null }) {
  const { values, taxonomy, readOnly } = useEditor();
  const text = readOnly
    ? null
    : unusualPrice({
        price: values.price,
        currency: values.currency,
        listingType: values.listing_type,
        category: taxonomy.propertyTypes.find((t) => t.id === values.property_type_id)?.category as PropertyCategory | undefined,
        grossM2: values.gross_m2,
        previous,
      });
  return (
    // Kutu hep sayfadadır: metin sonradan girince ekran okuyucu duyurur
    <div role="status" data-price-warning="">
      {text && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-warning-soft p-3 text-[13px] text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{text} Fazla ya da eksik bir sıfır olmadığını kontrol edin; doğruysa değiştirmeniz gerekmez.</span>
        </p>
      )}
    </div>
  );
}
