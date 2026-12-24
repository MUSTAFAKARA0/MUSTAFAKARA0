'use client';

import { useT } from '#i18n';
import { useMemo } from 'react';
import { Info, MapPin } from 'lucide-react';
import { LazyMap } from '@/components/common/maps/lazy-map';
import { SegmentedControl } from '@/components/ui/choice';
import { Checkbox, Field, Input, Switch } from '@/components/ui/form-controls';
import { useDistrictNeighborhoods } from '@/components/admin/use-neighborhoods';
import { useFormat } from '@/hooks/use-format';
import { etiketHaritasi, etiketSecenekleri } from '@/i18n/cekirdek';
import { ILAN_DUZENLEYICI } from '@/i18n/tr/panel/ilan-duzenleyici';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { initialMapCity } from '@/modules/properties/map-city';
import { cn } from '@/lib/utils';
import {
  CURRENCY_LABELS,
  floorOptions,
  roomsLabel,
  type CurrencyCode,
  type ListingType,
  type LocationPrecision,
} from '@/modules/properties/constants';
import { useEditor } from './editor-context';
import { PriceWarning } from './price-warning';
import { MultiChips, NumberField, SelectField, StepSection, TextAreaField, TextField, TriState } from './fields';

export function StepBasics() {
  const [t, tIlan] = [useT(ILAN_DUZENLEYICI), useT(ILAN)];
  const kategoriler: Record<string, string> = etiketHaritasi(ILAN, 'kategori', tIlan);
  const { values, set, errors, taxonomy, readOnly } = useEditor();
  const types = taxonomy.propertyTypes.map((x) => ({ value: x.id, label: x.name, group: kategoriler[x.category] }));
  const isRent = values.listing_type === 'rent';
  // KT-15: arsada aidat yok; daha önce girilmiş bir değer varsa temizlenebilsin diye alan yine görünür
  const isLand = taxonomy.propertyTypes.find((t) => t.id === values.property_type_id)?.category === 'arsa';
  const showDues = !isLand || values.dues != null;
  return (
    <div className="space-y-8">
      <StepSection title={t('ilan')} description={t('ilanAciklama')}>
        <div className="space-y-5">
          <TextField
            label={t('ilanBasligi')}
            name="title"
            required
            value={values.title}
            onChange={(v) => set('title', v)}
            maxLength={120}
            counter
            errors={errors}
            disabled={readOnly}
            hint={t('baslikIpucu')}
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <p className="mb-1.5 text-[13px] font-semibold text-foreground/85">{t('ilanTuru')}</p>
              <SegmentedControl<ListingType>
                label={t('ilanTuru')}
                value={values.listing_type}
                onValueChange={(v) => !readOnly && set('listing_type', v)}
                options={etiketSecenekleri(ILAN, 'tur', tIlan)}
                className="w-full"
              />
            </div>
            <SelectField
              label={t('emlakTipi')}
              name="property_type_id"
              required
              value={values.property_type_id}
              onChange={(v) => v && set('property_type_id', Number(v))}
              options={types}
              errors={errors}
              disabled={readOnly}
            />
          </div>
        </div>
      </StepSection>

      <StepSection title={t('fiyat')} description={t('fiyatAciklama')}>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-[1fr_10rem]">
          <NumberField label={isRent ? t('aylikKira') : t('satisFiyati')} name="price" value={values.price} onChange={(v) => set('price', v)} errors={errors} disabled={readOnly} />
          <SelectField
            label={t('paraBirimi')}
            name="currency"
            value={values.currency}
            onChange={(v) => v && set('currency', v as CurrencyCode)}
            options={Object.entries(CURRENCY_LABELS).map(([value, label]) => ({ value, label }))}
            placeholder={t('secin')}
            errors={errors}
            disabled={readOnly}
          />
        </div>
        <PriceWarning />
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          {showDues && <NumberField label={t('aidat')} name="dues" value={values.dues} onChange={(v) => set('dues', v)} suffix="₺" errors={errors} disabled={readOnly} />}
          {isRent && <NumberField label={t('depozito')} name="deposit" value={values.deposit} onChange={(v) => set('deposit', v)} suffix="₺" errors={errors} disabled={readOnly} />}
        </div>
        <div className="mt-5">
          <Switch
            label={t('pazarlik')}
            description={t('pazarlikAciklama')}
            checked={values.price_negotiable}
            onCheckedChange={(v) => set('price_negotiable', v)}
            disabled={readOnly}
          />
        </div>
      </StepSection>
    </div>
  );
}

