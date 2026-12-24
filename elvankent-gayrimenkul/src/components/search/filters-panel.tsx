'use client';

import { useId } from 'react';
import { useT } from '#i18n';
import { ChoiceChip, SegmentedControl } from '@/components/ui/choice';
import { Input, Label, Select } from '@/components/ui/form-controls';
import { NumberInput } from '@/components/ui/number-input';
import type { FilterDraft, FlagKey } from '@/components/search/filter-state';
import { etiketHaritasi, etiketSecenekleri } from '@/i18n/cekirdek';
import { ARAMA } from '@/i18n/tr/site/arama';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import type { SearchOptions } from '@/modules/properties/search-types';
import { useFormat } from '@/hooks/use-format';
import { ROOM_FILTER_OPTIONS, type ListingType, type PropertyCategory } from '@/modules/properties/constants';
import { propertyTypeName } from '@/modules/properties/taxonomy-labels';

const FEATURE_FLAGS: FlagKey[] = ['credit', 'furnished', 'complex', 'elevator', 'parking', 'balcony', 'seaView', 'investment'];
const LISTING_FLAGS: FlagKey[] = ['isNew', 'priceDrop', 'featured'];

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const labelId = useId();
  // fieldset/legend yerine group + başlık: legend'in tarayıcıya özgü yerleşimi başlık altında büyük boşluk bırakıyordu
  return (
    <div role="group" aria-labelledby={labelId} className="border-b border-border py-6 first:pt-0 last:border-b-0 last:pb-0">
      <p id={labelId} className="mb-3 text-[13px] font-bold tracking-wide text-foreground uppercase">
        {title}
      </p>
      {children}
    </div>
  );
}

/**
 * Tüm arama filtreleri. Mobilde alttan açılan panelde, masaüstünde
 * "Tüm filtreler" panelinde kullanılır.
 */
