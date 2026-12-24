'use client';

import * as React from 'react';
import { Check, ChevronDown, X } from 'lucide-react';
import { Input } from '@/components/ui/form-controls';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover';
import { moveActive, visibleOptions } from '@/components/ui/search-select-logic';
import { cn } from '@/lib/utils';
import { exactOption, type SearchOption } from '@/modules/properties/location-search';

export interface SearchSelectProps<V extends string | number> {
  /** Etiketle bağlanır: <Field htmlFor={id}> ya da <Label htmlFor={id}> */
  id: string;
  value: V | null;
  onChange: (value: V | null) => void;
  options: readonly SearchOption<V>[];
  /** Verilirse seçilen değer gizli alanla forma (GET dahil) girer; seçim yoksa boş gider */
  name?: string;
  disabled?: boolean;
  loading?: boolean;
  required?: boolean;
  placeholder?: string;
  /** Hiç seçenek yokken listede görünen metin */
  emptyText?: string;
  className?: string;
  /** Yazı alanının ölçüsü (ör. sık dizilmiş süzgeçlerde) */
  inputClassName?: string;
  'aria-label'?: string;
  'aria-describedby'?: string;
  'aria-invalid'?: boolean;
}

// Pencere (Dialog) açıkken gövde kaydırması kilitlidir; listenin kendi kaydırması kilide takılmasın
const keepScroll = (e: React.SyntheticEvent) => e.stopPropagation();

