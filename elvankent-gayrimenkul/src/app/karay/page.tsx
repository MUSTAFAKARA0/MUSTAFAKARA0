import type { CSSProperties } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { JsonLd } from '@/components/common/json-ld';
import { HelperMascot } from '@/components/brand/helper-mascot';
import { FAQ, MODULES, PANEL_POINTS, ROLES, STEPS, WALK_STEPS } from '@/components/karay/content';
import { DesignGallery, GALLERY_FAMILIES } from '@/components/karay/design-gallery';
import { FactsBand } from '@/components/karay/facts-band';
import { KarayKaro } from '@/components/karay/karay-karo';
import { KarayLeadForm } from '@/components/karay/karay-lead-form';
import { KarayTourVideo } from '@/components/karay/karay-tour-video';
import { LevelEffects } from '@/components/karay/level-effects';
import { LazyPlayground, LazyPublishSlider } from '@/components/karay/lazy-islands';
import { Modules } from '@/components/karay/modules';
import { Packages } from '@/components/karay/packages';
import { ProductMock } from '@/components/karay/product-mock';
import { Reveal } from '@/components/karay/reveal';
import { Security } from '@/components/karay/security';
import { ScrollScenes } from '@/components/karay/scroll-scenes';
import { SetupSteps } from '@/components/karay/setup-steps';
import { SplitWords } from '@/components/karay/split-words';
import { ThemeStage } from '@/components/karay/theme-stage';
import { MOTION_BOOT_SCRIPT } from '@/lib/motion/level';
import { karaySiteUrl } from '@/modules/karay/site';
import { getKarayProfile } from '@/modules/karay/profile';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';
import { parseSiteConfig } from '@/site-config/schema';
import { THEME_LIST } from '@/theme-engine/themes';
import mobileShot from './_images/ofis-sitesi-mobil.webp';

/*
 * KARAYS şirket/ürün sayfası: APEX + SIGNATURE (2027; açık, kurumsal, lacivert sahneli). İçerik yalnızca platformda GERÇEKTEN var olan özellikleri
 * anlatır (components/karay/content.ts); müşteri sayısı, istatistik, referans veya yorum gibi doğrulanmamış hiçbir bilgi yoktur.
 * Rakamlar dizi uzunluklarından türer. Ekran görüntüleri platformun kendisinden (örnek bir ofisle) alınmıştır; tema önizlemeleri
 * gerçek tema motoruyla çizilir. Görseller statik import edilir: /karay/ yolu proxy'de alan adına göre korunur, görsel
 * iyileştiricinin Host başlığı taşımayan iç isteği orada 404 alır (P3-F1); statik görsel /_next/static/media altından okunur.
 * Hareket düzeyi (data-motion) cihazdan türer; "hareketi azalt" ya da JavaScript yoksa sayfa durağan ve eksiksizdir.
 */

/** Tasarım ailesi (GALLERY_FAMILIES kimliğiyle) */
const family = (id: string) => {
  const f = GALLERY_FAMILIES.find((x) => x.id === id);
  if (!f) throw new Error(`tasarım ailesi yok: ${id}`);
  return f;
};

function Arrow() {
  return (
    <svg className="ky-arr" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M4 10h12M11 5l5 5-5 5" />
    </svg>
  );
}

/** Çapa gezintisinden önce content-visibility ertelemesini kapatır (karay.css §18) */
const ANCHOR_SCRIPT = `(function(){var d=document.documentElement,f=function(){d.setAttribute('data-cv-off','')};if(location.hash)f();addEventListener('hashchange',f);document.addEventListener('click',function(e){var t=e.target,a=t&&t.closest&&t.closest('a[href*="#"]');if(a)f()},true)})()`;

const riseDelay = (i: number) => ({ '--ky-i': i }) as CSSProperties;

