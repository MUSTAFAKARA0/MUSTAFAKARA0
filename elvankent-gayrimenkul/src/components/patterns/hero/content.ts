import { getT } from '#i18n';
import type { HeroPatternProps } from '@/components/patterns/contracts';
import { ANASAYFA } from '@/i18n/tr/site/anasayfa';
import { brandingUrl } from '@/modules/media/variants';

/**
 * Hero desenlerinin ortak metin/görsel kararı: mevcut Hero ile AYNI kurallar (bölüm metni →
 * şirket ayarları → varsayılan). Görsel: şirket hero görseli, yoksa vitrindeki ilanın kapağı.
 */
export function heroContent({ tenant, content: o }: Pick<HeroPatternProps, 'tenant' | 'content'>) {
  const t = getT(ANASAYFA);
  const s = tenant.settings;
  return {
    eyebrow: o?.eyebrow ?? s.display_name,
    /** Ofis adı ve konum Türkçe özel addır: büyük harf CSS'i İngilizce sayfada da i → İ yapsın */
    eyebrowDili: t.locale === 'tr' || o?.eyebrow ? undefined : ('tr' as const),
    areaDili: t.locale === 'tr' ? undefined : ('tr' as const),
    title: o?.title ?? s.hero_title ?? t('heroBaslik'),
    subtitle: o?.description ?? s.hero_subtitle ?? (s.service_area ? t('heroAciklamaBolge', { bolge: s.service_area }) : t('heroAciklama')),
    heroImage: brandingUrl(s.hero_image_url),
    area: [s.address_district, s.address_city].filter(Boolean).join(', ') || s.service_area || null,
  };
}
