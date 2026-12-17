'use client';

import { startTransition, useRef, useState, type KeyboardEvent } from 'react';
import { LivePreview } from '@/theme-engine/preview/live-preview';
import { DeviceFrame } from '@/components/karay/device-frame';
import type { SiteConfig } from '@/site-config/schema';
import { THEME_LIST as ALL_THEMES, THEMES } from '@/theme-engine/themes';

/**
 * Vitrin şimdilik ilk 15 temayı gösterir: APEX temaları (17.12.2026) yer tutucu yüksekliği (KARAY-29b) yeniden
 * ölçülünce eklenecek. Temalar sitede ve Site Kontrol Merkezi'nde seçilebilir.
 */
const THEME_LIST = ALL_THEMES.filter((t) => !['kurumsal', 'seckin', 'cagdas'].includes(t.id));

const HERO = { overlay: 'Görsel üstü', centered: 'Ortalı', split: 'Bölünmüş' } as const;
const BUTTON = { rounded: 'Yuvarlak', pill: 'Hap', square: 'Köşeli' } as const;
const CARD = { elevated: 'Gölgeli', outline: 'Çerçeveli', flat: 'Düz' } as const;
const TONE = { light: 'Açık', dark: 'Koyu', brand: 'Marka rengi' } as const;
/** Seçili temanın gerçek tanım alanları (tema motorunun verisi) */
function traits(t: (typeof THEMES)[keyof typeof THEMES]): [string, string][] {
  return [
    ['Hero', HERO[t.hero]],
    ['Düğme', BUTTON[t.button]],
    ['Kart', CARD[t.card]],
    ['Header', TONE[t.header]],
    ['Footer', TONE[t.footer]],
  ];
}

/**
 * KARAY sayfasındaki tema vitrini (açık zemin). Önizleme, emlak ofisi sitelerinin kullandığı GERÇEK tema
 * motoruyla (aynı tokenlar, aynı CSS) çizilir; örnek marka adı "Örnek Gayrimenkul"dür
 * (gerçek bir müşteri değildir). Her tema kendi önerilen paletiyle gösterilir.
 * Varsayılan yapılandırma sunucuda üretilip verilir: şema doğrulayıcısı (zod) tarayıcıya gitmez.
 * Radyo grubu klavyeyle gezilir (ok tuşları, Home/End; "roving tabindex").
 */
export function ThemeShowcase({ baseConfig }: { baseConfig: SiteConfig }) {
  const [active, setActiveNow] = useState(THEME_LIST[0].id);
  // Geçiş: önizleme yazı tipi/stil dosyası yüklenirken eski görünüm kalır (Suspense gizlemez, odak kaybolmaz)
  const setActive = (id: typeof active) => startTransition(() => setActiveNow(id));
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const theme = THEMES[active];
  const config: SiteConfig = { ...baseConfig, theme: active, colors: { mode: 'preset' as const, preset: theme.palette, scheme: 'light' as const } };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = THEME_LIST.length - 1;
    const next = { ArrowRight: index + 1, ArrowDown: index + 1, ArrowLeft: index - 1, ArrowUp: index - 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const target = (next + THEME_LIST.length) % THEME_LIST.length;
    setActive(THEME_LIST[target].id);
    refs.current[target]?.focus();
  };

  return (
    <div className="ky-theme">
      <div className="ky-theme__pick">
        <div role="radiogroup" aria-label="Tema seçin" className="ky-chips-row">
          {THEME_LIST.map((t, i) => {
            const on = active === t.id;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on ? 0 : -1}
                onClick={() => setActive(t.id)}
                onKeyDown={(e) => onKeyDown(e, i)}
                className="ky-theme-chip ky-pc"
              >
                <span className="ky-pc__in">
                  <b>{t.name}</b>
                  <small>{t.audience}</small>
                </span>
              </button>
            );
          })}
        </div>
        <div className="ky-theme-card ky-pc">
          <div className="ky-pc__in">
            <p className="ky-mono">Seçili tema</p>
            <h3>{theme.name}</h3>
            <p className="ky-theme-aud">{theme.audience}</p>
            <ul className="ky-traits">
              {traits(theme).map(([k, v]) => (
                <li key={k}>
                  <span>{k}</span> {v}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
      <div className="ky-theme__view">
        <div className="ky-theme__frame mx-auto max-w-md">
          {/* key: tema değişince önizleme yeniden bağlanır */}
          <div key={active}>
            <DeviceFrame title={`${theme.name} teması · örnek site`}>
              <LivePreview config={config} brand={{ primary_color: null, accent_color: null }} darkAllowed name="Örnek Gayrimenkul" label={`${theme.name} teması örnek site önizlemesi`} />
            </DeviceFrame>
          </div>
        </div>
        <p aria-live="polite" className="ky-theme__desc">
          <b>{theme.name}:</b> {theme.description}
        </p>
      </div>
    </div>
  );
}
