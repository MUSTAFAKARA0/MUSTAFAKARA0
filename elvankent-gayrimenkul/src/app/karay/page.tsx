import type { CSSProperties } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { JsonLd } from '@/components/common/json-ld';
import { HelperMascot } from '@/components/brand/helper-mascot';
import { Bento } from '@/components/karay/bento';
import { FAQ, FEATURES, PANEL_POINTS, ROLES, STEPS, WALK_STEPS } from '@/components/karay/content';
import { DesignGallery, GALLERY_FAMILIES } from '@/components/karay/design-gallery';
import { FactsBand } from '@/components/karay/facts-band';
import { HeroSkin } from '@/components/karay/hero-skin';
import { KarayKaro } from '@/components/karay/karay-karo';
import { KarayLeadForm } from '@/components/karay/karay-lead-form';
import { KarayTourVideo } from '@/components/karay/karay-tour-video';
import { Ledger } from '@/components/karay/ledger';
import { LevelEffects } from '@/components/karay/level-effects';
import { PlanTable } from '@/components/karay/plan-table';
import { PLAN_NAMES } from '@/components/karay/plans';
import { LazyPlayground, LazyPublishSlider } from '@/components/karay/lazy-islands';
import { Reveal } from '@/components/karay/reveal';
import { Security } from '@/components/karay/security';
import { SetupSteps } from '@/components/karay/setup-steps';
import { SplitWords } from '@/components/karay/split-words';
import { ThemeStage } from '@/components/karay/theme-stage';
import { MOTION_BOOT_SCRIPT } from '@/lib/motion/level';
import { karaySiteUrl } from '@/modules/karay/site';
import { getKarayProfile } from '@/modules/karay/profile';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';
import { PLAN_IDS } from '@/platform/features/catalog';
import { parseSiteConfig } from '@/site-config/schema';
import { THEME_LIST } from '@/theme-engine/themes';
import mobileShot from './_images/ofis-sitesi-mobil.webp';
import panelShot from './_images/panel-dashboard.webp';

/*
 * KARAYS şirket/ürün sayfası: D "Gün Işığı" (açık, plan çizimli). İçerik yalnızca platformda GERÇEKTEN var olan özellikleri
 * anlatır (components/karay/content.ts); müşteri sayısı, istatistik, referans veya yorum gibi doğrulanmamış hiçbir bilgi yoktur.
 * Rakamlar dizi uzunluklarından türer. Ekran görüntüleri platformun kendisinden (örnek bir ofisle) alınmıştır; tema önizlemeleri
 * gerçek tema motoruyla çizilir. Görseller statik import edilir: /karay/ yolu proxy'de alan adına göre korunur, görsel
 * iyileştiricinin Host başlığı taşımayan iç isteği orada 404 alır (P3-F1); statik görsel /_next/static/media altından okunur.
 * Hareket seviyesi 0-3 (data-motion); "hareketi azalt" ya da JavaScript yoksa sayfa durağan ve eksiksizdir.
 */

