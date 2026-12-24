'use client';

import { useId, useRef, useState, useTransition } from 'react';
import { MapPin, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ChoiceChip, SegmentedControl } from '@/components/ui/choice';
import { Checkbox, Field, Input, Select } from '@/components/ui/form-controls';
import { useLocale, useT } from '#i18n';
import { useFormat } from '@/hooks/use-format';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { KRITER } from '@/i18n/tr/ortak/kriter';
import { KRITER_FORMU } from '@/i18n/tr/ortak/kriter-formu';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
  CRITERIA_CATEGORIES,
  CRITERIA_CURRENCIES,
  CURRENCY_SYMBOLS,
  ROOM_OPTIONS,
  parseWholeNumber,
  makeRoomLabel,
  roomsApply,
  type CriteriaInput,
} from '@/modules/crm/criteria-schema';

/**
 * P2-D · Arama kriteri alanları (panel düzenleyicisi ve ziyaretçi formu ortak). Temaya uyarlanabilir: yalnız ortak arayüz
 * bileşenleri ve tema belirteçleri kullanılır; tema başına ayrı iş mantığı yok.
 */
export interface CriteriaTaxonomy {
  cities: { id: number; name: string }[];
  districts: { id: number; city_id: number; name: string }[];
  propertyTypes: { id: number; category: string; name: string }[];
  features: { id: number; label: string; feature_group: string }[];
}

export type NeighborhoodLoader = (districtId: number) => Promise<{ id: number; name: string }[]>;

type Loc = CriteriaInput['locations'][number];
/** Seçilmiş ama "Konumu ekle" ile eklenmemiş konum: İleri / Kaydet'te otomatik eklenir (kullanıcının seçimi kaybolmaz) */
export type PendingLocation = Loc | null;

/** Bekleyen konumu listeye ekleyerek kaydedilecek değeri döndürür */
export function withPendingLocation(value: CriteriaInput, p: PendingLocation): CriteriaInput {
  if (!p || value.location_any) return value;
  const key = (l: Loc) => `${l.city_id}-${l.district_id ?? 0}-${l.neighborhood_id ?? 0}`;
  if (value.locations.some((l) => key(l) === key(p))) return value;
  return { ...value, locations: [...value.locations, p] };
}

export type SetField = <K extends keyof CriteriaInput>(key: K, value: CriteriaInput[K]) => void;

