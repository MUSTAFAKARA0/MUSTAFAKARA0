'use client';

import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { NumberInput } from '@/components/ui/number-input';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/form-controls';
import { CATEGORY_LABELS, LISTING_TYPE_LABELS } from '@/modules/properties/constants';
import { cn } from '@/lib/utils';

const SORTS = [
  { value: 'guncel', label: 'Son güncellenen' },
  { value: 'yeni', label: 'En yeni' },
  { value: 'eski', label: 'En eski' },
  { value: 'fiyat-artan', label: 'Fiyat (artan)' },
  { value: 'fiyat-azalan', label: 'Fiyat (azalan)' },
  { value: 'baslik', label: 'Başlık (A-Z)' },
];

/**
 * İlan tablosu filtreleri: tüm durum URL'de tutulur (paylaşılabilir, geri tuşu çalışır).
 *
 * Gezinme sürerken `params` eski adrestir. `target` istenen son sorgudur: her değişiklik onun üstüne yazılır, böylece art arda yapılan
 * değişiklikler birbirini silmez; sonucu değiştirmeyen çıkış (boş fiyat alanından Tab) yeniden gezinmez.
 */
export function ListingsFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [q, setQ] = useState(params.get('q') ?? '');
  const [minPrice, setMinPrice] = useState(params.get('fiyat_min') ?? '');
  const [maxPrice, setMaxPrice] = useState(params.get('fiyat_max') ?? '');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const target = useRef(params.toString());

  function go(next: URLSearchParams) {
    target.current = next.toString();
    const qs = next.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  }

  function update(changes: Record<string, string | null>) {
    const next = new URLSearchParams(target.current);
    if (Object.entries(changes).every(([key, value]) => (next.get(key) ?? '') === (value ?? ''))) return;
    for (const [key, value] of Object.entries(changes)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    next.delete('sayfa');
    go(next);
  }

  function cancelSearch() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }

  // Bekleyen gezinme yokken adres istenenden farklıysa dışarıdan değişmiştir (bağlantı, geri tuşu): farklı olan alanlar adrese uyar
  useEffect(() => {
    const now = params.toString();
    if (pending || now === target.current) return;
    const before = new URLSearchParams(target.current);
    target.current = now;
    const changed = (key: string) => (params.get(key) ?? '') !== (before.get(key) ?? '');
    if (changed('q')) {
      cancelSearch();
      setQ(params.get('q') ?? '');
    }
    if (changed('fiyat_min')) setMinPrice(params.get('fiyat_min') ?? '');
    if (changed('fiyat_max')) setMaxPrice(params.get('fiyat_max') ?? '');
  }, [params, pending]);

  useEffect(() => cancelSearch, []);

  function onSearch(value: string) {
    setQ(value);
    cancelSearch();
    timer.current = setTimeout(() => update({ q: value.trim() || null }), 350);
  }

  const active = ['q', 'tip', 'kategori', 'tarih', 'fiyat_min', 'fiyat_max'].some((k) => params.get(k));

  return (
    <div className="flex flex-col gap-3 2xl:flex-row 2xl:items-center">
      <div className="relative flex-1 md:max-w-md 2xl:max-w-sm">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <label htmlFor="listing-search" className="sr-only">
          İlanlarda ara
        </label>
        <input
          id="listing-search"
          type="search"
          value={q}
          onChange={(e) => onSearch(e.target.value)}
          placeholder="Başlık veya ilan no"
          maxLength={60}
          className="h-11 w-full rounded-xl border border-border bg-surface pr-10 pl-10 text-base sm:text-sm placeholder:text-muted-foreground/70 focus:border-primary focus:ring-4 focus:ring-primary/12 focus:outline-none"
        />
        {pending && <Loader2 className="absolute top-1/2 right-3.5 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-label="Yükleniyor" />}
      </div>
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
        <Select aria-label="İlan türü" value={params.get('tip') ?? ''} onChange={(e) => update({ tip: e.target.value || null })} className="h-11 sm:w-40">
          <option value="">Tüm türler</option>
          {Object.entries(LISTING_TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <Select aria-label="Eklenme tarihi" value={params.get('tarih') ?? ''} onChange={(e) => update({ tarih: e.target.value || null })} className="h-11 sm:w-40">
          <option value="">Tüm tarihler</option>
          <option value="7">Son 7 gün</option>
          <option value="30">Son 30 gün</option>
          <option value="90">Son 90 gün</option>
          <option value="365">Son 1 yıl</option>
        </Select>
        <Select aria-label="Kategori" wrapperClassName="col-span-2 sm:col-span-1" value={params.get('kategori') ?? ''} onChange={(e) => update({ kategori: e.target.value || null })} className="h-11 sm:w-52">
          <option value="">Tüm kategoriler</option>
          {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Select>
        <Select aria-label="Sıralama" wrapperClassName="col-span-2 sm:col-span-1" value={params.get('sirala') ?? 'guncel'} onChange={(e) => update({ sirala: e.target.value === 'guncel' ? null : e.target.value })} className="h-11 sm:w-52">
          {SORTS.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
        <div className="col-span-2 flex items-center gap-2">
          <NumberInput aria-label="En düşük fiyat" placeholder="Min ₺" value={minPrice} onValueChange={setMinPrice} onBlur={() => update({ fiyat_min: minPrice || null })} className="h-11 sm:w-28" />
          <span className="text-muted-foreground" aria-hidden>
            –
          </span>
          <NumberInput aria-label="En yüksek fiyat" placeholder="Max ₺" value={maxPrice} onValueChange={setMaxPrice} onBlur={() => update({ fiyat_max: maxPrice || null })} className="h-11 sm:w-28" />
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
              cancelSearch();
              const status = new URLSearchParams(target.current).get('durum');
              go(new URLSearchParams(status ? { durum: status } : {}));
            }}
          >
            <X /> Filtreleri temizle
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
            <X /> Filtreleri temizle
          </Button>
        )}
      </div>
    </div>
  );
}