export default async function KarayPage() {
  const profile = await getKarayProfile();
  const base = await karaySiteUrl();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: profile.companyName,
    description: 'Gayrimenkul teknolojileri ve SaaS platformu',
    url: `${base.origin}${base.path('/')}`,
    logo: `${base.origin}${PLATFORM_BRAND.icons.app}`,
    ...(profile.email ? { email: profile.email } : {}),
    ...(profile.phone ? { telephone: profile.phone } : {}),
    ...(profile.socials.length ? { sameAs: profile.socials.map((s) => s.href) } : {}),
  };
  return (
    <>
      <JsonLd data={jsonLd} />
      {/* Seçilen hareket seviyesi hidratasyondan ÖNCE uygulanır (CSP script-src 'unsafe-inline' izin verir): hareket bir an bile yanlış seviyede oynamaz */}
      <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT_SCRIPT }} />
      {/* Çapa kullanımı (açılışta #hash, tıklama, hashchange) ekran dışı bölüm ertelemesini kapatır: hedefe doğru kayılır (karay.css §18) */}
      <script dangerouslySetInnerHTML={{ __html: ANCHOR_SCRIPT }} />

      {/* Hero (APEX): açık zemin, solda mesaj, sağda emlakçı panelinin ürün sunumu ve yüzen durum kartları */}
      <section className="ky-hero" id="top" aria-labelledby="karay-hero" data-spot>
        <div className="ky-hero__sky" aria-hidden="true">
          <i className="ky-beam ky-b1" data-depth="-26" />
          <i className="ky-beam ky-b2" data-depth="18" />
        </div>
        <div className="ky-wrap ky-hero__grid">
          <div className="ky-hero__copy">
            <p className="ky-pill ky-rise">
              <span className="ky-pill__dot" aria-hidden="true" />
              Emlak ofisleri için tek platform
            </p>
            <h1 id="karay-hero">
              <SplitWords text="Gayrimenkul işinizi geleceğe taşıyın." />
            </h1>
            <p className="ky-lead ky-rise" style={riseDelay(2)}>
              İlanlarınızı, müşterilerinizi, taleplerinizi ve ofis operasyonunuzu tek bir platformdan yönetin.
            </p>
            <div className="ky-cta ky-rise" style={riseDelay(3)}>
              <a className="ky-btn ky-btn--pri" href="/karay#demo" data-magnetic>
                Demo talep et <Arrow />
              </a>
              <a className="ky-btn ky-btn--sec" href="/karay#urun">
                Platformu keşfet
              </a>
            </div>
            <ul className="ky-hero__facts ky-rise" style={riseDelay(4)} aria-label="Öne çıkanlar">
              <li>{THEME_LIST.length} hazır site teması</li>
              <li>Kendi alan adınız ve markanız</li>
              <li>Veriler ofisler arasında ayrı</li>
            </ul>
          </div>
          <figure className="ky-stage ky-rise" style={riseDelay(1)} aria-label={`${PLATFORM_BRAND.name} emlakçı paneli: özet kartları, ziyaret ve talep grafiği, talep kaynakları (örnek veri)`}>
            <div className="ky-win ky-win--main">
              <div className="ky-win__bar" aria-hidden="true">
                <span className="ky-dots">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="ky-url">panel · genel bakış</span>
                <span className="ky-win__tag">Örnek veri</span>
              </div>
              <ProductMock />
            </div>
            <div className="ky-float ky-float--a" aria-hidden="true">
              <span className="ky-float__ico ky-float__ico--live" />
              <span>
                <b>Yeni talep</b>
                <small>Web sitesinden · satılık 3+1</small>
              </span>
            </div>
            <div className="ky-float ky-float--b" aria-hidden="true">
              <span className="ky-float__ico ky-float__ico--ok" />
              <span>
                <b>İlan yayında</b>
                <small>Kendi alan adınızda</small>
              </span>
            </div>
            <div className="ky-float ky-float--c" aria-hidden="true">
              <b>Bugünün işleri</b>
              <ul>
                <li data-done>Fotoğraf çekimi</li>
                <li>Tapu randevusu</li>
                <li>Geri dönüş araması</li>
              </ul>
            </div>
            <figure className="ky-phone" aria-label="Ofis sitesi telefonda">
              <Image src={mobileShot} alt="Örnek ofis sitesinin telefondaki hali" sizes="150px" loading="lazy" />
            </figure>
            <KarayKaro width={120} sizes="(min-width: 1080px) 120px, (min-width: 640px) 104px, 84px" loading="eager" className="ky-stage__karo" />
          </figure>
        </div>
      </section>

      {/* Dürüst rakamlar: yalnızca içerik dizilerinin uzunlukları */}
      <FactsBand
        items={[
          { value: GALLERY_FAMILIES.length, label: 'tasarım ailesi' },
          { value: THEME_LIST.length, label: 'tema' },
          { value: MODULES.length, label: 'modül' },
          { value: ROLES.length, label: 'rol' },
          { value: WALK_STEPS.length, label: 'yayın adımı' },
          { value: STEPS.length, label: 'adımda kurulum' },
        ]}
      />

      {/* Ürün: tek platform, üç yüz (panel, ofis sitesi, telefon) */}
      <section className="ky-sec" id="urun" aria-labelledby="karay-urun">
        <div className="ky-wrap">
          <header className="ky-sh">
            <Reveal>
              <p className="ky-kicker">Ürün</p>
              <h2 id="karay-urun">Ofisiniz, siteniz ve telefonunuz aynı sistemde.</h2>
            </Reveal>
            <Reveal>
              <p className="ky-sec__lead">Panelde girdiğiniz ilan aynı anda sitenizde yayınlanır, siteden gelen talep panelinize düşer. Telefonda da her şey aynı yerde.</p>
            </Reveal>
          </header>
          <div className="ky-trio">
            <Reveal as="article" className="ky-trio__card ky-trio__card--panel">
              <h3>Emlakçı paneli</h3>
              <p>İlanlar, müşteriler, talepler, görevler ve raporlar. {ROLES.length} rol ile her danışman yalnız yetkisi olanı görür.</p>
              <ul className="ky-tick">
                {PANEL_POINTS.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </Reveal>
            <Reveal as="article" className="ky-trio__card ky-trio__card--site" i={1}>
              <h3>Ofis web sitesi</h3>
              <p>Kendi alan adınızda, kendi logonuzla. Sitede {PLATFORM_BRAND.name} değil, sizin markanız görünür.</p>
              <div className="ky-trio__shot">
                <Image src={family('deniz-kiyisi').shot} alt={`${family('deniz-kiyisi').name} tasarım ailesiyle örnek ofis sitesi`} sizes="(min-width: 1000px) 30vw, 90vw" loading="lazy" />
              </div>
            </Reveal>
            <Reveal as="article" className="ky-trio__card ky-trio__card--phone" i={2}>
              <h3>Telefonda</h3>
              <p>Site ve panel telefonda uygulama gibi çalışır: menü, filtreler, formlar ve fotoğraf yükleme.</p>
              <div className="ky-trio__phone">
                <Image src={mobileShot} alt="Örnek ofis sitesinin telefondaki hali" sizes="180px" loading="lazy" />
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Modüller */}
      <section className="ky-sec ky-sec--soft" id="ozellikler" aria-labelledby="karay-ozellikler">
        <div className="ky-wrap">
          <header className="ky-sh">
            <Reveal>
              <p className="ky-kicker">Özellikler</p>
              <h2 id="karay-ozellikler">Bir ofisin her gün kullandığı {MODULES.length} modül, tek panelde.</h2>
            </Reveal>
            <Reveal>
              <p className="ky-sec__lead">Yalnızca platformda gerçekten var olan modüller. Hangisinin hangi pakette olduğu aşağıda, paketler bölümünde.</p>
            </Reveal>
          </header>
          <Modules />
        </div>
      </section>

      {/* Nasıl çalışır: lacivert sahne, geniş ekranda sabitlenir */}
      <section className="ky-sec ky-sec--navy" id="kurulum" aria-labelledby="karay-kurulum">
        <div className="ky-wrap ky-howsec">
          <header className="ky-sh">
            <p className="ky-kicker">Nasıl çalışır?</p>
            <h2 id="karay-kurulum">{STEPS.length} adımda ofisinizden satışa.</h2>
            <p className="ky-sec__lead">Kurulumdan ilk talebin satışa dönüşmesine kadar her adım aynı panelde.</p>
            <a className="ky-btn ky-btn--light" href="/karay#demo">
              Demo talep et <Arrow />
            </a>
          </header>
          <SetupSteps />
        </div>
      </section>

      {/* Yayın akışı */}
      <section className="ky-sec" id="akis" aria-labelledby="karay-akis">
        <div className="ky-wrap">
          <header className="ky-sh">
            <Reveal>
              <p className="ky-kicker">Yayın akışı</p>
              <h2 id="karay-akis">Önce taslak, sonra önizleme. Canlı site hiç bozulmaz.</h2>
            </Reveal>
            <Reveal>
              <p className="ky-sec__lead">Kaydırıcıyı çekin: aynı değişikliğin ziyaretçiye ve size nasıl göründüğünü {WALK_STEPS.length} adımda izleyin.</p>
            </Reveal>
          </header>
          <LazyPublishSlider
            steps={WALK_STEPS.map((s) => ({ chip: s.chip, title: s.title, text: s.text }))}
            oldShot={family('klasik-guven').shot}
            newShot={family('deniz-kiyisi').shot}
          />
          <p className="ky-fine">Gerçek tema ekran görüntüleri, örnek ofis verisi. Eski ve yeni tasarım yerine iki farklı tema ailesi kullanılmıştır.</p>
        </div>
      </section>

      {/* Oyun alanı (beyaz etiket) */}
      <section className="ky-sec ky-sec--soft" id="oyun" aria-labelledby="karay-oyun">
        <div className="ky-wrap">
          <header className="ky-sh">
            <Reveal>
              <p className="ky-kicker">Beyaz etiket</p>
              <h2 id="karay-oyun">Siz seçin, site sizin gibi görünsün.</h2>
            </Reveal>
            <Reveal>
              <p className="ky-sec__lead">Marka ve tema ayarları ofise aittir: palet, yazı tipi, logo, header ve footer. Aşağıdaki mini site bunun küçük bir önizlemesi; sitede KARAYS değil, sizin adınız görünür.</p>
            </Reveal>
          </header>
          <LazyPlayground />
        </div>
      </section>

      {/* Tasarım aileleri: her ailenin gerçek önizlemesinden ana sayfa görüntüsü */}
      <section className="ky-sec" id="tasarimlar" aria-labelledby="karay-tasarimlar">
        <div className="ky-wrap">
          <header className="ky-sh">
            <Reveal>
              <p className="ky-kicker">{GALLERY_FAMILIES.length} tasarım ailesi</p>
              <h2 id="karay-tasarimlar">Hepsi aynı altyapı, her biri başka bir ofis.</h2>
            </Reveal>
            <Reveal>
              <p className="ky-sec__lead">Ana sayfa düzeni, yazı tipi ve renk dili ailelere göre değişir. Aşağıdakiler gerçek tema ekran görüntüleridir.</p>
            </Reveal>
          </header>
        </div>
        <DesignGallery />
        <p className="ky-wrap ky-fine">Gerçek tema ekran görüntüleri, örnek ofis verisi.</p>
      </section>

      {/* Temalar: gerçek tema motoruyla çizilen önizleme */}
      <section className="ky-sec ky-sec--soft" id="temalar" aria-labelledby="karay-temalar">
        <div className="ky-wrap">
          <header className="ky-sh">
            <Reveal>
              <p className="ky-kicker">Canlı tema önizlemesi</p>
              <h2 id="karay-temalar">{THEME_LIST.length} tema, her biri farklı bir karakter.</h2>
            </Reveal>
            <Reveal>
              <p className="ky-sec__lead">Temalar yalnızca renk değildir: yazı tipi, köşeler, kartlar, header, ana sayfa düzeni, düğmeler ve görsel işleme değişir. Önizleme, emlak sitelerinin kullandığı gerçek tema motoruyla çizilir.</p>
            </Reveal>
          </header>
          <ThemeStage baseConfig={parseSiteConfig({})} />
        </div>
      </section>

      {/* Tanıtım videosu: gerçek ürün, örnek verilerle (~1 dk) */}
      <section className="ky-sec" id="tanitim" aria-labelledby="karay-tanitim">
        <div className="ky-wrap">
          <header className="ky-sh">
            <Reveal>
              <p className="ky-kicker">Tanıtım videosu</p>
              <h2 id="karay-tanitim">Platformu 1 dakikada görün</h2>
            </Reveal>
            <Reveal>
              <p className="ky-sec__lead">Platform konsolu, ofis paneli, ilan ekleme, telefonda ofis sitesi ve temalar. Sessiz izlenebilir: ekran yazıları ve Türkçe altyazı var.</p>
            </Reveal>
          </header>
          <figure className="ky-cinema-wrap">
            <KarayTourVideo />
            <figcaption className="ky-cinema__cap">
              <span>Ürün turu</span>
              <span>~1 dakika</span>
              <span>Örnek ofis verisi</span>
            </figcaption>
          </figure>
        </div>
      </section>

      {/* Paketler: haklar paket kataloğundan (src/platform/features/catalog.ts); fiyat uydurulmaz */}
      <section className="ky-sec ky-sec--soft" id="paketler" aria-labelledby="karay-paketler">
        <div className="ky-wrap">
          <header className="ky-sh ky-sh--center">
            <Reveal>
              <p className="ky-kicker">Paketler</p>
              <h2 id="karay-paketler">Ofisinizin büyüklüğüne uygun paketi seçin.</h2>
            </Reveal>
            <Reveal>
              <p className="ky-sec__lead">Üç paket de aynı altyapıyı ve aynı güvenliği kullanır; fark, satış süreci ve ekip yönetimi araçlarındadır.</p>
            </Reveal>
          </header>
          <Packages />
        </div>
      </section>

      <Security />

      {/* SSS */}
      <section className="ky-sec" id="sss" aria-labelledby="karay-sss">
        <div className="ky-wrap ky-faq">
          <Reveal className="ky-faq__h">
            <p className="ky-kicker">Sık sorulanlar</p>
            <h2 id="karay-sss">Akla gelenler, açık cevaplarla.</h2>
          </Reveal>
          <div>
            <div className="ky-faq__l">
              {FAQ.map((f) => (
                <details key={f.q}>
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
            <p className="ky-faq__more">
              Başka bir sorunuz mu var? <Link href="/karay#bilgi" prefetch={false}>Bize yazın</Link>
            </p>
          </div>
        </div>
      </section>

      {/* İletişim */}
      <section className="ky-sec ky-sec--form" id="iletisim" aria-labelledby="karay-iletisim">
        <span id="bilgi" className="sr-only" aria-hidden />
        <span id="demo" className="sr-only" aria-hidden />
        <div className="ky-wrap ky-formsec">
          <Reveal className="ky-formsec__txt">
            <p className="ky-kicker">Demo talebi</p>
            <h2 id="karay-iletisim">Ofisinizi tanıyalım, platformu birlikte görelim.</h2>
            <p className="ky-sec__lead">
              Formu doldurun; ofisinizi, ilan sayınızı ve ihtiyaçlarınızı konuşalım. Talebiniz yalnızca {PLATFORM_BRAND.name} ekibine iletilir; herhangi bir emlak ofisiyle paylaşılmaz.
            </p>
            {(profile.email || profile.phone || profile.address) && (
              <dl className="ky-contact">
                {profile.email && (
                  <div>
                    <dt>E-posta</dt>
                    <dd>
                      <a href={`mailto:${profile.email}`}>{profile.email}</a>
                    </dd>
                  </div>
                )}
                {profile.phone && (
                  <div>
                    <dt>Telefon</dt>
                    <dd>
                      <a href={`tel:${profile.phone.replace(/[^+0-9]/g, '')}`}>{profile.phone}</a>
                    </dd>
                  </div>
                )}
                {(profile.address || profile.city) && (
                  <div>
                    <dt>Adres</dt>
                    <dd>{[profile.address, profile.city].filter(Boolean).join(', ')}</dd>
                  </div>
                )}
              </dl>
            )}
            {/* Yardımcı maskot: bu bölümün gerçek destek kanalının (iletişim formu) görsel yüzü; dekoratif */}
            <HelperMascot width={144} sizes="(min-width: 640px) 112px, 96px" className="ky-helper" />
          </Reveal>
          <Reveal className="ky-formcard" i={2}>
            <KarayLeadForm />
          </Reveal>
        </div>
      </section>
      <LevelEffects />
      <ScrollScenes />
    </>
  );
}
