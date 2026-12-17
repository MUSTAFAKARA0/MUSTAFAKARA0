import Image, { type StaticImageData } from 'next/image';
import { ScrollFocus } from '@/components/karay/scroll-focus';
import { Reveal } from '@/components/motion/reveal';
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
 * katman sınırı); ad ve kısa tanımlar burada tutulur, katalogla eşleşmesi birim testle korunur
 * (tests/unit/karay-design-gallery.test.mjs: kimlik ve adlar katalogdakiyle aynı).
 */
export const GALLERY_FAMILIES: readonly { id: string; name: string; text: string; shot: StaticImageData }[] = [
  { id: 'klasik-guven', name: 'Klasik Güven', text: 'Fotoğraf üzerinde arama, sıcak serif başlıklar, gölgeli kartlar.', shot: klasikGuven },
  { id: 'sinematik-vitrin', name: 'Sinematik Vitrin', text: 'Kenardan kenara fotoğraf, film greni, büyük tipografi.', shot: sinematikVitrin },
  { id: 'editoryal-luks', name: 'Editoryal Lüks', text: 'Dergi düzeni, ortalı logo, altın çizgiler.', shot: editoryalLuks },
  { id: 'kurumsal-portfoy', name: 'Kurumsal Portföy', text: 'İlan öncelikli vitrin, yüzen header, degrade rakamlar.', shot: kurumsalPortfoy },
  { id: 'yalin-galeri', name: 'Yalın Galeri', text: 'Bol boşluk, köşesiz görseller, sakin hareket.', shot: yalinGaleri },
  { id: 'dogal-yasam', name: 'Doğal Yaşam', text: 'Organik köşeler, doğal tonlar, yumuşak hareket.', shot: dogalYasam },
  { id: 'luxury', name: 'Luxury', text: 'Tam ekran görsel, altın çerçeve, seçkin portföy.', shot: luxury },
  { id: 'architectural', name: 'Architectural', text: 'Plan çizimi ızgarası, numaralı bölümler, köşe işaretleri.', shot: architectural },
  { id: 'map-first', name: 'Map First', text: 'Harita öncelikli arama, rota çizgileri, bölge odaklı.', shot: mapFirst },
  { id: 'deniz-kiyisi', name: 'Deniz Kıyısı', text: 'Fotoğraf mozaiği, yumuşak köşeler, sahil tonları.', shot: denizKiyisi },
  { id: 'proje-lansman', name: 'Proje Lansman', text: 'Koyu afiş düzeni, iri başlık, gerçek sayaçlar.', shot: projeLansman },
  { id: 'plaza-ofis', name: 'Plaza Ofis', text: 'Sekmeli arama, sayı şeridi, sıkı satır kartları.', shot: plazaOfis },
  { id: 'arsa-tarla', name: 'Arsa & Tarla', text: 'Eş yükselti dokusu, numaralı dizin, toprak tonları.', shot: arsaTarla },
  { id: 'kurumsal-zincir', name: 'Kurumsal Zincir', text: 'Üst bilgi şeridi, düz kartlar, çağrı bantlı footer.', shot: kurumsalZincir },
  { id: 'butik-ofis', name: 'Butik Ofis', text: 'Ortalı düzen, çizgili editoryal kartlar, ilk ilan büyük.', shot: butikOfis },
  { id: 'kiralik-merkezi', name: 'Kiralık Merkezi', text: 'Kiralık odaklı sekmeli arama, hızlı filtre, sıkı satırlar.', shot: kiralikMerkezi },
  { id: 'miras-konak', name: 'Miras Konak', text: 'Kemerli görseller, çini esinli desen, serif başlıklar.', shot: mirasKonak },
  { id: 'gece-premium', name: 'Gece Premium', text: 'Koyu zemin, pirinç ince çizgiler, parıltılı kartlar.', shot: gecePremium },
];

/**
 * Tasarım aileleri ızgarası (APEX + SIGNATURE): her ailenin gerçek önizlemesinden ana sayfa görüntüsü, sonsuz akış YOK
 * (eski kayan şerit ve kopya sıra kalktı). Geniş ekranda ızgara, telefonda yatay kaydırılan tek sıra (kaydırma kapsayıcının
 * içinde: sayfa yatay taşmaz). Giriş hareketi ortak <Reveal each> ilkeliyle (page.tsx), yalnız konum.
 */
export function DesignGallery() {
  return (
    <div className="ky-fam" role="region" aria-label="Tasarım aileleri: örnek ana sayfalar">
      <ScrollFocus />
      <Reveal as="ul" className="ky-fam__grid" each tone="marketing">
        {GALLERY_FAMILIES.map((f) => (
          <li key={f.id} className="ky-fam__item">
            <figure>
              <div className="ky-fam__shot">
                <Image src={f.shot} alt={`${f.name} tasarım ailesiyle örnek emlak ofisi ana sayfası`} sizes="(min-width: 1100px) 220px, (min-width: 640px) 30vw, 240px" loading="lazy" />
              </div>
              <figcaption>
                <b>{f.name}</b>
                <span>{f.text}</span>
              </figcaption>
            </figure>
          </li>
        ))}
      </Reveal>
    </div>
  );
}
