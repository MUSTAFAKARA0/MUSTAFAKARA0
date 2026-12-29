'use client';

import Link from 'next/link';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import { House, X } from 'lucide-react';
import { MediaImage } from '@/components/common/media-image';
import type { MapListing } from '@/modules/maps/types';

/** İğneye ya da kümeye basınca haritanın altında açılan küçük ilan kartı / listesi. Tab ve yukarı / aşağı okla gezilir, Esc kapatır */
export function ListingPeek({ items, onClose, onActive }: { items: readonly MapListing[]; onClose: () => void; onActive?: (id: string | null) => void }) {
  const list = useRef<HTMLUListElement>(null);
  const key = items.map((i) => i.id).join();
  useEffect(() => {
    list.current?.querySelector('a')?.focus({ preventScroll: true });
  }, [key]);
  const move = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    const links = [...(list.current?.querySelectorAll('a') ?? [])];
    const next = links[links.indexOf(document.activeElement as HTMLAnchorElement) + step];
    if (!next) return;
    e.preventDefault();
    next.focus();
  };
  // "Bu noktada" yalnız hepsi aynı kesin noktadaysa: ortak bir merkez ya da ölçek yüzünden toplanan ilanlar aynı yerde değildir
  const same = items.every((p) => !p.approximate && p.lat === items[0].lat && p.lng === items[0].lng);
  const title = items.length === 1 ? 'Seçilen ilan' : `${same ? 'Bu noktada' : 'Bu çevrede'} ${items.length} ilan`;
  return (
    <div
      role="dialog"
      aria-label={title}
      data-map-peek=""
      onKeyDown={move}
      className="absolute inset-x-3 bottom-8 z-[600] flex max-h-[min(19rem,72%)] flex-col overflow-hidden rounded-xl border border-border bg-surface text-foreground shadow-md sm:right-auto sm:w-[21rem]"
    >
      {items.length > 1 && <p className="border-b border-border py-3 pr-14 pl-4 text-[13.5px] font-semibold">{title}</p>}
      <ul ref={list} className="divide-y divide-border overflow-y-auto overscroll-contain">
        {items.map((p) => (
          <li key={p.id}>
            <Link
              href={p.href}
              onFocus={() => onActive?.(p.id)}
              onMouseEnter={() => onActive?.(p.id)}
              className={`flex gap-3 p-3 transition-colors hover:bg-surface-muted focus-visible:-outline-offset-2 ${items.length === 1 ? 'pr-14' : ''}`}
            >
              <span className="relative grid aspect-[4/3] w-[5.5rem] shrink-0 place-items-center self-start overflow-hidden rounded-md bg-surface-muted text-muted-foreground">
                {p.cover ? <MediaImage media={p.cover} alt="" fill sizes="96px" className="object-cover" /> : <House className="size-5" aria-hidden />}
              </span>
              <span className="min-w-0">
                <span className="numeric block text-[15px] font-bold tracking-tight">{p.priceLabel}</span>
                <span className="mt-0.5 line-clamp-2 text-[13px] leading-snug">{p.title}</span>
                {p.note && <span className="mt-0.5 block text-[12px] text-muted-foreground">{p.note}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onClose} aria-label="Kapat" className="absolute top-0 right-0 grid size-11 place-items-center text-muted-foreground transition-colors hover:text-foreground">
        <X className="size-[18px]" aria-hidden />
      </button>
    </div>
  );
}
