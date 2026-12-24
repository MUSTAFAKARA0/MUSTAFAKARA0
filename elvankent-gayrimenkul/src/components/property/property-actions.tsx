'use client';

import { Check, GitCompareArrows, Heart, Link2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { useT } from '#i18n';
import { useCompare, useFavorites, useHydrated } from '@/hooks/use-local-list';
import type { Locale } from '@/i18n/cekirdek';
import { ILAN_KARTI } from '@/i18n/tr/site/ilan-karti';
import { dilliYol } from '@/i18n/yol';
import { cn } from '@/lib/utils';
import { trackEvent } from '@/modules/analytics/track';

type Variant = 'overlay' | 'outline' | 'ghost';

const variantClass: Record<Variant, string> = {
  overlay: 'size-11 rounded-full bg-surface/92 text-foreground shadow-xs backdrop-blur hover:bg-surface',
  outline:
    'h-11 rounded-xl border border-border-strong bg-surface px-4 text-sm font-semibold text-foreground hover:bg-surface-muted',
  ghost: 'size-9 rounded-lg text-muted-foreground hover:bg-surface-muted hover:text-foreground',
};

export function FavoriteButton({
  propertyId,
  title,
  variant = 'overlay',
  className,
}: {
  propertyId: string;
  title: string;
  variant?: Variant;
  className?: string;
}) {
  const t = useT(ILAN_KARTI);
  const { has, toggle } = useFavorites();
  const hydrated = useHydrated();
  const active = hydrated && has(propertyId);

  const onClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const added = toggle(propertyId);
    if (added) {
      trackEvent(propertyId, 'favorite_add');
      toast.success(t('favoriEklendi'), { description: title, duration: 2500 });
    } else {
      toast(t('favoriCikarildi'), { duration: 2000 });
    }
  };

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      // Yalnızca simge gösteren düğmeye ad verilir; metinli düğmenin adı görünen metindir (sesli komutla
      // görünen adla çağrılabilsin, WCAG 2.5.3). Durum aria-pressed ile iletilir.
      aria-label={variant === 'outline' ? undefined : active ? t('favoriCikar') : t('favoriEkle')}
      className={cn('relative z-10 inline-flex items-center justify-center gap-2 transition active:scale-95', variantClass[variant], className)}
    >
      <Heart className={cn('size-[19px] transition', active && 'fill-danger text-danger')} aria-hidden />
      {variant === 'outline' && <span>{active ? t('favorilerde') : t('favorile')}</span>}
    </button>
  );
}

export function CompareToggle({ propertyId, variant = 'ghost', className }: { propertyId: string; variant?: Variant | 'text'; className?: string }) {
  const t = useT(ILAN_KARTI);
  const { has, toggle, max } = useCompare();
  const hydrated = useHydrated();
  const active = hydrated && has(propertyId);

  const onClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const result = toggle(propertyId);
    if (result === null) {
      toast.error(t('karsilastirmaSiniri', { n: max }), { description: t('karsilastirmaSiniriAciklama') });
    } else if (result) {
      trackEvent(propertyId, 'compare_add');
      toast.success(t('karsilastirmaEklendi'), { duration: 2000 });
    }
  };

  if (variant === 'text') {
    return (
      <button
        type="button"
        onClick={onClick}
        aria-pressed={active}
        className={cn(
          'relative z-10 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-[12.5px] font-semibold transition',
          active ? 'bg-primary-soft text-primary-ink' : 'text-muted-foreground hover:bg-surface-muted hover:text-foreground',
          className,
        )}
      >
        {active ? <Check className="size-3.5" aria-hidden /> : <GitCompareArrows className="size-3.5" aria-hidden />}
        {active ? t('karsilastirmada') : t('karsilastir')}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={active ? t('karsilastirmaCikar') : t('karsilastirmaEkle')}
      className={cn(
        'relative z-10 inline-flex items-center justify-center gap-2 transition active:scale-95',
        variantClass[variant],
        active && 'text-primary-ink',
        className,
      )}
    >
      <GitCompareArrows className="size-[19px]" aria-hidden />
      {variant === 'outline' && <span>{active ? t('karsilastirmada') : t('karsilastir')}</span>}
    </button>
  );
}

/** Kopyalanan bağlantı ziyaretçinin gördüğü dildeki sayfayı açar; Türkçede adres aynen döner */
function dildekiAdres(adres: string, locale: Locale): string {
  if (locale === 'tr') return adres;
  const u = new URL(adres);
  u.pathname = dilliYol(locale, u.pathname);
  return u.href;
}

/**
 * İlan bağlantısını kopyalar. WhatsApp / Facebook / X paylaşım düğmeleri ve cihazın yerel paylaşım menüsü bilinçli olarak
 * YOKTUR: Ticaret Bakanlığı EİDS kuralına göre sosyal medyada ve WhatsApp'ta yalnız EİDS doğrulamalı ilan bağlantısı
 * paylaşılabilir (13.06.2026 duyurusu; kurala aykırı paylaşımlara emlak işletmelerine idari para cezası uygulanıyor).
 * Ofis sitesindeki ilan bağlantısı EİDS doğrulamalı değildir; ziyaretçiye bu bağlantıyı sosyal ağlara gönderen düğme
 * sunmak ofisi cezaya açar.
 */
export function ShareButton({
  propertyId,
  url,
  path,
  variant = 'outline',
  className,
}: {
  propertyId: string;
  /** Ofisin kendi adresinde mutlak ilan adresi; ofis kendi adresinde açılmıyorsa null (listingShareUrl) */
  url: string | null;
  /** İlanın site içi yolu (`/ilan/slug`); url null ise tarayıcının gerçek adresine eklenir */
  path: string;
  title?: string;
  variant?: Variant;
  className?: string;
}) {
  const t = useT(ILAN_KARTI);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      // Adres YALNIZ tıklanınca hesaplanır (render sırasında window yok → hydration uyumsuzluğu olmaz).
      // url yoksa ziyaretçinin şu an bulunduğu adres (bu ofisin kendi adresi) kullanılır; başka ofisin adresi asla.
      await navigator.clipboard.writeText(dildekiAdres(url ?? `${window.location.origin}${path}`, t.locale));
      setCopied(true);
      toast.success(t('baglantiKopyalandi'));
      trackEvent(propertyId, 'share');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(t('baglantiKopyalanamadi'));
    }
  };

  return (
    <button
      type="button"
      aria-label={t('ilanBaglantisiKopyala')}
      className={cn('relative z-10 inline-flex items-center justify-center gap-2 transition active:scale-95', variantClass[variant], className)}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        void copy();
      }}
    >
      {copied ? <Check className="size-[18px] text-success" aria-hidden /> : <Link2 className="size-[18px]" aria-hidden />}
      {variant === 'outline' && <span>{copied ? t('kopyalandi') : t('baglantiyiKopyala')}</span>}
    </button>
  );
}