export function FiltersPanel({
  draft,
  onChange,
  options,
  lockedLocation,
}: {
  draft: FilterDraft;
  onChange: (next: FilterDraft) => void;
  options: SearchOptions;
  /** Bölge sayfalarında konum sabittir */
  lockedLocation?: boolean;
}) {
  const id = useId();
  const t = useT(ARAMA);
  const tIlan = useT(ILAN);
  const tKatalog = useT(KATALOG);
  const { formatRooms } = useFormat();
  const isitmalar = etiketSecenekleri(ILAN, 'isitma', tIlan).filter((o) => o.value !== 'diger');
  const tapular = etiketSecenekleri(ILAN, 'tapu', tIlan).filter((o) => o.value !== 'diger');
  const bayrak = etiketHaritasi(ARAMA, 'bayrak', t);
  const set = <K extends keyof FilterDraft>(key: K, value: FilterDraft[K]) => onChange({ ...draft, [key]: value });
  const setFlag = (key: FlagKey, value: boolean) => onChange({ ...draft, flags: { ...draft.flags, [key]: value } });

  const districts = options.districts.filter((d) => !draft.city || d.citySlug === draft.city);
  const neighborhoods = options.neighborhoods.filter((n) => n.districtSlug === draft.district);
  const categories = Object.entries(etiketHaritasi(ILAN, 'kategori', tIlan)) as [PropertyCategory, string][];
  const typesInCategory = options.types.filter((x) => !draft.category || x.category === draft.category);
  const isLandOnly = draft.category === 'arsa';

  return (
    <div>
      <Section title={t('ilanTuru')}>
        <SegmentedControl<'' | ListingType>
          label={t('ilanTuru')}
          value={draft.listingType}
          onValueChange={(v) => set('listingType', v)}
          options={[
            { value: '', label: t('tumu') },
            { value: 'sale', label: tIlan('tur.sale') },
            { value: 'rent', label: tIlan('tur.rent') },
          ]}
          className="w-full"
        />
      </Section>

      <Section title={t('gayrimenkulTipi')}>
        <div className="flex flex-wrap gap-2">
          <ChoiceChip pressed={!draft.category && draft.types.length === 0} onPressedChange={() => onChange({ ...draft, category: '', types: [] })}>
            {t('tumu')}
          </ChoiceChip>
          {categories.map(([value, label]) => (
            <ChoiceChip
              key={value}
              pressed={draft.category === value && draft.types.length === 0}
              onPressedChange={(on) => onChange({ ...draft, category: on ? value : '', types: [] })}
            >
              {label}
            </ChoiceChip>
          ))}
        </div>
        {typesInCategory.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {typesInCategory.map((tip) => (
              <ChoiceChip
                key={tip.slug}
                size="sm"
                pressed={draft.types.includes(tip.slug)}
                onPressedChange={(on) =>
                  set('types', on ? [...draft.types, tip.slug] : draft.types.filter((x) => x !== tip.slug))
                }
              >
                {propertyTypeName(tip, tKatalog)}
              </ChoiceChip>
            ))}
          </div>
        )}
      </Section>

      {!lockedLocation && (
        <Section title={t('konum')}>
          <div className="grid gap-3 sm:grid-cols-3">
            {options.cities.length > 1 && (
              <div>
                <Label htmlFor={`${id}-il`}>{t('il')}</Label>
                <Select
                  id={`${id}-il`}
                  value={draft.city}
                  onChange={(e) => onChange({ ...draft, city: e.target.value, district: '', neighborhood: '' })}
                >
                  <option value="">{t('tumIller')}</option>
                  {options.cities.map((c) => (
                    <option key={c.slug} value={c.slug}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            <div>
              <Label htmlFor={`${id}-ilce`}>{t('ilce')}</Label>
              <Select
                id={`${id}-ilce`}
                value={draft.district}
                onChange={(e) => {
                  const d = districts.find((x) => x.slug === e.target.value);
                  onChange({ ...draft, district: e.target.value, neighborhood: '', city: d?.citySlug ?? draft.city });
                }}
              >
                <option value="">{t('tumIlceler')}</option>
                {districts.map((d) => (
                  <option key={`${d.citySlug}-${d.slug}`} value={d.slug}>
                    {d.name} ({d.count})
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor={`${id}-mahalle`}>{t('mahalle')}</Label>
              <Select
                id={`${id}-mahalle`}
                value={draft.neighborhood}
                onChange={(e) => set('neighborhood', e.target.value)}
                disabled={!draft.district || neighborhoods.length === 0}
              >
                <option value="">{draft.district ? t('tumMahalleler') : t('onceIlce')}</option>
                {neighborhoods.map((n) => (
                  <option key={n.slug} value={n.slug}>
                    {n.name} ({n.count})
                  </option>
                ))}
              </Select>
            </div>
          </div>
        </Section>
      )}

      <Section title={t('fiyatTl')}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor={`${id}-pmin`}>{t('enAz')}</Label>
            <NumberInput id={`${id}-pmin`} placeholder={t('min')} value={draft.minPrice} onValueChange={(v) => set('minPrice', v)} />
          </div>
          <div>
            <Label htmlFor={`${id}-pmax`}>{t('enCok')}</Label>
            <NumberInput id={`${id}-pmax`} placeholder={t('max')} value={draft.maxPrice} onValueChange={(v) => set('maxPrice', v)} />
          </div>
        </div>
      </Section>

      <Section title={t('alanM2')}>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor={`${id}-mmin`}>{t('enAz')}</Label>
            <NumberInput id={`${id}-mmin`} placeholder={t('min')} value={draft.minM2} onValueChange={(v) => set('minM2', v)} />
          </div>
          <div>
            <Label htmlFor={`${id}-mmax`}>{t('enCok')}</Label>
            <NumberInput id={`${id}-mmax`} placeholder={t('max')} value={draft.maxM2} onValueChange={(v) => set('maxM2', v)} />
          </div>
        </div>
      </Section>

      {!isLandOnly && (
        <>
          <Section title={t('odaSayisi')}>
            <div className="flex flex-wrap gap-2">
              {ROOM_FILTER_OPTIONS.map((r) => (
                <ChoiceChip
                  key={r}
                  pressed={draft.rooms.includes(r)}
                  onPressedChange={(on) => set('rooms', on ? [...draft.rooms, r] : draft.rooms.filter((x) => x !== r))}
                >
                  {formatRooms(r)}
                </ChoiceChip>
              ))}
            </div>
          </Section>

          <Section title={t('binaVeKat')}>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor={`${id}-age`}>{t('binaYasi')}</Label>
                <Select id={`${id}-age`} value={draft.maxAge} onChange={(e) => set('maxAge', e.target.value)}>
                  <option value="">{t('farketmez')}</option>
                  {etiketSecenekleri(ARAMA, 'yas', t).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor={`${id}-floor`}>{t('kat')}</Label>
                <Select id={`${id}-floor`} value={draft.floor} onChange={(e) => set('floor', e.target.value)}>
                  <option value="">{t('farketmez')}</option>
                  {etiketSecenekleri(ILAN, 'katSuzgeci', tIlan).map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor={`${id}-heating`}>{t('isitma')}</Label>
                <Select id={`${id}-heating`} value={draft.heating} onChange={(e) => set('heating', e.target.value)}>
                  <option value="">{t('farketmez')}</option>
                  {isitmalar.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor={`${id}-deed`}>{t('tapuDurumu')}</Label>
                <Select id={`${id}-deed`} value={draft.deed} onChange={(e) => set('deed', e.target.value)}>
                  <option value="">{t('farketmez')}</option>
                  {tapular.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </Select>
              </div>
            </div>
          </Section>
        </>
      )}

      <Section title={t('ozellikler')}>
        <div className="flex flex-wrap gap-2">
          {FEATURE_FLAGS.map((k) => (
            <ChoiceChip key={k} size="sm" pressed={draft.flags[k]} onPressedChange={(v) => setFlag(k, v)}>
              {bayrak[k]}
            </ChoiceChip>
          ))}
        </div>
      </Section>

      <Section title={t('ilanlar')}>
        <div className="flex flex-wrap gap-2">
          {LISTING_FLAGS.map((k) => (
            <ChoiceChip key={k} size="sm" pressed={draft.flags[k]} onPressedChange={(v) => setFlag(k, v)}>
              {bayrak[k]}
            </ChoiceChip>
          ))}
        </div>
      </Section>

      <Section title={t('kelimeBaslik')}>
        <Label htmlFor={`${id}-q`} className="sr-only">
          {t('kelimeEtiket')}
        </Label>
        <Input
          id={`${id}-q`}
          value={draft.q}
          onChange={(e) => set('q', e.target.value)}
          placeholder={t('kelimeOrnek')}
          maxLength={60}
        />
      </Section>
    </div>
  );
}