export function StepLocation() {
  const [t, tIlan] = [useT(ILAN_DUZENLEYICI), useT(ILAN)];
  const hassasiyetler = etiketHaritasi(ILAN, 'hassasiyet', tIlan);
  const { values, set, errors, taxonomy, location, setLocation, map, readOnly } = useEditor();
  const districts = taxonomy.districts.filter((d) => d.city_id === values.city_id);
  const { items: neighborhoods, loading: hoodsLoading } = useDistrictNeighborhoods(values.district_id, taxonomy.neighborhoods);
  const fallbackCenter = useMemo(() => {
    const n = neighborhoods.find((x) => x.id === values.neighborhood_id);
    const d = taxonomy.districts.find((x) => x.id === values.district_id);
    const c = initialMapCity(taxonomy.cities, (x) => x.id === values.city_id);
    const point = [n, d, c].find((x) => x?.latitude !== null && x?.latitude !== undefined && x?.longitude !== null);
    return point ? { lat: Number(point.latitude), lng: Number(point.longitude) } : { lat: 39.925, lng: 32.837 };
  }, [taxonomy, neighborhoods, values.city_id, values.district_id, values.neighborhood_id]);
  const center = location.latitude !== null && location.longitude !== null ? { lat: location.latitude, lng: location.longitude } : fallbackCenter;

  return (
    <div className="space-y-8">
      <StepSection title={t('bolge')} description={t('bolgeAciklama')}>
        <div className="grid gap-5 sm:grid-cols-3">
          <SelectField
            label={t('il')}
            name="city_id"
            required
            value={values.city_id}
            onChange={(v) => {
              set('city_id', v ? Number(v) : null);
              set('district_id', null);
              set('neighborhood_id', null);
            }}
            options={taxonomy.cities.map((c) => ({ value: c.id, label: c.name }))}
            errors={errors}
            disabled={readOnly}
          />
          <SelectField
            label={t('ilce')}
            name="district_id"
            required
            value={values.district_id}
            onChange={(v) => {
              set('district_id', v ? Number(v) : null);
              set('neighborhood_id', null);
            }}
            options={districts.map((d) => ({ value: d.id, label: d.name }))}
            errors={errors}
            disabled={readOnly || !values.city_id}
          />
          <SelectField
            label={t('mahalle')}
            name="neighborhood_id"
            value={values.neighborhood_id}
            onChange={(v) => set('neighborhood_id', v ? Number(v) : null)}
            options={neighborhoods.map((n) => ({ value: n.id, label: n.name }))}
            errors={errors}
            disabled={readOnly || !values.district_id}
            placeholder={hoodsLoading ? t('yukleniyor') : neighborhoods.length ? t('secin') : t('mahalleYok')}
          />
        </div>
      </StepSection>

      <StepSection
        title={t('haritaBaslik')}
        description={t('haritaAciklama')}
      >
        <Field label={t('acikAdres')} htmlFor="loc-address" hint={t('acikAdresIpucu')}>
          <Input id="loc-address" value={location.address ?? ''} maxLength={300} onChange={(e) => setLocation({ address: e.target.value })} disabled={readOnly} />
        </Field>
        <div className="mt-5">
          <p className="mb-2 flex items-center gap-2 text-[13px] font-semibold text-foreground/85">
            <MapPin className="size-4" aria-hidden /> {t('haritadaIsaretle')}
            <span className="font-normal text-muted-foreground">{t('haritaIpucu')}</span>
          </p>
          <LazyMap
            key={`${fallbackCenter.lat}-${fallbackCenter.lng}-${location.latitude === null}`}
            center={center}
            mode="pin"
            editable={!readOnly}
            onChange={(p) => setLocation({ latitude: Number(p.lat.toFixed(6)), longitude: Number(p.lng.toFixed(6)) })}
            zoom={location.latitude !== null ? 16 : 14}
            attribution={map.attribution}
            maxZoom={map.maxZoom}
            ariaLabel={t('haritaSecimi')}
            className="h-[340px] overflow-hidden rounded-2xl border border-border"
          />
          <p className="numeric mt-2 text-[12.5px] text-muted-foreground">
            {location.latitude !== null ? t('secilenNokta', { enlem: location.latitude, boylam: String(location.longitude) }) : t('noktaYok')}
            {location.latitude !== null && !readOnly && (
              <button type="button" className="ml-2 font-semibold text-primary-ink hover:underline" onClick={() => setLocation({ latitude: null, longitude: null })}>
                {t('noktaKaldir')}
              </button>
            )}
          </p>
        </div>
        <div className="mt-6">
          <p className="mb-2 text-[13px] font-semibold text-foreground/85">{t('sitedeGosterim')}</p>
          <div className="grid gap-2 sm:grid-cols-3">
            {(['approximate', 'neighborhood', 'exact'] as LocationPrecision[]).map((p) => (
              <button
                key={p}
                type="button"
                disabled={readOnly}
                aria-pressed={values.location_precision === p}
                onClick={() => set('location_precision', p)}
                className={cn(
                  'rounded-xl border px-3.5 py-3 text-left text-[13px] transition',
                  values.location_precision === p ? 'border-primary bg-primary-soft text-primary-ink' : 'border-border hover:border-border-strong',
                )}
              >
                <span className="block font-semibold">{hassasiyetler[p]}</span>
                <span className="mt-0.5 block text-muted-foreground">{t(`hassasiyet.${p}`)}</span>
              </button>
            ))}
          </div>
          {values.location_precision === 'exact' && (
            <p className="mt-3 flex items-start gap-2 rounded-xl bg-warning-soft p-3 text-[12.5px] text-warning">
              <Info className="mt-0.5 size-4 shrink-0" aria-hidden /> {t('kesinKonumUyari')}
            </p>
          )}
        </div>
      </StepSection>
    </div>
  );
}