/** Yazarak aranan tekli seçim kutusu (WAI-ARIA combobox). Odak hep yazı alanında kalır. */
export function SearchSelect<V extends string | number>({
  id,
  value,
  onChange,
  options,
  name,
  disabled,
  loading,
  placeholder = 'Seçin',
  emptyText = 'Seçilecek kayıt yok',
  className,
  inputClassName,
  ...aria
}: SearchSelectProps<V>) {
  const listId = React.useId();
  const wrapper = React.useRef<HTMLDivElement>(null);
  const [open, setOpen] = React.useState(false);
  // null: yazılmıyor, seçili ad görünür
  const [query, setQuery] = React.useState<string | null>(null);
  const [activeIndex, setActiveIndex] = React.useState(-1);

  const { rows, sections, total } = React.useMemo(() => visibleOptions(open && !loading ? options : [], query ?? ''), [open, loading, options, query]);
  const active = activeIndex < rows.length ? activeIndex : -1;
  const selected = value === null ? undefined : options.find((o) => o.value === value);
  const expanded = open && !disabled;
  const message = loading ? 'Yükleniyor…' : !options.length ? emptyText : !total ? 'Sonuç yok' : null;
  const optionId = (i: number) => `${listId}-${i}`;

  React.useEffect(() => {
    if (expanded && active >= 0) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [expanded, active, listId]);

  function show() {
    if (open || disabled) return;
    setOpen(true);
    setActiveIndex(visibleOptions(options, '').rows.findIndex((o) => o.value === value));
  }
  function close() {
    setOpen(false);
    setQuery(null);
    setActiveIndex(-1);
  }
  function pick(next: V | null) {
    if (next !== value) onChange(next);
    close();
  }
  /** Alandan çıkış: silinen ad seçimi kaldırır, tam yazılan ad seçilir, yarım kalan yazı eski seçime döner */
  function leave() {
    if (query === null) return close();
    if (!query.trim()) return pick(null);
    const exact = loading ? undefined : exactOption(options, query);
    if (exact) pick(exact.value);
    else close();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) show();
      else setActiveIndex(moveActive(active, e.key === 'ArrowDown' ? 1 : -1, rows.length));
    } else if (e.key === 'Enter' && open) {
      // Liste açıkken Enter formu göndermez
      e.preventDefault();
      if (rows[active]) pick(rows[active].value);
      else if (query !== null && !query.trim()) pick(null);
    } else if (e.key === 'Tab' && open && query?.trim() && rows[active]) {
      pick(rows[active].value);
    }
    // Esc'i açılır liste kendisi yakalar: yalnız liste kapanır, içinde bulunduğu pencere açık kalır
  }

  return (
    <div ref={wrapper} className={cn('relative', className)}>
      <Popover open={expanded} onOpenChange={(next) => !next && close()}>
        <PopoverAnchor asChild>
          <Input
            id={id}
            role="combobox"
            aria-expanded={expanded}
            aria-controls={expanded && rows.length ? listId : undefined}
            aria-autocomplete="list"
            aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
            aria-busy={loading || undefined}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            disabled={disabled}
            placeholder={loading ? 'Yükleniyor…' : placeholder}
            value={query ?? selected?.label ?? ''}
            onChange={(e) => {
              // Sayfa etkinleşmeden yazılıp çıkılmış alan: liste açılmaz, tam yazılan ad seçilir
              if (document.activeElement !== e.target) {
                if (!e.target.value.trim()) return pick(null);
                const early = loading ? undefined : exactOption(options, e.target.value);
                return early ? pick(early.value) : close();
              }
              setQuery(e.target.value);
              setOpen(true);
              setActiveIndex(e.target.value.trim() ? 0 : -1);
            }}
            onClick={(e) => {
              // Seçili ad üstüne yazılınca değişir; eski ada eklenmez
              if (!open && query === null) e.currentTarget.select();
              show();
            }}
            onKeyDown={onKeyDown}
            onBlur={leave}
            className={cn('truncate pr-10', selected && !disabled && 'pr-16 pointer-coarse:pr-18', inputClassName)}
            {...aria}
          />
        </PopoverAnchor>
        {selected && !disabled && (
          <button
            type="button"
            // Klavyede yazıyı silmek yeterli; sekme sırasına ek durak girmez
            tabIndex={-1}
            aria-label={`Seçimi temizle: ${selected.label}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              pick(null);
              document.getElementById(id)?.focus();
            }}
            // Dar alanda ortaya taşmasın: seçimi değiştirmek için ortaya basan, seçimi silmesin
            className="absolute inset-y-0 right-7 grid w-9 pointer-coarse:w-11 place-items-center rounded-lg text-muted-foreground transition hover:text-foreground"
          >
            <X className="size-4" aria-hidden />
          </button>
        )}
        <ChevronDown className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
        <PopoverContent
          role="presentation"
          sideOffset={4}
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => {
            if (wrapper.current?.contains(e.target as Node)) e.preventDefault();
            else leave();
          }}
          // Satıra basınca odak (ve telefonda klavye) yazı alanında kalır
          onMouseDown={(e) => e.preventDefault()}
          onWheel={keepScroll}
          onTouchMove={keepScroll}
          className="flex max-h-[min(20rem,var(--radix-popover-content-available-height))] w-[var(--radix-popover-trigger-width)] min-w-56 flex-col p-1.5"
        >
          {message ? (
            <p className="px-3 py-3 text-base text-muted-foreground md:text-[0.9375rem]">{message}</p>
          ) : (
            <div id={listId} role="listbox" aria-label="Seçenekler" className="min-h-0 overflow-y-auto overscroll-contain">
              {sections.map((s) => {
                const items = s.rows.map((o, k) => {
                  const i = s.start + k;
                  return (
                    <div
                      key={`${o.value}-${o.label}`}
                      id={optionId(i)}
                      role="option"
                      aria-selected={o.value === value}
                      onClick={() => pick(o.value)}
                      onPointerMove={(e) => e.pointerType === 'mouse' && setActiveIndex(i)}
                      className={cn(
                        'flex min-h-11 cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-base text-foreground md:text-[0.9375rem]',
                        i === active && 'bg-primary-soft text-primary-ink',
                      )}
                    >
                      <span className="min-w-0 break-words">{o.label}</span>
                      {o.value === value && <Check className="size-4 shrink-0" aria-hidden />}
                    </div>
                  );
                });
                if (!s.group) return <React.Fragment key="">{items}</React.Fragment>;
                return (
                  <div key={s.group} role="group" aria-label={s.group}>
                    <p aria-hidden className="px-3 pt-2.5 pb-1 text-[12.5px] font-semibold text-muted-foreground">
                      {s.group}
                    </p>
                    {items}
                  </div>
                );
              })}
            </div>
          )}
          {total > rows.length && (
            <p className="px-3 py-2.5 text-[12.5px] text-muted-foreground">
              {total} kayıttan ilk {rows.length} tanesi. Daraltmak için yazın.
            </p>
          )}
        </PopoverContent>
      </Popover>
      <span className="sr-only" role="status">
        {expanded ? (message ?? (total > rows.length ? `${total} kayıttan ilk ${rows.length} tanesi. Daraltmak için yazın.` : `${total} kayıt`)) : ''}
      </span>
      {name && <input type="hidden" name={name} value={value ?? ''} disabled={disabled} />}
    </div>
  );
}
