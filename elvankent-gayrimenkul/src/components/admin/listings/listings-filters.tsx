'use client';

import { useT } from '#i18n';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { NumberInput } from '@/components/ui/number-input';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/form-controls';
import { etiketSecenekleri } from '@/i18n/cekirdek';
import { ILAN_LISTESI } from '@/i18n/tr/panel/ilan-listesi';
import { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { cn } from '@/lib/utils';

/** İlan tablosu filtreleri: tüm durum URL'de tutulur (paylaşılabilir, geri tuşu çalışır) */
export function ListingsFilters() {
  const [t, tOrtak, tIlan] = [useT(ILAN_LISTESI), useT(PANEL_ORTAK), useT(ILAN)];
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [minPrice, setMinPrice] = useState(params.get('fiyat_min') ?? '');
  const [maxPrice, setMaxPrice] = useState(params.get('fiyat_max') ?? '');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    next.delete('sayfa');
    const qs = next.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  }

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  function onSearch(value: string) {
    setQ(value);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => update({ q: value.trim() || null }), 350);
  }

  const active = ['q', 'tip', 'kategori', 'tarih', 'fiyat_min', 'fiyat_max'].some((k) => params.get(k));

  return (
    <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-center">
      <div className="relative flex-1 md:max-w-md 2xl:max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <label htmlFor="listing-search" className="sr-only">
          {t('ara')}
        </label>
        <input
          id="listing-search"
          type="search"
          value={q}
          onChange={(e) => onSearch(e.target.value)}
          placeholder={t('araOrnek')}
          maxLength={60}
          className="h-11 w-full rounded-xl border border-border bg-surface pr-10 pl-10 text-base sm:text-sm placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/12 focus:outline-none"
        />
        {pending && <Loader2 className="absolute top-1/2 right-3.5 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-label={t('yukleniyor')} />}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <Select aria-label={t('tur')} value={params.get('tip') ?? ''} onChange={(e) => update({ tip: e.target.value || null })} className="h-11 sm:w-40">
          <option value="">{t('tumTurler')}</option>
          {etiketSecenekleri(ILAN, 'tur', tIlan).map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <Select aria-label={t('eklenme')} value={params.get('tarih') ?? ''} onChange={(e) => update({ tarih: e.target.value || null })} className="h-11 sm:w-40">
          <option value="">{t('tumTarihler')}</option>
          <option value="7">{t('son7')}</option>
          <option value="30">{t('son30')}</option>
          <option value="90">{t('son90')}</option>
          <option value="365">{t('son365')}</option>
        </Select>
        <Select aria-label={t('kategori')} wrapperClassName="col-span-2 sm:col-span-1" value={params.get('kategori') ?? ''} onChange={(e) => update({ kategori: e.target.value || null })} className="h-11 sm:w-52">
          <option value="">{t('tumKategoriler')}</option>
          {etiketSecenekleri(ILAN, 'kategori', tIlan).map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <Select aria-label={t('siralama')} wrapperClassName="col-span-2 sm:col-span-1" value={params.get('sirala') ?? 'guncel'} onChange={(e) => update({ sirala: e.target.value === 'guncel' ? null : e.target.value })} className="h-11 sm:w-52">
          {etiketSecenekleri(ILAN_LISTESI, 'sira', t).map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
        <div className="col-span-2 flex items-center gap-2">
          <NumberInput aria-label={t('enDusuk')} placeholder={t('min')} value={minPrice} onValueChange={setMinPrice} onBlur={() => update({ fiyat_min: minPrice || null })} className="h-11 sm:w-28" />
          <span className="text-muted-foreground" aria-hidden>
            –
          </span>
          <NumberInput aria-label={t('enYuksek')} placeholder={t('max')} value={maxPrice} onValueChange={setMaxPrice} onBlur={() => update({ fiyat_max: maxPrice || null })} className="h-11 sm:w-28" />
        </div>
        {active && (
          <Button
            variant="ghost"
            size="sm"
            className="col-span-2 sm:col-span-1"
            onClick={() => {
              setQ('');
              setMinPrice('');
              setMaxPrice('');
              const keep = new URLSearchParams();
              if (params.get('durum')) keep.set('durum', params.get('durum') as string);
              startTransition(() => router.replace(keep.size ? `${pathname}?${keep}` : pathname, { scroll: false }));
            }}
          >
            <X /> {tOrtak('suzgecTemizle')}
          </Button>
        )}
      </div>
    </div>
  );
}

/**
 * Süzgeçler yüklenene kadar gösterilen iskelet (Suspense fallback). ListingsFilters ile AYNI düzen ve ölçüler:
 * aynı kapsayıcı / ızgara sınıfları ve aynı genişlikte 44 px'lik kutular. Böylece süzgeçler sonradan gelince liste
 * kaymaz (telefonda eski 44 px'lik yer tutucu listeyi ~210 px itiyor, açık satır menüsünü ekran dışına taşıyordu).
 * `active`: sunucunun bildiği süzgeç durumu; "Filtreleri temizle" düğmesi satırı da aynı yeri tutar.
 */
export function ListingsFiltersSkeleton({ active = false }: { active?: boolean }) {
  const tOrtak = useT(PANEL_ORTAK);
  const box = 'h-11 w-full rounded-xl border border-border bg-surface';
  return (
    <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-center" aria-hidden data-testid="listings-filters-skeleton">
      <div className="relative flex-1 md:max-w-md 2xl:max-w-sm">
        <div className={box} />
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <div className="relative">
          <div className={cn(box, 'sm:w-40')} />
        </div>
        <div className="relative">
          <div className={cn(box, 'sm:w-40')} />
        </div>
        <div className="relative col-span-2 sm:col-span-1">
          <div className={cn(box, 'sm:w-52')} />
        </div>
        <div className="relative col-span-2 sm:col-span-1">
          <div className={cn(box, 'sm:w-52')} />
        </div>
        <div className="col-span-2 flex items-center gap-2">
          <div className={cn(box, 'sm:w-28')} />
          <span className="text-muted-foreground">–</span>
          <div className={cn(box, 'sm:w-28')} />
        </div>
        {active && (
          <Button variant="ghost" size="sm" className="invisible col-span-2 sm:col-span-1" tabIndex={-1}>
            <X /> {tOrtak('suzgecTemizle')}
          </Button>
        )}
      </div>
    </div>
  );
}
