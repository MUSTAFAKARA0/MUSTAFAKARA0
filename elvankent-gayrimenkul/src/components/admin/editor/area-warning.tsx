'use client';

import { ListChecks, TriangleAlert } from 'lucide-react';
import type { PropertyCategory } from '@/modules/properties/constants';
import { missingAreas, missingAreaText } from '@/modules/properties/area';
import { missingInfo, missingInfoText, type MissingItem } from '@/modules/properties/missing-info';
import { useEditor, type EditorCtx } from './editor-context';

type Ctx = Pick<EditorCtx, 'values' | 'taxonomy' | 'perms'>;
const categoryOf = ({ values, taxonomy }: Ctx) => (taxonomy.propertyTypes.find((t) => t.id === values.property_type_id)?.category ?? 'konut') as PropertyCategory;

/** Yayından önceki tek liste: o tür için boş kalan bilgiler */
export function editorMissingInfo(ctx: Ctx): MissingItem[] {
  return missingInfo({ ...ctx.values, category: categoryOf(ctx) }, { license: ctx.perms.hasLicense });
}

/** Alanların yanında, fiyatlı konutta eksik brüt / net alan notu */
export function AreaWarning() {
  const ctx = useEditor();
  const { values } = ctx;
  const missing = ctx.readOnly ? [] : missingAreas({ category: categoryOf(ctx), price: values.price, grossM2: values.gross_m2, netM2: values.net_m2 });
  return (
    // Kutu hep sayfadadır: metin sonradan girince ekran okuyucu duyurur
    <div role="status" data-area-warning="">
      {missing.length > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-warning-soft p-3 text-[13px] text-warning">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{missingAreaText(missing)} İlanda yalnız yazdığınız alan görünür.</span>
        </p>
      )}
    </div>
  );
}

/** Yayınlama adımında eksik bilgiler: yalnız hatırlatır, kaydı ve yayını durdurmaz */
export function MissingInfoNote() {
  const ctx = useEditor();
  const missing = ctx.readOnly ? [] : editorMissingInfo(ctx);
  return (
    <div role="status" data-missing-info="">
      {missing.length > 0 && (
        <p className="mt-3 flex items-start gap-2 rounded-xl bg-warning-soft p-3 text-[13px] text-warning">
          <ListChecks className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            <strong className="font-semibold">Boş kalan bilgiler:</strong> {missingInfoText(missing)}. İlanda satırları çıkmaz; bu hâliyle de yayınlayabilirsiniz.
          </span>
        </p>
      )}
    </div>
  );
}
