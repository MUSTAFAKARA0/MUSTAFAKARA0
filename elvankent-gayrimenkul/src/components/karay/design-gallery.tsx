import Image, { type StaticImageData } from 'next/image';
import { getT } from '#i18n';
import { ScrollFocus } from '@/components/karay/scroll-focus';
import { Reveal } from '@/components/motion/reveal';
import { KARAY_TANITIM } from '@/i18n/tr/karay/tanitim';
import { TASARIM } from '@/i18n/tr/taksonomi/tasarim';
// Ekran görüntüleri statik import edilir (bkz. app/karay/page.tsx: /karay/ yolu proxy'de korunur, görsel
// iyileştiricinin iç isteği orada 404 alır). Görüntüler tasarım ailelerinin GERÇEK önizlemesinden
// (örnek içerikle, "Önizleme · örnek içerik" rozetiyle) alınmıştır; müşteri sitesi değildir.
import klasikGuven from '@/app/karay/_images/aileler/klasik-guven.webp';
import sinematikVitrin from '@/app/karay/_images/aileler/sinematik-vitrin.webp';
import editoryalLuks from '@/app/karay/_images/aileler/editoryal-luks.webp';
import yalinGaleri from '@/app/karay/_images/aileler/yalin-galeri.webp';
import kurumsalPortfoy from '@/app/karay/_images/aileler/kurumsal-portfoy.webp';
import dogalYasam from '@/app/karay/_images/aileler/dogal-yasam.webp';
import luxury from '@/app/karay/_images/aileler/luxury.webp';
import architectural from '@/app/karay/_images/aileler/architectural.webp';
import mapFirst from '@/app/karay/_images/aileler/map-first.webp';
import denizKiyisi from '@/app/karay/_images/aileler/deniz-kiyisi.webp';
import projeLansman from '@/app/karay/_images/aileler/proje-lansman.webp';
import plazaOfis from '@/app/karay/_images/aileler/plaza-ofis.webp';
import arsaTarla from '@/app/karay/_images/aileler/arsa-tarla.webp';
import kurumsalZincir from '@/app/karay/_images/aileler/kurumsal-zincir.webp';
import butikOfis from '@/app/karay/_images/aileler/butik-ofis.webp';
import kiralikMerkezi from '@/app/karay/_images/aileler/kiralik-merkezi.webp';
import mirasKonak from '@/app/karay/_images/aileler/miras-konak.webp';
import gecePremium from '@/app/karay/_images/aileler/gece-premium.webp';

/**
 * Şeritteki aileler. KARAYS sayfası katman kuralı gereği Site Factory kataloğunu içe aktaramaz (eslint
 * katman sınırı); ad tasarım sözlüğünden (taksonomi/tasarim), kısa tanım sayfanın sözlüğünden gelir, katalogla eşleşmesi birim testle korunur
 * (tests/unit/karay-design-gallery.test.mjs: kimlik ve adlar katalogdakiyle aynı).
 */
export const GALLERY_FAMILIES = [
  { id: 'klasik-guven', shot: klasikGuven },
  { id: 'sinematik-vitrin', shot: sinematikVitrin },
  { id: 'editoryal-luks', shot: editoryalLuks },
  { id: 'kurumsal-portfoy', shot: kurumsalPortfoy },
  { id: 'yalin-galeri', shot: yalinGaleri },
  { id: 'dogal-yasam', shot: dogalYasam },
  { id: 'luxury', shot: luxury },
  { id: 'architectural', shot: architectural },
  { id: 'map-first', shot: mapFirst },
  { id: 'deniz-kiyisi', shot: denizKiyisi },
  { id: 'proje-lansman', shot: projeLansman },
  { id: 'plaza-ofis', shot: plazaOfis },
  { id: 'arsa-tarla', shot: arsaTarla },
  { id: 'kurumsal-zincir', shot: kurumsalZincir },
  { id: 'butik-ofis', shot: butikOfis },
  { id: 'kiralik-merkezi', shot: kiralikMerkezi },
  { id: 'miras-konak', shot: mirasKonak },
  { id: 'gece-premium', shot: gecePremium },
] as const satisfies readonly { id: string; shot: StaticImageData }[];

/**
 * Tasarım aileleri ızgarası (APEX + SIGNATURE): her ailenin gerçek önizlemesinden ana sayfa görüntüsü, sonsuz akış YOK
 * (eski kayan şerit ve kopya sıra kalktı). Geniş ekranda ızgara, telefonda yatay kaydırılan tek sıra (kaydırma kapsayıcının
 * içinde: sayfa yatay taşmaz). Giriş hareketi ortak <Reveal each> ilkeliyle (page.tsx), yalnız konum.
 */
export function DesignGallery() {
  const t = getT(KARAY_TANITIM);
  const tTasarim = getT(TASARIM);
  return (
    <div className="ky-fam" role="region" aria-label={t('ailelerAdi')}>
      <ScrollFocus />
      <Reveal as="ul" className="ky-fam__grid" each tone="marketing">
        {GALLERY_FAMILIES.map((f) => (
          <li key={f.id} className="ky-fam__item">
            <figure>
              <div className="ky-fam__shot">
                <Image src={f.shot} alt={t('aileGorselAdi', { ad: tTasarim(`aile.${f.id}.ad`) })} sizes="(min-width: 1100px) 220px, (min-width: 640px) 30vw, 240px" loading="lazy" />
              </div>
              <figcaption>
                <b>{tTasarim(`aile.${f.id}.ad`)}</b>
                <span>{t(`aile.${f.id}`)}</span>
              </figcaption>
            </figure>
          </li>
        ))}
      </Reveal>
    </div>
  );
}
