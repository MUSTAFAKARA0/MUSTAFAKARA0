'use client';

import { TriangleAlert } from 'lucide-react';
import type { PropertyCategory } from '@/modules/properties/constants';
import { missingAreas, missingAreaText } from '@/modules/properties/area';
import { useEditor, type EditorCtx } from './editor-context';

export function editorMissingAreas({ values, taxonomy }: Pick<EditorCtx, 'values' | 'taxonomy'>): string[] {
  const category = (taxonomy.propertyTypes.find((t) => t.id === values.property_type_id)?.category ?? 'konut') as PropertyCategory;
  return missingAreas({ category, price: values.price, grossM2: values.gross_m2, netM2: values.net_m2 });
}

/** Fiyatlı konutta eksik brüt / net alan: yalnız bilgi verir, kaydı ve yayını durdurmaz */
export function AreaWarning() {
  const ctx = useEditor();
  const missing = ctx.readOnly ? [] : editorMissingAreas(ctx);
  return (
    // Kutu hep sayfadadır: metin sonradan girince ekran okuyucu duyurur
    <div role="status" data-area-warning="">
      {missing.length > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-warning-soft p-3 text-[13px] text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{missingAreaText(missing)} Fiyatı görünen konut ilanında brüt ve net alan birlikte gösterilmelidir.</span>
        </p>
      )}
    </div>
  );
}
