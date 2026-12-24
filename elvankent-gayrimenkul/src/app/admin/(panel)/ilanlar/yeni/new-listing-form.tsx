'use client';

import { useT } from '#i18n';
import { useActionState, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/choice';
import { Field, Input, Select } from '@/components/ui/form-controls';
import { createProperty, type CreatePropertyState } from '@/app/actions/admin-properties';
import { etiketHaritasi, etiketSecenekleri } from '@/i18n/cekirdek';
import { ILAN_DUZENLEYICI } from '@/i18n/tr/panel/ilan-duzenleyici';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import type { ListingType, PropertyCategory } from '@/modules/properties/constants';

export function NewListingForm({ types }: { types: { id: number; name: string; category: PropertyCategory }[] }) {
  const [t, tIlan] = [useT(ILAN_DUZENLEYICI), useT(ILAN)];
  const kategoriler = etiketHaritasi(ILAN, 'kategori', tIlan);
  const [state, action, pending] = useActionState<CreatePropertyState, FormData>(createProperty, {});
  const [listingType, setListingType] = useState<ListingType>('sale');
  const categories = [...new Set(types.map((x) => x.category))];
  const err = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-6">
      <input type="hidden" name="listing_type" value={listingType} />
      <div>
        <p className="mb-1.5 text-[13px] font-semibold text-foreground/85">{t('ilanTuru')}</p>
        <SegmentedControl<ListingType>
          label={t('ilanTuru')}
          value={listingType}
          onValueChange={setListingType}
          options={etiketSecenekleri(ILAN, 'tur', tIlan)}
          className="w-full sm:w-80"
        />
      </div>
      <Field label={t('emlakTipi')} htmlFor="property_type_id" error={err.property_type_id} required>
        <Select id="property_type_id" name="property_type_id" defaultValue="" required aria-invalid={Boolean(err.property_type_id)}>
          <option value="" disabled>
            {t('secin')}
          </option>
          {categories.map((c) => (
            <optgroup key={c} label={kategoriler[c]}>
              {types
                .filter((x) => x.category === c)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </Select>
      </Field>
      <Field
        label={t('ilanBasligi')}
        htmlFor="title"
        error={err.title}
        required
        hint={t('baslikIpucuKisa')}
      >
        <Input id="title" name="title" required minLength={3} maxLength={120} autoFocus aria-invalid={Boolean(err.title)} />
      </Field>
      {state.error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger">
          {state.error}
        </p>
      )}
      <Button type="submit" size="lg" loading={pending}>
        {t('taslakOlustur')} {!pending && <ArrowRight />}
      </Button>
    </form>
  );
}
