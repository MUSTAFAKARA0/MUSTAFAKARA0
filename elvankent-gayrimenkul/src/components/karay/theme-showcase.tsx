'use client';

import { useT } from '#i18n';
import { startTransition, useRef, useState, type KeyboardEvent } from 'react';
import { LivePreview } from '@/theme-engine/preview/live-preview';
import { DeviceFrame } from '@/components/karay/device-frame';
import type { T } from '@/i18n/cekirdek';
import { KARAY_VITRIN } from '@/i18n/tr/karay/vitrin';
import type { SiteConfig } from '@/site-config/schema';
import { THEME_LIST, THEMES } from '@/theme-engine/themes';

/** Tema kimliği → sayfanın dilindeki ad ve açıklama; Türkçede verilmez (tema motorunun kendi metni) */
export type TemaMetinleri = Record<string, { name: string; audience: string; description: string }>;

/** Seçili temanın gerçek tanım alanları (tema motorunun verisi) */
function traits(tema: (typeof THEMES)[keyof typeof THEMES], t: T<typeof KARAY_VITRIN.tr>): [string, string][] {
  return [
    [t('duzen'), t(`duzen.${tema.hero}`)],
    [t('dugme'), t(`dugme.${tema.button}`)],
    [t('kart'), t(`kart.${tema.card}`)],
    [t('ustBolum'), t(`ton.${tema.header}`)],
    [t('altBolum'), t(`ton.${tema.footer}`)],
  ];
}

/**
 * KARAY sayfasındaki tema vitrini (açık zemin). Önizleme, emlak ofisi sitelerinin kullandığı GERÇEK tema
 * motoruyla (aynı tokenlar, aynı CSS) çizilir; örnek marka adı "Örnek Ofis"tir
 * (gerçek bir müşteri değildir). Her tema kendi önerilen paletiyle gösterilir.
 * Varsayılan yapılandırma sunucuda üretilip verilir: şema doğrulayıcısı (zod) tarayıcıya gitmez.
 * Radyo grubu klavyeyle gezilir (ok tuşları, Home/End; "roving tabindex").
 */
export function ThemeShowcase({ baseConfig, metinler }: { baseConfig: SiteConfig; metinler?: TemaMetinleri }) {
  const t = useT(KARAY_VITRIN);
  const [active, setActiveNow] = useState(THEME_LIST[0].id);
  // Geçiş: önizleme yazı tipi/stil dosyası yüklenirken eski görünüm kalır (Suspense gizlemez, odak kaybolmaz)
  const setActive = (id: typeof active) => startTransition(() => setActiveNow(id));
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const theme = THEMES[active];
  const metin = metinler?.[active] ?? theme;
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
        <div role="radiogroup" aria-label={t('temaSecin')} className="ky-chips-row">
          {THEME_LIST.map((tema, i) => {
            const on = active === tema.id;
            const { name, audience } = metinler?.[tema.id] ?? tema;
            return (
              <button
                key={tema.id}
                ref={(el) => {
                  refs.current[i] = el;
                }}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={on ? 0 : -1}
                onClick={() => setActive(tema.id)}
                onKeyDown={(e) => onKeyDown(e, i)}
                className="ky-theme-chip ky-pc"
              >
                <span className="ky-pc__in">
                  <b>{name}</b>
                  <small>{audience}</small>
                </span>
              </button>
            );
          })}
        </div>
        <div className="ky-theme-card ky-pc">
          <div className="ky-pc__in">
            <p className="ky-mono">{t('seciliTema')}</p>
            <h3>{metin.name}</h3>
            <p className="ky-theme-aud">{metin.audience}</p>
            <ul className="ky-traits">
              {traits(theme, t).map(([k, v]) => (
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
            <DeviceFrame title={t('cerceveBasligi', { ad: metin.name })}>
              <LivePreview config={config} brand={{ primary_color: null, accent_color: null }} darkAllowed name={t('ornekOfis')} label={t('onizlemeAdi', { ad: metin.name })} />
            </DeviceFrame>
          </div>
        </div>
        <p aria-live="polite" className="ky-theme__desc">
          <b>{metin.name}:</b> {metin.description}
        </p>
      </div>
    </div>
  );
}
