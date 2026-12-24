'use client';

import { useT } from '#i18n';
import type { T } from '@/i18n/cekirdek';
import { SITE_TASARIMI } from '@/i18n/tr/panel/site-tasarimi';
import { useId, useState } from 'react';
import { LivePreview, type Brand } from '@/theme-engine/preview/live-preview';
import { Check, Eye } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select } from '@/components/ui/form-controls';
import { cn } from '@/lib/utils';
import { SaveBar, useSectionSave } from '@/components/site-editor/site-actions';
import { FONT_CATALOG } from '@/theme-engine/typography/catalog';
import { PALETTES, findPalette } from '@/theme-engine/palettes';
import { FONT_IDS, type ColorTokens, type ColorsConfig, type FontId, type SiteConfig, type StyleConfig, type ThemeId, type TypographyConfig } from '@/site-config/schema';
import { resolveStyle, THEME_LIST, THEMES } from '@/theme-engine/themes';
import { resolveColors } from '@/theme-engine/tokens';
import { sameValue } from '@/lib/same-value';
import { colorsToSave } from '@/components/site-editor/draft-form-state';

export { LivePreview, type Brand } from '@/theme-engine/preview/live-preview';

function TwoColumn({ form, preview }: { form: React.ReactNode; preview: React.ReactNode }) {
  const t = useT(SITE_TASARIMI);
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <div className="min-w-0">{form}</div>
      <div className="min-w-0 lg:sticky lg:top-4 lg:self-start">
        <p className="mb-2 text-[12.5px] font-semibold tracking-wide text-muted-foreground uppercase">{t('onizleme')}</p>
        {preview}
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- Tema
const STYLE_OPTIONS = (t: T<typeof SITE_TASARIMI.tr>): { key: Exclude<keyof StyleConfig, 'slots' | 'origin'>; label: string; options: [string, string][] }[] => [
  {
    key: 'hero',
    label: t('stil.hero'),
    options: [
      ['overlay', t('hero.overlay')],
      ['centered', t('hero.centered')],
      ['split', t('hero.split')],
      ['cinematic', t('hero.cinematic')],
      ['editorial', t('hero.editorial')],
      ['showcase', t('hero.showcase')],
    ],
  },
  { key: 'headerLayout', label: t('stil.header'), options: [['classic', t('klasik')], ['centered', t('header.centered')], ['floating', t('header.floating')]] },
  { key: 'card', label: t('stil.kart'), options: [['elevated', t('kart.elevated')], ['outline', t('kart.outline')], ['flat', t('kart.flat')], ['bezel', t('kart.bezel')]] },
  { key: 'cardLayout', label: t('stil.kartDuzeni'), options: [['standard', t('kartDuzeni.standard')], ['overlay', t('kartDuzeni.overlay')], ['editorial', t('kartDuzeni.editorial')], ['horizontal', t('kartDuzeni.horizontal')]] },
  { key: 'button', label: t('stil.dugme'), options: [['rounded', t('dugme.rounded')], ['pill', t('dugme.pill')], ['square', t('dugme.square')]] },
  { key: 'footer', label: t('stil.footerZemini'), options: [['dark', t('koyu')], ['light', t('acik')], ['brand', t('markaRengi')]] },
  { key: 'footerLayout', label: t('stil.footerDuzeni'), options: [['classic', t('footer.classic')], ['contact', t('footer.contact')], ['minimal', t('footer.minimal')]] },
  { key: 'motion', label: t('stil.hareket'), options: [['none', t('hareket.none')], ['subtle', t('hareket.subtle')], ['expressive', t('hareket.expressive')]] },
];

/** Temaların sayfa dilindeki adı ve açıklaması (site-editor/tasarim-metni.ts); Türkçede verilmez, kaynaktaki metin gösterilir */
export type TemaMetinleri = Record<ThemeId, { name: string; description: string; audience: string }>;

export function ThemeForm({ draft, brand, darkAllowed, name, temalar }: { draft: SiteConfig; brand: Brand; darkAllowed: boolean; name: string; temalar?: TemaMetinleri }) {
  const metin = useT(SITE_TASARIMI);
  const [theme, setTheme] = useState<ThemeId>(draft.theme);
  const [style, setStyle] = useState<StyleConfig>(draft.style);
  const [usePalette, setUsePalette] = useState(false);
  const [previewing, setPreviewing] = useState<ThemeId | null>(null);
  const themeSave = useSectionSave('theme');
  const styleSave = useSectionSave('style');
  const colorsSave = useSectionSave('colors');
  const themeDirty = theme !== draft.theme;
  const styleDirty = !sameValue(style, draft.style);
  const themes = THEME_LIST.map((x) => ({ ...x, ...temalar?.[x.id] }));
  const paletteColors: ColorsConfig = { mode: 'preset', preset: THEMES[theme].palette, scheme: 'light' };
  const onizlenen = themes.find((x) => x.id === previewing);
  const colors = usePalette ? paletteColors : draft.colors;
  const themeDefaults = resolveStyle({ theme, style: {} });
  const previewConfig = (id: ThemeId): SiteConfig => ({ ...draft, theme: id, style: id === theme ? style : draft.style, colors: usePalette ? { mode: 'preset', preset: THEMES[id].palette, scheme: 'light' } : draft.colors });
  return (
    <div className="space-y-8">
      <section aria-labelledby="tema-galerisi">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 id="tema-galerisi" className="text-[15px] font-bold">
              {metin('temaGalerisi')} <span className="font-medium text-muted-foreground">{metin('temaSayisi', { n: themes.length })}</span>
            </h2>
            <p className="mt-1 text-[13px] text-muted-foreground">{metin('temaGalerisiAciklama')}</p>
          </div>
          <Checkbox
            checked={usePalette}
            onChange={(e) => setUsePalette(e.target.checked)}
            label={metin('paletiUygula')}
            description={metin('paletiUygulaAciklama')}
          />
        </div>
        <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 2xl:grid-cols-3">
          {themes.map((t) => {
            const selected = theme === t.id;
            const current = draft.theme === t.id;
            return (
              <li key={t.id} className={cn('flex flex-col overflow-hidden rounded-2xl border bg-surface transition', selected ? 'border-primary ring-2 ring-primary/25' : 'border-border')}>
                <div className="h-56 overflow-hidden border-b border-border bg-surface-muted">
                  <div className="origin-top-left scale-[0.62] [width:161%]">
                    <LivePreview config={previewConfig(t.id)} brand={brand} darkAllowed={darkAllowed} name={name} variant="thumb" label={metin('temaOnizlemesi', { ad: t.name })} />
                  </div>
                </div>
                <div className="flex flex-1 flex-col p-4">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="text-[15px] font-bold">{t.name}</span>
                    {current && <Badge variant="neutral">{metin('taslakta')}</Badge>}
                    {selected && !current && <Badge variant="info">{metin('secildi')}</Badge>}
                  </p>
                  <p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">{t.description}</p>
                  <p className="mt-2 text-[12px] text-muted-foreground">
                    <span className="font-semibold text-foreground/80">{metin('uygunIki')}</span> {t.audience} · {FONT_CATALOG[t.fonts.heading].name} / {FONT_CATALOG[t.fonts.body].name}
                  </p>
                  {!darkAllowed && findPalette(t.palette)?.scheme === 'dark' && (
                    <p className="mt-2 text-[12px] text-warning">{metin('paletKoyu')}</p>
                  )}
                  <div className="mt-auto flex flex-wrap gap-2 pt-4">
                    <Button type="button" size="sm" variant={selected ? 'soft' : 'primary'} aria-pressed={selected} aria-label={metin('temayiSec', { ad: t.name })} onClick={() => setTheme(t.id)}>
                      {selected ? (
                        <>
                          <Check /> {metin('secili')}
                        </>
                      ) : (
                        metin('buTemayiSec')
                      )}
                    </Button>
                    <Button type="button" size="sm" variant="outline" aria-label={metin('temayiOnizle', { ad: t.name })} onClick={() => setPreviewing(t.id)}>
                      <Eye /> {metin('onizle')}
                    </Button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <details className="group rounded-2xl border border-border bg-surface p-5">
        <summary className="cursor-pointer list-none text-[15px] font-bold marker:hidden">
          {metin('ileriAyarlar')} <span className="font-medium text-muted-foreground">{metin('istegeBagli')}</span>
        </summary>
        <p className="mt-2 text-[13px] text-muted-foreground">{metin('ileriAyarlarAciklama')}</p>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {STYLE_OPTIONS(metin).map((o) => (
            <Field key={o.key} label={o.label} htmlFor={`style-${o.key}`}>
              <Select id={`style-${o.key}`} value={style[o.key] ?? ''} onChange={(e) => setStyle((x) => ({ ...x, [o.key]: e.target.value || undefined }))}>
                <option value="">{metin('temadan', { deger: o.options.find(([v]) => v === themeDefaults[o.key as keyof typeof themeDefaults])?.[1] ?? '—' })}</option>
                {o.options.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </Select>
            </Field>
          ))}
        </div>
      </details>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <p className="text-[13px] text-muted-foreground">{metin('temaNot')}</p>
        <div className="min-w-0 lg:row-span-2">
          <p className="mb-2 text-[12.5px] font-semibold tracking-wide text-muted-foreground uppercase">{metin('seciliTemaOnizlemesi')}</p>
          <LivePreview config={{ ...draft, theme, style, colors }} brand={brand} darkAllowed={darkAllowed} name={name} label={metin('canliOnizleme')} />
        </div>
      </div>

      <SaveBar
        pending={themeSave.pending || styleSave.pending || colorsSave.pending}
        dirty={themeDirty || styleDirty || usePalette}
        onSave={async () => {
          if (themeDirty && !(await themeSave.save(theme))) return;
          if (styleDirty && !(await styleSave.save(style))) return;
          if (usePalette && (await colorsSave.save(paletteColors))) setUsePalette(false);
        }}
        onReset={() => {
          setTheme(draft.theme);
          setStyle(draft.style);
          setUsePalette(false);
        }}
      />

      <Dialog open={previewing !== null} onOpenChange={(o) => !o && setPreviewing(null)}>
        {previewing && (
          <DialogContent size="lg" title={metin('temaAdi', { ad: onizlenen!.name })} description={onizlenen!.audience}>
            <div className="mt-4">
              <LivePreview config={previewConfig(previewing)} brand={brand} darkAllowed={darkAllowed} name={name} label={metin('temaTamOnizleme', { ad: onizlenen!.name })} />
            </div>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setPreviewing(null)}>
                {metin('kapat')}
              </Button>
              <Button
                type="button"
                onClick={() => {
                  setTheme(previewing);
                  setPreviewing(null);
                }}
              >
                <Check /> {metin('buTemayiSec')}
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}

// --------------------------------------------------------------------------- Renkler
const TOKEN_LABELS = (t: T<typeof SITE_TASARIMI.tr>): Record<keyof ColorTokens, string> => ({
  primary: t('renk.primary'),
  secondary: t('renk.secondary'),
  accent: t('renk.accent'),
  background: t('renk.background'),
  surface: t('renk.surface'),
  text: t('renk.text'),
  muted: t('renk.muted'),
  border: t('renk.border'),
  success: t('renk.success'),
  warning: t('renk.warning'),
  error: t('renk.error'),
});

/** `paletler`: hazır paletlerin adı sayfanın dilinde (Türkçede verilmez, kaynaktaki ad gösterilir) */
export function ColorsForm({ draft, brand, darkAllowed, name, paletler }: { draft: SiteConfig; brand: Brand; darkAllowed: boolean; name: string; paletler?: Partial<Record<string, string>> }) {
  const t = useT(SITE_TASARIMI);
  const initial = draft.colors;
  const [colors, setColors] = useState<ColorsConfig>(initial);
  const { save, pending } = useSectionSave('colors');
  const dirty = !sameValue(colorsToSave(colors), colorsToSave(initial));
  const resolved = resolveColors({ ...draft, colors }, brand, darkAllowed).tokens;
  const palettes = PALETTES.filter((p) => p.scheme === 'light' || darkAllowed);
  const setToken = (k: keyof ColorTokens, v: string) => setColors((c) => ({ ...c, mode: 'custom', preset: c.preset ?? 'modern-green', tokens: { ...(c.tokens ?? {}), [k]: v } }));
  return (
    <TwoColumn
      form={
        <>
          <fieldset className="space-y-2">
            <legend className="mb-2 text-[14px] font-semibold">{t('renkKaynagi')}</legend>
            {(
              [
                ['brand', t('kaynak.brand'), t('kaynak.brandAciklama')],
                ['preset', t('kaynak.preset'), t('kaynak.presetAciklama')],
                ['custom', t('kaynak.custom'), t('kaynak.customAciklama')],
              ] as const
            ).map(([mode, label, desc]) => (
              <label key={mode} className={cn('flex cursor-pointer items-start gap-3 rounded-xl border p-3', colors.mode === mode ? 'border-primary bg-primary-soft/40' : 'border-border')}>
                <input
                  type="radio"
                  name="color-mode"
                  className="mt-1 accent-[var(--primary)]"
                  checked={colors.mode === mode}
                  onChange={() => setColors((c) => ({ ...c, mode, preset: c.preset ?? (mode === 'brand' ? undefined : 'modern-green') }))}
                />
                <span>
                  <span className="block text-[14px] font-semibold">{label}</span>
                  <span className="block text-[12.5px] text-muted-foreground">{desc}</span>
                </span>
              </label>
            ))}
          </fieldset>

          {colors.mode !== 'brand' && (
            <fieldset className="mt-6">
              <legend className="mb-3 text-[14px] font-semibold">{t('hazirPaletler')}</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {palettes.map((p) => {
                  const selected = colors.preset === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => setColors((c) => ({ ...c, preset: p.id, tokens: c.mode === 'custom' ? {} : c.tokens }))}
                      className={cn('flex items-center gap-3 rounded-xl border p-3 text-left', selected ? 'border-primary ring-2 ring-primary/20' : 'border-border hover:border-border-strong')}
                    >
                      <span className="flex shrink-0 overflow-hidden rounded-lg border border-border">
                        {(['primary', 'secondary', 'accent', 'background'] as const).map((k) => (
                          <span key={k} className="size-6" style={{ background: p.tokens[k] }} />
                        ))}
                      </span>
                      <span className="text-[13.5px] font-semibold">{paletler?.[p.id] ?? p.name}</span>
                    </button>
                  );
                })}
              </div>
              {!darkAllowed && <p className="mt-2 text-[12.5px] text-muted-foreground">{t('koyuPaletNot')}</p>}
            </fieldset>
          )}

          {colors.mode === 'custom' && (
            <fieldset className="mt-6">
              <legend className="mb-3 text-[14px] font-semibold">{t('renkleriDuzenle')}</legend>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(Object.keys(TOKEN_LABELS(t)) as (keyof ColorTokens)[]).map((k) => (
                  <ColorInput key={k} label={TOKEN_LABELS(t)[k]} value={colors.tokens?.[k] ?? resolved[k]} onChange={(v) => setToken(k, v)} />
                ))}
              </div>
              <p className="mt-2 text-[12.5px] text-muted-foreground">{t('kontrastNot')}</p>
            </fieldset>
          )}
          <SaveBar
            pending={pending}
            dirty={dirty}
            onSave={() => void save(colorsToSave(colors))}
            onReset={() => setColors(initial)}
          />
        </>
      }
      preview={<LivePreview config={{ ...draft, colors }} brand={brand} darkAllowed={darkAllowed} name={name} label={t('canliOnizleme')} />}
    />
  );
}

export function ColorInput({ label, value, onChange, locked = false }: { label: string; value: string; onChange: (v: string) => void; locked?: boolean }) {
  const t = useT(SITE_TASARIMI);
  const id = useId();
  const [text, setText] = useState(value);
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-[12.5px] font-semibold text-foreground/80">
        {label}
      </label>
      <div className="flex items-center gap-2">
        <input
          type="color"
          aria-label={t('renkSecici', { ad: label })}
          value={value}
          disabled={locked}
          onChange={(e) => {
            setText(e.target.value);
            onChange(e.target.value);
          }}
          className="h-10 w-12 shrink-0 cursor-pointer rounded-lg border border-border bg-surface p-1 disabled:cursor-not-allowed disabled:opacity-60"
        />
        <Input
          id={id}
          value={text}
          maxLength={7}
          readOnly={locked}
          aria-readonly={locked || undefined}
          onChange={(e) => {
            setText(e.target.value);
            if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value.toLowerCase());
          }}
          className="font-mono"
        />
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- Tipografi
export function TypographyForm({ draft, brand, darkAllowed, name }: { draft: SiteConfig; brand: Brand; darkAllowed: boolean; name: string }) {
  const metin = useT(SITE_TASARIMI);
  const initial = draft.typography;
  const [t, setT] = useState<TypographyConfig>(initial);
  const { save, pending } = useSectionSave('typography');
  const theme = THEMES[draft.theme];
  const dirty = !sameValue(t, initial);
  const fontOptions = (value: FontId | undefined, fallback: FontId, onChange: (v: FontId | undefined) => void, id: string) => (
    <Select id={id} value={value ?? ''} onChange={(e) => onChange((e.target.value || undefined) as FontId | undefined)}>
      <option value="">{metin('temaVarsayilani', { ad: FONT_CATALOG[fallback].name })}</option>
      {FONT_IDS.map((f) => (
        <option key={f} value={f}>
          {FONT_CATALOG[f].name} ({FONT_CATALOG[f].kind === 'serif' ? 'serif' : 'sans-serif'})
        </option>
      ))}
    </Select>
  );
  return (
    <TwoColumn
      form={
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={metin('baslikYaziTipi')} htmlFor="font-heading">
              {fontOptions(t.heading, theme.fonts.heading, (v) => setT((x) => ({ ...x, heading: v })), 'font-heading')}
            </Field>
            <Field label={metin('metinYaziTipi')} htmlFor="font-body">
              {fontOptions(t.body, theme.fonts.body, (v) => setT((x) => ({ ...x, body: v })), 'font-body')}
            </Field>
            <Field label={metin('baslikKalinligi')} htmlFor="font-weight">
              <Select id="font-weight" value={t.headingWeight ?? ''} onChange={(e) => setT((x) => ({ ...x, headingWeight: e.target.value ? (Number(e.target.value) as 400 | 500 | 600 | 700) : undefined }))}>
                <option value="">{metin('temaVarsayilani', { ad: theme.headingWeight })}</option>
                <option value="400">{metin('kalinlik.400')}</option>
                <option value="500">{metin('kalinlik.500')}</option>
                <option value="600">{metin('kalinlik.600')}</option>
                <option value="700">{metin('kalinlik.700')}</option>
              </Select>
            </Field>
            <Field label={metin('yaziOlcegi', { oran: Math.round((t.scale ?? 1) * 100) })} htmlFor="font-scale">
              <input
                id="font-scale"
                type="range"
                min={0.9}
                max={1.15}
                step={0.025}
                value={t.scale ?? 1}
                onChange={(e) => setT((x) => ({ ...x, scale: Number(e.target.value) === 1 ? undefined : Number(e.target.value) }))}
                className="w-full accent-[var(--primary)]"
              />
            </Field>
          </div>
          <p className="mt-4 text-[13px] text-muted-foreground">{metin('yaziTipiNot')}</p>
          <SaveBar pending={pending} dirty={dirty} onSave={() => void save(t)} onReset={() => setT(initial)} />
        </>
      }
      preview={<LivePreview config={{ ...draft, typography: t }} brand={brand} darkAllowed={darkAllowed} name={name} label={metin('canliOnizleme')} />}
    />
  );
}
