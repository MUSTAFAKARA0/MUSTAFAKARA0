'use client';

import { useMemo, useRef, type KeyboardEvent } from 'react';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { FamilyOption } from '@/components/site-editor/design-family-picker';
import type { PaletteOption } from '@/modules/onboarding/palette-options';
import { buildAuthTheme, buildPanelTheme } from '@/platform/branding/panel-theme';
import { LivePreview, type Brand } from '@/theme-engine/preview/live-preview';

/**
 * PILOT · Kurulum › Palet adımı. Aileye uygun paletler (sunucuda da doğrulanır) + seçimin SİTE, OFİS PANELİ ve GİRİŞ
 * EKRANI üzerindeki etkisi. Panel ve giriş tonları, gerçek panelin kullandığı buildPanelTheme / buildAuthTheme ile
 * (her renkte AA garantili) hesaplanır; değerler React style nesnesiyle verilir, CSS metni üretilmez.
 * Klavye: palet listesi bir radyo grubudur (ok tuşları, Home/End); hareket yok.
 */
export function SetupPaletteStep({
  family,
  options,
  selected,
  onSelect,
  brand,
  darkAllowed,
  name,
}: {
  family: FamilyOption;
  options: PaletteOption[];
  selected: string;
  onSelect: (id: string) => void;
  brand: Brand;
  darkAllowed: boolean;
  name: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = options.find((o) => o.id === selected) ?? options[0];

  function onKey(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = options.length - 1;
    const next =
      e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (index === last ? 0 : index + 1)
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? (index === 0 ? last : index - 1)
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : null;
    if (next === null) return;
    e.preventDefault();
    onSelect(options[next].id);
    refs.current[next]?.focus();
  }

  // Seçilen paletle derlenmiş site önizlemesi (yayındaki siteyle aynı çalışma zamanı)
  const currentId = current?.id;
  const siteConfig = useMemo(() => ({ ...family.config, colors: { ...family.config.colors, mode: 'preset' as const, preset: currentId } }), [family.config, currentId]);

  if (!current) {
    return (
      <p className="rounded-xl bg-surface-muted px-4 py-3 text-[13.5px] text-muted-foreground" data-testid="setup-no-palettes">
        Bu tasarım için palet bulunamadı. Bir önceki adımda başka bir tasarım seçin.
      </p>
    );
  }

  return (
    <div className="space-y-5" data-testid="setup-palette-step">
      <div>
        <h1 className="font-display text-[1.5rem] leading-tight">Rengi seçin</h1>
        <p className="mt-1 max-w-2xl text-[13.5px] leading-relaxed text-muted-foreground">
          {family.name} tasarımına uygun paletler. Seçtiğiniz palet sitenizin, ofis panelinizin ve giriş ekranınızın rengini belirler; kurulum bittikten sonra
          değiştirmek için KARAYS ile iletişime geçmeniz gerekir.
        </p>
      </div>

      <ul role="radiogroup" aria-label="Renk paletleri" className="grid grid-cols-1 gap-2 min-[420px]:grid-cols-2 lg:grid-cols-3" data-testid="setup-palettes">
        {options.map((o, i) => {
          const active = o.id === current.id;
          return (
            <li key={o.id} className="min-w-0">
              <button
                ref={(el) => {
                  refs.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={active ? 0 : -1}
                data-palette={o.id}
                onClick={() => onSelect(o.id)}
                onKeyDown={(e) => onKey(e, i)}
                className={cn(
                  'flex min-h-11 w-full min-w-0 items-center gap-3 rounded-xl border bg-surface px-3 py-2 text-left transition-colors motion-reduce:transition-none',
                  active ? 'border-primary ring-2 ring-primary/30' : 'border-border hover:border-border-strong',
                )}
              >
                <span className="flex shrink-0 overflow-hidden rounded-full ring-1 ring-border" aria-hidden>
                  {o.swatch.map((c, k) => (
                    <span key={k} className="block size-6" style={{ backgroundColor: c }} />
                  ))}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] leading-snug font-semibold">{o.name}</span>
                  {o.isFamilyDefault && <span className="block text-[12px] text-muted-foreground">Tasarımın kendi paleti</span>}
                </span>
                {active && <Check className="size-4 shrink-0 text-primary-ink" aria-hidden />}
              </button>
            </li>
          );
        })}
      </ul>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <figure className="min-w-0 space-y-2" data-testid="setup-palette-site">
          <figcaption className="text-[12.5px] font-semibold text-muted-foreground">Siteniz</figcaption>
          <div className="overflow-hidden rounded-xl ring-1 ring-border" aria-hidden>
            <LivePreview config={siteConfig} brand={brand} darkAllowed={darkAllowed} name={name} variant="thumb" label={`${family.name} · ${current.name} site önizlemesi`} />
          </div>
        </figure>
        <div className="grid min-w-0 gap-4 min-[420px]:grid-cols-2 lg:grid-cols-1">
          <PanelMock primary={current.primary} accent={current.accent} name={name} paletteName={current.name} />
          <AuthMock primary={current.primary} accent={current.accent} name={name} paletteName={current.name} />
        </div>
      </div>
    </div>
  );
}

function initial(name: string): string {
  return (name.trim()[0] ?? 'K').toLocaleUpperCase('tr-TR');
}

/** Ofis paneli: yan menü, başlık, birincil düğme, kart ve vurgu (buildPanelTheme açık teması) */
function PanelMock({ primary, accent, name, paletteName }: { primary: string; accent: string; name: string; paletteName: string }) {
  const t = useMemo(() => buildPanelTheme(primary, accent, 'light'), [primary, accent]);
  return (
    <figure className="min-w-0 space-y-2" data-testid="setup-palette-panel">
      <figcaption className="text-[12.5px] font-semibold text-muted-foreground">Ofis paneliniz</figcaption>
      <div role="img" aria-label={`Ofis paneli önizlemesi, ${paletteName} paleti`} className="flex aspect-[16/10] w-full overflow-hidden rounded-xl" style={{ backgroundColor: t.bg, boxShadow: `inset 0 0 0 1px ${t.line}` }}>
        <div className="flex w-[30%] shrink-0 flex-col gap-1.5 p-2" style={{ backgroundColor: t.sideBg }} aria-hidden>
          <div className="flex items-center gap-1.5">
            <span className="grid size-4 place-items-center rounded-[4px] text-[8px] font-bold" style={{ backgroundColor: t.sideHi, color: t.sideHiFg }}>
              {initial(name)}
            </span>
            <span className="h-1.5 w-8 rounded-full" style={{ backgroundColor: t.sideInk2 }} />
          </div>
          <span className="mt-1 flex h-4 items-center gap-1 rounded-[4px] px-1.5" style={{ backgroundColor: t.sideAct, boxShadow: `inset 2px 0 0 ${t.sideHi}` }}>
            <span className="h-1.5 w-8 rounded-full" style={{ backgroundColor: t.sideInk }} />
          </span>
          {[10, 7, 9].map((w) => (
            <span key={w} className="flex h-4 items-center px-1.5">
              <span className="h-1.5 rounded-full" style={{ width: `${w * 3}px`, backgroundColor: t.sideInk3 }} />
            </span>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-2 p-2.5" aria-hidden>
          <div className="flex items-center justify-between gap-2">
            <span className="h-2 w-16 rounded-full" style={{ backgroundColor: t.ink }} />
            <span className="rounded-[5px] px-2 py-1 text-[8px] font-semibold" style={{ backgroundColor: t.brand, color: t.onBrand }}>
              Yeni ilan
            </span>
          </div>
          {[0, 1].map((r) => (
            <div key={r} className="flex items-center gap-2 rounded-md p-1.5" style={{ backgroundColor: t.surf, boxShadow: `inset 0 0 0 1px ${t.line}` }}>
              <span className="size-5 rounded-[4px]" style={{ backgroundColor: t.brandSoft }} />
              <span className="min-w-0 flex-1 space-y-1">
                <span className="block h-1.5 w-4/5 rounded-full" style={{ backgroundColor: t.ink2 }} />
                <span className="block h-1 w-1/2 rounded-full" style={{ backgroundColor: t.ink3 }} />
              </span>
              <span className="rounded-full px-1.5 py-0.5 text-[7px] font-semibold" style={{ backgroundColor: r === 0 ? t.liveSoft : t.sunSoft, color: r === 0 ? t.brandInk : t.sunInk }}>
                {r === 0 ? 'Yayında' : 'Taslak'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </figure>
  );
}

/** Giriş ekranı: form + ofis renginde pafta (buildAuthTheme) */
function AuthMock({ primary, accent, name, paletteName }: { primary: string; accent: string; name: string; paletteName: string }) {
  const a = useMemo(() => buildAuthTheme(primary, accent), [primary, accent]);
  return (
    <figure className="min-w-0 space-y-2" data-testid="setup-palette-auth">
      <figcaption className="text-[12.5px] font-semibold text-muted-foreground">Giriş ekranınız</figcaption>
      <div role="img" aria-label={`Giriş ekranı önizlemesi, ${paletteName} paleti`} className="flex aspect-[16/10] w-full overflow-hidden rounded-xl" style={{ backgroundColor: a.bg, boxShadow: `inset 0 0 0 1px ${a.line}` }}>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-1.5 p-3" aria-hidden>
          <span className="h-2 w-14 rounded-full" style={{ backgroundColor: a.ink }} />
          <span className="h-4 rounded-[4px]" style={{ backgroundColor: a.surf, boxShadow: `inset 0 0 0 1px ${a.lineUi}` }} />
          <span className="h-4 rounded-[4px]" style={{ backgroundColor: a.surf, boxShadow: `inset 0 0 0 1px ${a.lineUi}` }} />
          <span className="mt-0.5 grid h-4 place-items-center rounded-[4px] text-[8px] font-semibold" style={{ backgroundColor: a.brand, color: a.onBrand }}>
            Giriş yap
          </span>
        </div>
        <div className="relative grid w-[42%] shrink-0 place-items-center overflow-hidden" style={{ background: `linear-gradient(160deg, ${a.sideBg}, ${a.sideBg2})` }} aria-hidden>
          <svg viewBox="0 0 60 60" className="absolute inset-0 size-full" preserveAspectRatio="xMidYMid slice" fill="none" stroke={a.pl} strokeWidth="0.8">
            <path d="M0 40H60M0 20H60M20 0V60M42 0V60" />
          </svg>
          <span className="relative grid size-9 place-items-center rounded-lg text-[15px] font-bold" style={{ backgroundColor: a.mark, color: a.onMark }}>
            {initial(name)}
          </span>
        </div>
      </div>
    </figure>
  );
}