export function PurposeFields({
  value,
  set,
  idPrefix,
  taxonomy,
  compact,
}: {
  value: CriteriaInput;
  set: SetField;
  idPrefix: string;
  taxonomy: CriteriaTaxonomy;
  compact?: boolean;
}) {
  const t = useT(KRITER_FORMU);
  const tKriter = useT(KRITER);
  const types = taxonomy.propertyTypes.filter((x) => !value.category || x.category === value.category);
  const anyTypes = Array.isArray(value.property_type_ids) && value.property_type_ids.length === 0;
  const selected = new Set(value.property_type_ids ?? []);
  return (
    <div className="space-y-4">
      <SegmentedControl<'sale' | 'rent'>
        label={t('amac')}
        value={value.listing_type}
        onValueChange={(v) => set('listing_type', v)}
        options={[
          { value: 'sale', label: t('satinAlmak') },
          { value: 'rent', label: t('kiralamak') },
        ]}
        className="w-full"
      />
      <div>
        <p id={`${idPrefix}-cat`} className="mb-2 text-[13px] font-semibold text-foreground/85">
          {t('tur')}
        </p>
        <div role="group" aria-labelledby={`${idPrefix}-cat`} className="flex flex-wrap gap-2">
          {CRITERIA_CATEGORIES.filter((c) => !compact || c !== 'diger').map((c) => (
            <ChoiceChip
              key={c}
              size="sm"
              pressed={value.category === c}
              onPressedChange={(on) => {
                set('category', on ? c : null);
                // Kategori değişince uyuşmayan türler ve konut dışı oda sayısı temizlenir
                set('property_type_ids', null);
                if (!roomsApply(on ? c : null)) set('room_counts', null);
              }}
            >
              {tKriter(`kategori.${c}`)}
            </ChoiceChip>
          ))}
        </div>
      </div>
      {value.category && (
        <div>
          <p id={`${idPrefix}-types`} className="mb-2 text-[13px] font-semibold text-foreground/85">
            {t('altTur')} <span className="font-normal text-muted-foreground">{t('birdenCok')}</span>
          </p>
          <div role="group" aria-labelledby={`${idPrefix}-types`} className="flex flex-wrap gap-2">
            <ChoiceChip size="sm" pressed={anyTypes} onPressedChange={(on) => set('property_type_ids', on ? [] : null)}>
              {t('farkEtmez')}
            </ChoiceChip>
            {types.map((x) => (
              <ChoiceChip
                key={x.id}
                size="sm"
                pressed={selected.has(x.id)}
                onPressedChange={(on) => {
                  const next = new Set(selected);
                  if (on) next.add(x.id);
                  else next.delete(x.id);
                  set('property_type_ids', next.size ? [...next] : null);
                }}
              >
                {x.name}
              </ChoiceChip>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function LocationPicker({
  value,
  set,
  taxonomy,
  loadNeighborhoods,
  max = 20,
  onPendingChange,
  initialNames,
}: {
  value: CriteriaInput;
  set: SetField;
  taxonomy: CriteriaTaxonomy;
  loadNeighborhoods: NeighborhoodLoader;
  max?: number;
  onPendingChange?: (p: PendingLocation) => void;
  /** Düzenlemede mevcut mahalle adları */
  initialNames?: Record<number, string>;
}) {
  const t = useT(KRITER_FORMU);
  const uid = useId();
  const [announce, setAnnounce] = useState('');
  const [city, setCity] = useState<number | ''>(taxonomy.cities.length === 1 ? taxonomy.cities[0]!.id : '');
  const [district, setDistrict] = useState<number | ''>('');
  const [neighborhood, setNeighborhood] = useState<number | ''>('');
  const [hoods, setHoods] = useState<{ id: number; name: string }[]>([]);
  const [loading, start] = useTransition();
  // Yalnız son seçilen ilçenin mahalle yanıtı uygulanır (hızlı ilçe değişiminde eski yanıt yenisinin üstüne yazılmaz)
  const hoodReq = useRef(0);
  const names = {
    city: (id: number) => taxonomy.cities.find((c) => c.id === id)?.name ?? '—',
    district: (id: number | null | undefined) => (id ? (taxonomy.districts.find((d) => d.id === id)?.name ?? '—') : null),
  };
  const [hoodNames, setHoodNames] = useState<Record<number, string>>(initialNames ?? {});
  const districts = taxonomy.districts.filter((d) => d.city_id === city);
  const list = value.locations;

  // İl yalnız varsayılan (tek il) ise ve ilçe seçilmemişse bekleyen konum sayılmaz: kullanıcı bilinçli seçim yapmadı
  const pendingOf = (c: number | '', d: number | '', n: number | ''): Loc | null =>
    c && (d || taxonomy.cities.length > 1) ? { city_id: c, district_id: d || null, neighborhood_id: n || null } : null;
  const pendingRaw = pendingOf(city, district, neighborhood);
  // Seçim zaten listede ise "eklenmemiş" uyarısı gösterilmez
  const pending =
    pendingRaw &&
    !list.some(
      (l) =>
        l.city_id === pendingRaw.city_id && (l.district_id ?? null) === pendingRaw.district_id && (l.neighborhood_id ?? null) === pendingRaw.neighborhood_id,
    )
      ? pendingRaw
      : null;
  const labelOf = (l: Loc, extraHood?: string) =>
    [names.city(l.city_id), names.district(l.district_id), l.neighborhood_id ? (hoodNames[l.neighborhood_id] ?? extraHood ?? t('mahalle')) : null]
      .filter(Boolean)
      .join(' › ');

  function add() {
    if (!city) return;
    const loc = { city_id: city, district_id: district || null, neighborhood_id: neighborhood || null };
    const hoodName = neighborhood ? hoods.find((x) => x.id === neighborhood)?.name : undefined;
    const key = (l: typeof loc) => `${l.city_id}-${l.district_id ?? 0}-${l.neighborhood_id ?? 0}`;
    if (list.some((l) => key({ city_id: l.city_id, district_id: l.district_id ?? null, neighborhood_id: l.neighborhood_id ?? null }) === key(loc))) return;
    if (neighborhood) setHoodNames((h) => ({ ...h, [neighborhood]: hoods.find((x) => x.id === neighborhood)?.name ?? '' }));
    set('locations', [...list, loc]);
    set('location_any', false);
    setAnnounce(t('eklendi', { konum: labelOf(loc, hoodName) }));
    setNeighborhood('');
  }

  return (
    <div className="space-y-3">
      <p className="sr-only" role="status">
        {announce}
      </p>
      <Checkbox
        id={`${uid}-any`}
        checked={value.location_any}
        onChange={(e) => {
          set('location_any', e.currentTarget.checked);
          if (e.currentTarget.checked) set('locations', []);
        }}
        label={t('konumFarkEtmez')}
      />
      {!value.location_any && (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={t('il')} htmlFor={`${uid}-city`}>
              <Select
                id={`${uid}-city`}
                value={city}
                onChange={(e) => {
                  const c = e.target.value ? Number(e.target.value) : '';
                  setCity(c);
                  onPendingChange?.(pendingOf(c, '', ''));
                  setDistrict('');
                  setNeighborhood('');
                  setHoods([]);
                  hoodReq.current++;
                }}
              >
                <option value="">{t('secin')}</option>
                {taxonomy.cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('ilce')} htmlFor={`${uid}-district`} optional>
              <Select
                id={`${uid}-district`}
                value={district}
                disabled={!city}
                onChange={(e) => {
                  const d = e.target.value ? Number(e.target.value) : '';
                  setDistrict(d);
                  onPendingChange?.(pendingOf(city, d, ''));
                  setNeighborhood('');
                  setHoods([]);
                  const ticket = ++hoodReq.current;
                  if (d)
                    start(async () => {
                      try {
                        const h = await loadNeighborhoods(d);
                        if (hoodReq.current === ticket) setHoods(h);
                      } catch {
                        if (hoodReq.current === ticket) setHoods([]);
                      }
                    });
                }}
              >
                <option value="">{t('tumIlceler')}</option>
                {districts.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('mahalle')} htmlFor={`${uid}-hood`} optional>
              <Select
                id={`${uid}-hood`}
                value={neighborhood}
                disabled={!district || loading}
                aria-busy={loading || undefined}
                onChange={(e) => {
                  const n = e.target.value ? Number(e.target.value) : '';
                  setNeighborhood(n);
                  onPendingChange?.(pendingOf(city, district, n));
                }}
              >
                <option value="">{loading ? t('yukleniyor') : t('tumMahalleler')}</option>
                {hoods.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Button id={`${uid}-add`} type="button" variant="outline" size="sm" onClick={add} disabled={!city || list.length >= max}>
            <Plus /> {t('konumuEkle')}
          </Button>
          {pending && (
            <p className="text-[12.5px] text-muted-foreground">
              {t('eklenmemisKonum')}
            </p>
          )}
          {list.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label={t('secilenKonumlar')}>
              {list.map((l, i) => {
                const label = [names.city(l.city_id), names.district(l.district_id), l.neighborhood_id ? (hoodNames[l.neighborhood_id] ?? t('mahalle')) : null]
                  .filter(Boolean)
                  .join(' › ');
                return (
                  <li
                    key={`${l.city_id}-${l.district_id ?? 0}-${l.neighborhood_id ?? 0}`}
                    className="inline-flex items-center gap-1.5 rounded-full bg-primary-soft py-1 pr-1 pl-3 text-[13px] font-semibold text-primary-ink"
                  >
                    <MapPin className="size-3.5" aria-hidden />
                    {label}
                    <button
                      type="button"
                      onClick={() => {
                        set(
                          'locations',
                          list.filter((_, j) => j !== i),
                        );
                        setAnnounce(t('kaldirildi', { konum: label }));
                        document.getElementById(`${uid}-add`)?.focus();
                      }}
                      className="flex size-7 items-center justify-center rounded-full hover:bg-primary/10 pointer-coarse:size-11"
                      aria-label={t('konumuKaldir', { konum: label })}
                    >
                      <X className="size-3.5" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/** Tam sayı girişi: kullanıcı "4.500.000" (İngilizcede "4,500,000" da) yazabilir; hatalı girdi alan hatası olarak gösterilir */
function NumberInput({
  id,
  value,
  onChange,
  placeholder,
  invalid,
  label,
  describedBy,
}: {
  id: string;
  value: number | null | undefined;
  onChange: (v: number | null) => void;
  placeholder?: string;
  invalid?: boolean;
  label: string;
  describedBy?: string;
}) {
  const locale = useLocale();
  const [text, setText] = useState(value === null || value === undefined || Number.isNaN(value) ? '' : formatNumber(value, locale));
  const [bad, setBad] = useState(false);
  return (
    <span className="block">
      <label htmlFor={id} className="mb-1 block text-[12.5px] font-medium text-muted-foreground">
        {label}
      </label>
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="off"
        value={text}
        placeholder={placeholder}
        aria-invalid={bad || invalid || undefined}
        aria-describedby={describedBy}
        maxLength={17}
        onChange={(e) => {
          setText(e.target.value);
          const n = parseWholeNumber(e.target.value, locale);
          setBad(Number.isNaN(n));
          onChange(Number.isNaN(n) ? Number.NaN : n);
        }}
        onBlur={() => {
          const n = parseWholeNumber(text, locale);
          if (n !== null && !Number.isNaN(n)) setText(formatNumber(n, locale));
        }}
      />
    </span>
  );
}

export function BudgetField({ value, set, idPrefix, error }: { value: CriteriaInput; set: SetField; idPrefix: string; error?: string }) {
  const t = useT(KRITER_FORMU);
  const sym = CURRENCY_SYMBOLS[value.currency as keyof typeof CURRENCY_SYMBOLS] ?? '';
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-[13px] font-semibold text-foreground/85">{t('butce')}</legend>
      <Checkbox
        id={`${idPrefix}-budget-any`}
        checked={value.budget_any}
        onChange={(e) => set('budget_any', e.currentTarget.checked)}
        label={t('butceFarkEtmez')}
      />
      {!value.budget_any && (
        <div className="grid grid-cols-[1fr_1fr_6.5rem] items-end gap-2">
          <NumberInput
            id={`${idPrefix}-bmin`}
            label={t('enAzTutar', { simge: sym })}
            placeholder={t('enAzTutarOrnek')}
            value={value.budget_min}
            onChange={(v) => set('budget_min', v)}
            describedBy={error ? `${idPrefix}-budget-err` : undefined}
          />
          <NumberInput
            id={`${idPrefix}-bmax`}
            label={t('enCokTutar', { simge: sym })}
            placeholder={t('enCokTutarOrnek')}
            value={value.budget_max}
            onChange={(v) => set('budget_max', v)}
            invalid={Boolean(error)}
            describedBy={error ? `${idPrefix}-budget-err` : undefined}
          />
          <span className="block">
            <label htmlFor={`${idPrefix}-cur`} className="mb-1 block text-[12.5px] font-medium text-muted-foreground">
              {t('paraBirimi')}
            </label>
            <Select id={`${idPrefix}-cur`} value={value.currency} onChange={(e) => set('currency', e.target.value as CriteriaInput['currency'])}>
              {CRITERIA_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c} {CURRENCY_SYMBOLS[c]}
                </option>
              ))}
            </Select>
          </span>
        </div>
      )}
      {error && (
        <p id={`${idPrefix}-budget-err`} role="alert" className="text-[13px] font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function AreaField({ value, set, idPrefix, error }: { value: CriteriaInput; set: SetField; idPrefix: string; error?: string }) {
  const t = useT(KRITER_FORMU);
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-[13px] font-semibold text-foreground/85">{t('alan')}</legend>
      <Checkbox id={`${idPrefix}-m2-any`} checked={value.m2_any} onChange={(e) => set('m2_any', e.currentTarget.checked)} label={t('alanFarkEtmez')} />
      {!value.m2_any && (
        <div className="grid grid-cols-2 gap-2">
          <NumberInput
            id={`${idPrefix}-m2min`}
            label={t('enAzAlan')}
            placeholder={t('enAzAlanOrnek')}
            value={value.m2_min}
            onChange={(v) => set('m2_min', v)}
            describedBy={error ? `${idPrefix}-m2-err` : undefined}
          />
          <NumberInput
            id={`${idPrefix}-m2max`}
            label={t('enCokAlan')}
            placeholder={t('enCokAlanOrnek')}
            value={value.m2_max}
            onChange={(v) => set('m2_max', v)}
            invalid={Boolean(error)}
            describedBy={error ? `${idPrefix}-m2-err` : undefined}
          />
        </div>
      )}
      {error && (
        <p id={`${idPrefix}-m2-err`} role="alert" className="text-[13px] font-medium text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function RoomPicker({ value, set, idPrefix }: { value: CriteriaInput; set: SetField; idPrefix: string }) {
  const t = useT(KRITER_FORMU);
  const tKriter = useT(KRITER);
  const odaAdi = makeRoomLabel(tKriter, useFormat().formatRooms);
  if (!roomsApply(value.category)) return null;
  const any = Array.isArray(value.room_counts) && value.room_counts.length === 0;
  const selected = new Set(value.room_counts ?? []);
  return (
    <div>
      <p id={`${idPrefix}-rooms`} className="mb-2 text-[13px] font-semibold text-foreground/85">
        {t('odaSayisi')}
      </p>
      <div role="group" aria-labelledby={`${idPrefix}-rooms`} className="flex flex-wrap gap-2">
        <ChoiceChip size="sm" pressed={any} onPressedChange={(on) => set('room_counts', on ? [] : null)}>
          {t('farkEtmez')}
        </ChoiceChip>
        {ROOM_OPTIONS.map((r) => (
          <ChoiceChip
            key={r}
            size="sm"
            pressed={selected.has(r)}
            onPressedChange={(on) => {
              const next = new Set(selected);
              if (on) next.add(r);
              else next.delete(r);
              set('room_counts', next.size ? [...next].sort((a, b) => a - b) : null);
            }}
          >
            {odaAdi(r)}
          </ChoiceChip>
        ))}
      </div>
    </div>
  );
}

/** Üç durumlu seçim: yok · tercih · zorunlu. Zorunlu ve tercih renk ve metinle ayrılır (yalnız renk değil). */
export function FeaturePicker({ value, set, taxonomy }: { value: CriteriaInput; set: SetField; taxonomy: CriteriaTaxonomy }) {
  const t = useT(KRITER_FORMU);
  const ipucu = t('dokunma', { tercih: '|', zorunlu: '|' }).split('|');
  const grupAdlari: Record<string, string> = etiketHaritasi(KRITER_FORMU, 'grup', t);
  const uid = useId();
  const [announce, setAnnounce] = useState('');
  const req = new Set(value.required_feature_ids);
  const pref = new Set(value.preferred_feature_ids);
  const groups = [...new Set(taxonomy.features.map((f) => f.feature_group))];
  function cycle(id: number) {
    const r = new Set(req);
    const p = new Set(pref);
    const label = taxonomy.features.find((f) => f.id === id)?.label ?? '';
    if (r.has(id)) {
      r.delete(id);
      setAnnounce(t('durumYok', { ozellik: label }));
    } else if (p.has(id)) {
      p.delete(id);
      r.add(id);
      setAnnounce(t('durumZorunlu', { ozellik: label }));
    } else {
      p.add(id);
      setAnnounce(t('durumTercih', { ozellik: label }));
    }
    set('required_feature_ids', [...r]);
    set('preferred_feature_ids', [...p]);
  }
  return (
    <div className="space-y-4">
      <p className="sr-only" role="status">
        {announce}
      </p>
      <p id={`${uid}-help`} className="text-[13px] text-muted-foreground">
        {ipucu[0]}
        <strong className="text-foreground">{t('tercih')}</strong>
        {ipucu[1]}
        <strong className="text-danger">{t('zorunlu')}</strong>
        {ipucu[2]}
      </p>
      {groups.map((g) => (
        <div key={g} role="group" aria-labelledby={`${uid}-${g}`}>
          <p id={`${uid}-${g}`} className="mb-2 text-[12px] font-bold tracking-wide text-muted-foreground uppercase">
            {grupAdlari[g] ?? g}
          </p>
          <div className="flex flex-wrap gap-2">
            {taxonomy.features
              .filter((f) => f.feature_group === g)
              .map((f) => {
                const state = req.has(f.id) ? 'required' : pref.has(f.id) ? 'preferred' : 'none';
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => cycle(f.id)}
                    aria-describedby={`${uid}-help`}
                    data-state={state}
                    className={cn(
                      'inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition-colors pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                      state === 'required' && 'border-danger bg-danger-soft text-danger',
                      state === 'preferred' && 'border-primary bg-primary-soft text-primary-ink',
                      state === 'none' && 'border-border-strong bg-surface text-foreground/85 hover:border-foreground/50',
                    )}
                  >
                    {state !== 'none' && <span className="text-[11px] font-bold uppercase">{state === 'required' ? t('rozetZorunlu') : t('rozetTercih')}</span>}
                    {f.label}
                    {state === 'none' && <span className="sr-only"> {t('secilmediEk')}</span>}
                  </button>
                );
              })}
          </div>
        </div>
      ))}
    </div>
  );
}