export function StepDetails() {
  const { formatRooms } = useFormat();
  const [t, tIlan] = [useT(ILAN_DUZENLEYICI), useT(ILAN)];
  const grupAdlari: Record<string, string> = etiketHaritasi(ILAN, 'ozellikGrubu', tIlan);
  const { values, set, errors, taxonomy, featureIds, setFeatureIds, readOnly } = useEditor();
  const category = taxonomy.propertyTypes.find((x) => x.id === values.property_type_id)?.category ?? 'konut';
  const isLand = category === 'arsa';
  const isBuilding = category === 'konut' || category === 'ticari';
  const groups = useMemo(() => {
    const allowed = isLand ? ['arsa', 'ulasim', 'muhit', 'diger'] : category === 'ticari' ? ['ticari', 'ic', 'dis', 'ulasim', 'muhit', 'diger'] : ['konut', 'ic', 'dis', 'ulasim', 'muhit', 'diger'];
    return allowed
      .map((g) => ({ key: g, items: taxonomy.features.filter((f) => f.feature_group === g) }))
      .filter((g) => g.items.length > 0);
  }, [taxonomy.features, category, isLand]);

  return (
    <div className="space-y-8">
      <StepSection title={t('alanOda')}>
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          <NumberField label={t('brutAlan')} name="gross_m2" suffix="m²" value={values.gross_m2} onChange={(v) => set('gross_m2', v)} errors={errors} disabled={readOnly} />
          {!isLand && <NumberField label={t('netAlan')} name="net_m2" suffix="m²" value={values.net_m2} onChange={(v) => set('net_m2', v)} errors={errors} disabled={readOnly} />}
          {isBuilding && (
            <>
              <NumberField label={t('odaSayisi')} name="room_count" value={values.room_count} max={50} onChange={(v) => set('room_count', v)} errors={errors} disabled={readOnly} />
              <NumberField
                label={t('salonSayisi')}
                name="living_room_count"
                value={values.living_room_count}
                max={10}
                onChange={(v) => set('living_room_count', v)}
                errors={errors}
                disabled={readOnly}
                hint={roomsLabel(values.room_count, values.living_room_count) ? t('sitede', { oda: formatRooms(roomsLabel(values.room_count, values.living_room_count), 'tam') ?? '' }) : undefined}
              />
              <NumberField label={t('banyoSayisi')} name="bathroom_count" value={values.bathroom_count} max={20} onChange={(v) => set('bathroom_count', v)} errors={errors} disabled={readOnly} />
              <NumberField label={t('balkonSayisi')} name="balcony_count" value={values.balcony_count} max={20} onChange={(v) => set('balcony_count', v)} errors={errors} disabled={readOnly} />
            </>
          )}
        </div>
      </StepSection>

      {isBuilding && (
        <StepSection title={t('bina')}>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <SelectField label={t('bulunduguKat')} name="floor" value={values.floor} onChange={(v) => set('floor', v)} options={floorOptions(tIlan)} errors={errors} disabled={readOnly} />
            <NumberField label={t('katSayisi')} name="total_floors" value={values.total_floors} max={200} onChange={(v) => set('total_floors', v)} errors={errors} disabled={readOnly} />
            <NumberField label={t('binaYasi')} name="building_age" value={values.building_age} max={200} onChange={(v) => set('building_age', v)} errors={errors} disabled={readOnly} hint={t('binaYasiIpucu')} />
            <SelectField label={t('isitma')} name="heating" value={values.heating} onChange={(v) => set('heating', v)} options={etiketSecenekleri(ILAN, 'isitma', tIlan)} errors={errors} disabled={readOnly} />
            <SelectField label={t('otopark')} name="parking" value={values.parking} onChange={(v) => set('parking', v)} options={etiketSecenekleri(ILAN, 'otopark', tIlan)} errors={errors} disabled={readOnly} />
            <SelectField label={t('kullanimDurumu')} name="usage_status" value={values.usage_status} onChange={(v) => set('usage_status', v)} options={etiketSecenekleri(ILAN, 'kullanim', tIlan)} errors={errors} disabled={readOnly} />
          </div>
          <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
            <TriState label={t('asansor')} value={values.has_elevator} onChange={(v) => set('has_elevator', v)} disabled={readOnly} />
            <TriState label={t('esyali')} value={values.is_furnished} onChange={(v) => set('is_furnished', v)} disabled={readOnly} />
            <TriState label={t('siteIcinde')} value={values.in_complex} onChange={(v) => set('in_complex', v)} disabled={readOnly} />
            <TriState label={t('klima')} value={values.has_air_conditioning} onChange={(v) => set('has_air_conditioning', v)} disabled={readOnly} />
          </div>
          {values.in_complex && (
            <TextField className="mt-5" label={t('siteAdi')} name="complex_name" value={values.complex_name} onChange={(v) => set('complex_name', v)} maxLength={120} errors={errors} disabled={readOnly} />
          )}
          <div className="mt-6 grid gap-6 sm:grid-cols-2">
            <MultiChips label={t('cephe')} options={etiketSecenekleri(ILAN, 'cephe', tIlan)} value={values.facades} onChange={(v) => set('facades', v)} />
            <MultiChips label={t('manzara')} options={etiketSecenekleri(ILAN, 'manzara', tIlan)} value={values.views} onChange={(v) => set('views', v)} />
          </div>
        </StepSection>
      )}

      {isLand && (
        <StepSection title={t('arsaImar')}>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <SelectField label={t('imarDurumu')} name="zoning_status" value={values.zoning_status} onChange={(v) => set('zoning_status', v)} options={etiketSecenekleri(ILAN, 'imar', tIlan)} errors={errors} disabled={readOnly} />
            <TextField label={t('adaNo')} name="block_no" value={values.block_no} onChange={(v) => set('block_no', v)} maxLength={20} errors={errors} disabled={readOnly} />
            <TextField label={t('parselNo')} name="parcel_no" value={values.parcel_no} onChange={(v) => set('parcel_no', v)} maxLength={20} errors={errors} disabled={readOnly} />
            <Field label={t('emsal')} htmlFor="far" error={errors.floor_area_ratio} hint={t('emsalIpucu')}>
              <Input
                id="far"
                inputMode="decimal"
                defaultValue={values.floor_area_ratio !== null ? (t.locale === 'tr' ? String(values.floor_area_ratio).replace('.', ',') : String(values.floor_area_ratio)) : ''}
                onBlur={(e) => {
                  const raw = e.target.value.trim().replace(',', '.');
                  set('floor_area_ratio', raw === '' ? null : Number.isFinite(Number(raw)) ? Number(raw) : values.floor_area_ratio);
                }}
                disabled={readOnly}
              />
            </Field>
            <TextField label={t('gabari')} name="height_limit" value={values.height_limit} onChange={(v) => set('height_limit', v)} maxLength={30} errors={errors} disabled={readOnly} hint={t('gabariIpucu')} />
          </div>
        </StepSection>
      )}

      <StepSection title={t('tapuIslem')}>
        <div className="grid gap-5 sm:grid-cols-2">
          <SelectField label={t('tapuDurumu')} name="deed_status" value={values.deed_status} onChange={(v) => set('deed_status', v)} options={etiketSecenekleri(ILAN, 'tapu', tIlan)} errors={errors} disabled={readOnly} />
        </div>
        <div className="mt-5 grid gap-2.5 sm:grid-cols-2">
          {values.listing_type === 'sale' && <TriState label={t('krediyeUygun')} value={values.credit_eligible} onChange={(v) => set('credit_eligible', v)} disabled={readOnly} />}
          <TriState label={t('takasaUygun')} value={values.swap_available} onChange={(v) => set('swap_available', v)} disabled={readOnly} />
          <TriState label={t('yatirimaUygun')} value={values.investment_suitable} onChange={(v) => set('investment_suitable', v)} disabled={readOnly} />
        </div>
      </StepSection>

      {groups.length > 0 && (
        <StepSection title={t('olanaklar')} description={t('olanaklarAciklama')}>
          <div className="space-y-6">
            {groups.map((group) => (
              <fieldset key={group.key}>
                <legend className="mb-2.5 text-[13px] font-semibold text-foreground/85">{grupAdlari[group.key] ?? group.key}</legend>
                <div className="grid gap-x-4 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
                  {group.items.map((f) => (
                    <Checkbox
                      key={f.id}
                      label={f.label}
                      checked={featureIds.includes(f.id)}
                      disabled={readOnly}
                      onChange={(e) => setFeatureIds(e.target.checked ? [...featureIds, f.id] : featureIds.filter((x) => x !== f.id))}
                    />
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
        </StepSection>
      )}
    </div>
  );
}

export function StepDescription() {
  const t = useT(ILAN_DUZENLEYICI);
  const { values, set, errors, readOnly } = useEditor();
  const length = (values.description ?? '').trim().length;
  return (
    <StepSection
      title={t('aciklama')}
      description={t('aciklamaRehberi')}
    >
      <TextAreaField
        label={t('ilanAciklamasi')}
        name="description"
        value={values.description}
        onChange={(v) => set('description', v)}
        maxLength={10_000}
        rows={14}
        errors={errors}
        disabled={readOnly}
        hint={length < 50 ? t('aciklamaKisa', { n: 50 - length }) : length < 300 ? t('aciklamaOrta') : t('aciklamaYeterli')}
        placeholder={t('aciklamaOrnek')}
      />
      <p className="mt-3 text-[12.5px] leading-relaxed text-muted-foreground">
        {t('aciklamaNotu')}
      </p>
    </StepSection>
  );
}
