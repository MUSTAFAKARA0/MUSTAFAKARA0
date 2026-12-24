import type { Metadata } from 'next';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { SITE_YONETIMI } from '@/i18n/tr/panel/site-yonetimi';
import { TASARIM } from '@/i18n/tr/taksonomi/tasarim';
import { tasarimMetni } from '@/site-factory/tasarim-dili';
import { loadOfficePreview } from '@/site-preview/office';
import { PreviewPage } from '@/site-preview/render';
import { parsePreviewSurface } from '@/site-preview/surfaces';

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * OFİS TASARIM ÖNİZLEMESİ çerçevesi (Ofis paneli › Site tasarımı › Önizle). ?aile= izinli tasarım
 * ailesi, ?s= yüzey. Yetki, aile izni ve veri kapsamı site-preview/office.ts'te doğrulanır.
 * Kiracı sitesinin AYNI bileşenleri ofisin gerçek (yayındaki) verisiyle çizilir; hiçbir şey yayınlanmaz.
 */
export default async function OfficeDesignPreviewPage({ searchParams }: PageProps<'/site-onizleme/ofis'>) {
  const sp = await searchParams;
  // Panel dili çerezi bu yola gönderilmez: çerçevenin KENDİ iki metni ?dil= ile gelir. Çizilen site ofisin Türkçe sitesidir.
  const dil = sp.dil === 'en' ? 'en' : 'tr';
  const t = ceviriciSunucu(SITE_YONETIMI, dil);
  const surface = parsePreviewSurface(sp.s);
  const p = await loadOfficePreview(sp.aile, surface, sp.palet);
  return (
    <PreviewPage
      surface={surface}
      tenant={p.tenant}
      view={p.view}
      hasBlog={p.hasBlog}
      regions={p.regions}
      content={p.content}
      label={t('cerceveSeridi', { ad: tasarimMetni(`aile.${p.family.id}.ad`, p.family.name, ceviriciSunucu(TASARIM, dil)) })}
      attributes={{ 'data-preview-family': p.family.id }}
      empty={
        <div className="container-page py-24 text-center">
          <p className="font-display text-display-lg text-foreground">{t('ilanYok')}</p>
          <p className="mx-auto mt-3 max-w-xl text-muted-foreground">{t('ilanYokAciklama')}</p>
        </div>
      }
    />
  );
}