/** Hero penceresindeki 5 gerçek tema ailesi (GALLERY_FAMILIES kimlikleriyle) */
const HERO_SKIN_IDS = ['architectural', 'deniz-kiyisi', 'kiralik-merkezi', 'editoryal-luks', 'plaza-ofis'] as const;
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

      {/* Hero: gün ışığı, plan ızgarası, beyaz etiket yeniden giydirme penceresi */}
      <section className="ky-hero" id="top" aria-labelledby="karay-hero" data-spot>
        <div className="ky-hero__sky" aria-hidden="true">
          <i className="ky-beam ky-b1" data-depth="-26" />
          <i className="ky-beam ky-b2" data-depth="18" />
          <i className="ky-beam ky-b3" data-depth="-12" />
          <i className="ky-sunball" data-depth="30" />
        </div>
        <div className="ky-wrap ky-hero__grid">
          <div className="ky-hero__copy">
            <p className="ky-eyebrow ky-rise">Emlak ofisleri için yazılım altyapısı</p>
            <h1 id="karay-hero">
              <SplitWords text="Siteniz, ilanlarınız, talepleriniz." />{' '}
              <em>
                <SplitWords text="Hepsi kendi markanızla." start={3} />
              </em>
            </h1>
            <p className="ky-lead ky-rise" style={riseDelay(2)}>
              Emlak ofisinize web sitesi, ilan yönetimi ve müşteri takibi tek panelde gelir. Önce taslakta hazırlarsınız, önizlersiniz, tek tıkla yayınlarsınız; sitede sizin logonuz ve renkleriniz görünür.
            </p>
            <div className="ky-cta ky-rise" style={riseDelay(3)}>
              <a className="ky-btn ky-btn--pri" href="/karay#bilgi" data-magnetic>
                Bilgi al <Arrow />
              </a>
              <a className="ky-btn ky-btn--sec" href="/karay#akis">
                Yayın akışını gör
              </a>
            </div>
            <p className="ky-note ky-rise" style={riseDelay(4)}>
              Ürün görselleri gerçek ekran görüntüleridir, veriler örnektir.
            </p>
          </div>
          <div className="ky-stage ky-rise" style={riseDelay(1)}>
            <div className="ky-win ky-win--back" aria-hidden="true" />
            <HeroSkin skins={HERO_SKIN_IDS.map((id) => ({ src: family(id).shot, name: family(id).name }))} />
            <figure className="ky-phone" aria-label="Aynı site telefonda">
              <Image src={mobileShot} alt="Örnek ofis sitesinin telefondaki hali" sizes="170px" loading="lazy" />
            </figure>
            <KarayKaro width={132} sizes="(min-width: 1080px) 132px, (min-width: 640px) 112px, 84px" loading="eager" className="ky-stage__karo" />
            <p className="ky-stage__note ky-mono">Gerçek ekran görüntüsü · örnek ofis verisi</p>
          </div>
        </div>
      </section>

      {/* Dürüst rakamlar: yalnızca içerik dizilerinin uzunlukları */}
      <FactsBand
        items={[
          { value: GALLERY_FAMILIES.length, label: 'tasarım ailesi' },
          { value: THEME_LIST.length, label: 'tema' },
          { value: FEATURES.length, label: 'özellik' },
          { value: ROLES.length, label: 'rol' },
          { value: WALK_STEPS.length, label: 'yayın adımı' },
          { value: STEPS.length, label: 'kurulum adımı' },
        ]}
      />

      <Ledger />

      {/* Yayın akışı */}
      <section className="ky-sec ky-sec--sky" id="akis" aria-labelledby="karay-akis">
        <div className="ky-wrap">
          <header className="ky-sh">
            <Reveal>
              <p className="ky-eyebrow">
                02 <b>/ yayın akışı · {WALK_STEPS.length} adım</b>
              </p>
              <h2 id="karay-akis">
                Önce taslak, sonra önizleme. <em>Canlı site hiç bozulmaz.</em>
              </h2>
            </Reveal>
            <Reveal>
              <p className="ky-sec__lead">Kaydırıcıyı çekin: aynı değişikliğin ziyaretçiye ve size nasıl göründüğünü adım adım izleyin.</p>
            </Reveal>
          </header>
          <LazyPublishSlider
            steps={WALK_STEPS.map((s) => ({ chip: s.chip, title: s.title, text: s.text }))}
            oldShot={family('klasik-guven').shot}
            newShot={family('deniz-kiyisi').shot}
          />
          <p className="ky-fine ky-mono">Gerçek tema ekran görüntüleri · örnek ofis verisi · iki farklı tema ailesi eski/yeni tasarım yerine kullanılmıştır.</p>
        </div>
      </section>

      {/* Oyun alanı (beyaz etiket) */}
      <section className="ky-sec" id="oyun" aria-labelledby="karay-oyun">
        <div className="ky-wrap">
          <header className="ky-sh">
            <Reveal>
              <p className="ky-eyebrow">
                03 <b>/ beyaz etiket · oyun alanı</b>
              </p>
              <h2 id="karay-oyun">
                Siz seçin, site <em>sizin gibi görünsün.</em>
              </h2>
            </Reveal>
            <Reveal>
              <p className="ky-sec__lead">Palet, yazı tipi ve tema kurulumda bir kez seçilir; logo, header ve footer sonradan da değişir. Aşağıdaki mini site bunun küçük bir önizlemesi; sitede KARAYS değil, sizin adınız görünür.</p>
            </Reveal>
          </header>
          <LazyPlayground />
        </div>
      </section>

      {/* Yönetim paneli */}
      <section className="ky-sec ky-sec--sky ky-sec--grid" id="panel" aria-labelledby="karay-panel">
        <div className="ky-wrap ky-panelsec">
          <div>
            <Reveal>
              <p className="ky-eyebrow">
                04 <b>/ yönetim paneli</b>
              </p>
              <h2 id="karay-panel">
                Tüm ofis, <em>tek ekranda.</em>
              </h2>
              <p className="ky-sec__lead">Kurulum listesi, ilan ve talep ölçümü, son ilanlar ve gelen talepler. Telefonda da uygulama gibi çalışır.</p>
              <ul className="ky-tick">
                {PANEL_POINTS.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
              <a className="ky-btn ky-btn--pri" href="/karay#demo">
                Demo talep et <Arrow />
              </a>
            </Reveal>
          </div>
          <Reveal as="figure" className="ky-shot" i={2}>
            <div className="ky-shot__bar">
              <span className="ky-dots" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
              <span className="ky-url ky-mono">panel · dashboard</span>
            </div>
            <div className="ky-shot__img">
              <Image src={panelShot} alt={`${PLATFORM_BRAND.name} yönetim paneli dashboard ekranı: kurulum listesi, ölçüm kartları ve grafikler`} sizes="(min-width: 1000px) 56vw, 92vw" loading="lazy" />
            </div>
            <figcaption className="ky-mono">Gerçek ekran görüntüsü · örnek ofis verisi</figcaption>
          </Reveal>
        </div>
      </section>

      {/* Özellikler (paket rozetleri katalogdan) */}
      <section className="ky-sec" id="ozellikler" aria-labelledby="karay-ozellikler">
        <div className="ky-wrap">
          <header className="ky-sh">
            <Reveal>
              <p className="ky-eyebrow">
                05 <b>/ {FEATURES.length} özellik</b>
              </p>
              <h2 id="karay-ozellikler">
                Bir ofisin ihtiyacı olan her şey, <em>tek platformda.</em>
              </h2>
            </Reveal>
            <Reveal>
              <p className="ky-sec__lead">Yalnızca platformda gerçekten var olan özellikler; hepsi aynı panelden yönetilir.</p>
            </Reveal>
          </header>
          <Bento />
        </div>
      </section>

      {/* Paketler: tablo src/platform/features/catalog.ts'ten türer (plans.ts); fiyat tanımlı değil */}
      <section className="ky-sec ky-sec--sky" id="paketler" aria-labelledby="karay-paketler">
        <div className="ky-wrap">
          <header className="ky-sh">
            <Reveal>
              <p className="ky-eyebrow">
                06 <b>/ {PLAN_IDS.length} paket</b>
              </p>
              <h2 id="karay-paketler">
                {PLAN_IDS.map((p) => PLAN_NAMES[p]).join(', ')}. <em>Farkı tek tabloda.</em>
              </h2>
            </Reveal>
            <Reveal>
              <p className="ky-sec__lead">Tablo, platformun paket haklarını tanımlayan koddan üretilir; panelde açılan özellikler bununla aynıdır.</p>
            </Reveal>
          </header>
          <Reveal>
            <PlanTable />
          </Reveal>
          <div className="ky-plans__notes">
            <p>Her pakette: ofis web sitesi, ilan yönetimi ve QR kod, marka ayarları, taslak → önizleme → yayın, SEO, rol bazlı yetki ve iki adımlı doğrulama.</p>
            <p>Fiyat ve paket sınırları (kullanıcı, ilan, depolama) için bizimle iletişime geçin.</p>
          </div>
          <a className="ky-btn ky-btn--pri ky-plans__cta" href="/karay#bilgi">
            Fiyat için iletişime geçin <Arrow />
          </a>
        </div>
      </section>

      {/* Tasarım aileleri: her ailenin gerçek önizlemesinden ana sayfa görüntüsü */}
      <section className="ky-sec ky-sec--sky" id="tasarimlar" aria-labelledby="karay-tasarimlar">
        <div className="ky-wrap">
          <header className="ky-sh">
            <Reveal>
              <p className="ky-eyebrow">
                07 <b>/ {GALLERY_FAMILIES.length} tasarım ailesi</b>
              </p>
              <h2 id="karay-tasarimlar">
                Hepsi aynı altyapı, <em>her biri başka bir ofis.</em>
              </h2>
            </Reveal>
            <Reveal>
              <p className="ky-sec__lead">Ana sayfa düzeni, yazı tipi ve renk dili ailelere göre değişir. Aşağıdakiler gerçek tema ekran görüntüleridir.</p>
            </Reveal>
          </header>
        </div>
        <DesignGallery />
        <p className="ky-wrap ky-fine ky-mono">Gerçek tema ekran görüntüleri · örnek ofis verisi</p>
      </section>

      {/* Temalar: gerçek tema motoruyla çizilen önizleme */}
      <section className="ky-sec" id="temalar" aria-labelledby="karay-temalar">
        <div className="ky-wrap">
          <header className="ky-sh">
            <Reveal>
              <p className="ky-eyebrow">
                08 <b>/ {THEME_LIST.length} tema · canlı önizleme</b>
              </p>
              <h2 id="karay-temalar">
                {THEME_LIST.length} tema, <em>her biri farklı bir karakter.</em>
              </h2>
            </Reveal>
            <Reveal>
              <p className="ky-sec__lead">Temalar yalnızca renk değildir: yazı tipi, köşeler, kartlar, header, ana sayfa düzeni, düğmeler ve görsel işleme değişir. Önizleme, emlak sitelerinin kullandığı gerçek tema motoruyla çizilir.</p>
            </Reveal>
          </header>
          <ThemeStage baseConfig={parseSiteConfig({})} />
        </div>
      </section>

      {/* Tanıtım videosu: gerçek ürün, örnek verilerle (~1 dk) */}
      <section className="ky-sec ky-sec--sky" id="tanitim" aria-labelledby="karay-tanitim">
        <div className="ky-wrap">
          <header className="ky-sh">
            <Reveal>
              <p className="ky-eyebrow">
                09 <b>/ tanıtım videosu</b>
              </p>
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

      <Security />

      {/* Kurulum */}
      <section className="ky-sec ky-sec--sky" id="kurulum" aria-labelledby="karay-kurulum">
        <div className="ky-wrap">
          <header className="ky-sh">
            <Reveal>
              <p className="ky-eyebrow">
                11 <b>/ kurulum · {STEPS.length} adım</b>
              </p>
              <h2 id="karay-kurulum">
                Formdan yayına, <em>{STEPS.length} adımda.</em>
              </h2>
            </Reveal>
            <Reveal>
              <p className="ky-sec__lead">Tanışma, kurulum, önizleme ve yayın. Her adımda ne olacağı baştan bellidir.</p>
            </Reveal>
          </header>
          <SetupSteps />
        </div>
      </section>

      {/* SSS */}
      <section className="ky-sec" id="sss" aria-labelledby="karay-sss">
        <div className="ky-wrap ky-faq">
          <Reveal className="ky-faq__h">
            <p className="ky-eyebrow">
              12 <b>/ sık sorulanlar</b>
            </p>
            <h2 id="karay-sss">
              Akla gelenler, <em>açık cevaplarla.</em>
            </h2>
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
            <p className="ky-eyebrow">
              13 <b>/ bilgi al</b>
            </p>
            <h2 id="karay-iletisim">
              Ofisinizi tanıyalım, <em>siteniz hazır olsun.</em>
            </h2>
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
          <Reveal className="ky-formcard ky-pc ky-pc--chamf-bl" i={2}>
            <div className="ky-pc__in">
              <KarayLeadForm />
            </div>
          </Reveal>
        </div>
      </section>
      <LevelEffects />
    </>
  );
}
