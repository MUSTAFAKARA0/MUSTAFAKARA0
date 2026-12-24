import Image from 'next/image';
import { getT } from '#i18n';
import { Fingerprint, KeyRound, ScrollText, ShieldCheck } from 'lucide-react';
import { JsonLd } from '@/components/common/json-ld';
import { AnchorGlide } from '@/components/karay/anchor-glide';
import { HelperMascot } from '@/components/brand/helper-mascot';
import { tanitimIcerigi } from '@/components/karay/content';
import { DesignGallery, GALLERY_FAMILIES } from '@/components/karay/design-gallery';
import { HeroMock } from '@/components/karay/hero-mock';
import { HeroScene } from '@/components/karay/hero-scene';
import { Journey } from '@/components/karay/journey';
import { KarayKaro } from '@/components/karay/karay-karo';
import { KarayLeadForm } from '@/components/karay/karay-lead-form';
import { KarayTourVideo } from '@/components/karay/karay-tour-video';
import { MODUL_SIMGELERI } from '@/components/karay/modul-simgeleri';
import { PlanCards, PlanTable } from '@/components/karay/plan-table';
import { planPhrase } from '@/components/karay/plans';
import { temaMetinleri } from '@/components/karay/tema-metinleri';
import { ThemeStage } from '@/components/karay/theme-stage';
import { CountUp } from '@/components/motion/count-up';
import { Reveal } from '@/components/motion/reveal';
import { karayDiliAcik } from '@/i18n/karay-dil';
import { KARAY_PAKET } from '@/i18n/tr/karay/paket';
import { KARAY_TANITIM } from '@/i18n/tr/karay/tanitim';
import { ROLLER } from '@/i18n/tr/panel/roller';
import { MOTION_BOOT_SCRIPT } from '@/lib/motion/level';
import { karaySiteUrl } from '@/modules/karay/site';
import { getKarayProfile } from '@/modules/karay/profile';
import { PLAN_IDS } from '@/platform/features/catalog';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';
import { parseSiteConfig } from '@/site-config/schema';
import { THEME_LIST } from '@/theme-engine/themes';
import mobileShot from './_images/ofis-sitesi-mobil.webp';
import panelShot from './_images/panel-dashboard.webp';

/*
 * karays.com tanıtım sayfası: APEX + SIGNATURE (2027). Açık tema; KARAYS mavisi tek vurgu, lacivert ikinci ses; başlık Manrope,
 * gövde Inter. Tek büyük açılış anı (HeroScene) + kaydırmayla ilerleyen "bir talebin yolu" (Journey); diğer bölümler ortak
 * <Reveal> ile yerine oturur. "Hareketi azalt"ta ve JavaScript'siz sayfa durağan ve eksiksizdir.
 * İçerik yalnızca canlıdaki yetenekleri anlatır (components/karay/content.ts); paket bilgisi katalogdan türer (plans.ts).
 * Müşteri sayısı, istatistik, referans veya yorum yoktur; rakam şeridindeki her sayı bir dizinin uzunluğudur (KARAY-31).
 * Görseller statik import edilir: /karay/ yolu proxy'de alan adına göre korunur (P3-F1).
 */

function Arrow() {
  return (
    <svg className="ky-arr" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <path d="M4 10h12M11 5l5 5-5 5" />
    </svg>
  );
}

const SECURITY_ICONS = [ShieldCheck, KeyRound, Fingerprint, ScrollText] as const;

function SectionHead({ id, kicker, title, lead, align = 'start' }: { id: string; kicker: string; title: string; lead?: string; align?: 'start' | 'center' }) {
  return (
    <Reveal as="header" className="ky-head" tone="marketing" style={align === 'center' ? { textAlign: 'center', marginInline: 'auto' } : undefined}>
      <p className="ky-kicker">{kicker}</p>
      <h2 id={id}>{title}</h2>
      {lead && <p className="ky-head__lead">{lead}</p>}
    </Reveal>
  );
}

export default async function KarayPage() {
  const t = getT(KARAY_TANITIM);
  const tPaket = getT(KARAY_PAKET);
  const { FAQ, JOURNEY, MODULES, ROLES, rolListesi, SECURITY, STEPS, WALK_STEPS } = tanitimIcerigi(t, tPaket, getT(ROLLER));
  /** Rakam şeridi: yalnız dizi uzunlukları (uydurma istatistik yok) */
  const FACTS = [
    { value: MODULES.length, label: t('rakam.modul') },
    { value: THEME_LIST.length, label: t('rakam.tema') },
    { value: GALLERY_FAMILIES.length, label: t('rakam.aile') },
    { value: ROLES.length, label: t('rakam.rol') },
    { value: PLAN_IDS.length, label: t('rakam.paket') },
  ] as const;
  const profile = await getKarayProfile();
  const base = await karaySiteUrl();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: profile.companyName,
    description: t('kurulusAciklama'),
    url: `${base.origin}${base.path('/')}`,
    logo: `${base.origin}${PLATFORM_BRAND.icons.app}`,
    ...(profile.email ? { email: profile.email } : {}),
    ...(profile.phone ? { telephone: profile.phone } : {}),
    ...(profile.socials.length ? { sameAs: profile.socials.map((s) => s.href) } : {}),
  };
  // İngilizcesi açıkken iki sayfa da kendi dilini bildirir
  const sayfaLd = karayDiliAcik() && {
    '@context': jsonLd['@context'],
    '@type': 'WebPage',
    url: `${base.origin}${base.path(t.locale === 'en' ? '/en' : '/')}`,
    name: t('baslik', { marka: PLATFORM_BRAND.name, urun: t('urun') }),
    description: t('aciklama'),
    inLanguage: t.locale,
  };
  return (
    <>
      <JsonLd data={jsonLd} />
      {sayfaLd && <JsonLd data={sayfaLd} />}
      {/* Hareket düzeyi hidratasyondan ÖNCE yazılır (CSP script-src 'unsafe-inline'): ön-durumlar yalnız hareket serbestken uygulanır */}
      <script dangerouslySetInnerHTML={{ __html: MOTION_BOOT_SCRIPT }} />
      <AnchorGlide />

      {/* 1. Hero: mavi imza kartı (başlık + tek birincil eylem) ve ürün çizimi */}
      <section className="ky-hero" id="top" aria-labelledby="karay-hero">
        <HeroScene>
          <div className="ky-wrap ky-hero__grid">
            <div className="ky-hero__card">
              <svg className="ky-hero__plan" viewBox="0 0 600 600" preserveAspectRatio="xMaxYMax slice" aria-hidden="true" focusable="false" data-hero="draw">
                <rect x="250" y="210" width="300" height="340" />
                <line x1="250" y1="330" x2="400" y2="330" />
                <line x1="400" y1="210" x2="400" y2="430" />
                <line x1="400" y1="430" x2="550" y2="430" />
                <path d="M250 450h80v100" />
                <path d="M470 330a50 50 0 0 1-50-50" />
                <circle cx="475" cy="275" r="26" />
                <path d="M150 600V120l170-90 170 90v90" />
              </svg>
              <div className="ky-hero__copy">
                <p className="ky-hero__kicker" data-hero="kicker">
                  {t('heroUst')}
                </p>
                <h1 id="karay-hero">
                  <span data-hero="line">{t('heroSatir1')}</span> <span data-hero="line">{t('heroSatir2')}</span> <span data-hero="line">{t('heroSatir3')}</span>
                </h1>
                <p className="ky-hero__lead" data-hero="support">
                  {t('heroMetin')}
                </p>
                <div className="ky-hero__cta" data-hero="support">
                  <a className="ky-btn ky-btn--light" href="#demo">
                    {t('demoIste')} <Arrow />
                  </a>
                  <a className="ky-btn ky-btn--ghost" href="#yolculuk">
                    {t('nasilGor')}
                  </a>
                </div>
              </div>
              <KarayKaro width={120} sizes="(min-width: 1080px) 120px, 88px" loading="eager" className="ky-hero__karo" />
            </div>
            <figure className="ky-hero__stage">
              <HeroMock />
              <figcaption className="ky-note">{t('cizimNotu')}</figcaption>
            </figure>
          </div>
        </HeroScene>
      </section>

      {/* 2. Rakam şeridi: yalnız dizi uzunlukları */}
      <section className="ky-facts" aria-label={t('kisaca', { marka: PLATFORM_BRAND.name })}>
        <Reveal as="ul" className="ky-wrap ky-facts__list" each tone="marketing">
          {FACTS.map((f) => (
            <li key={f.label}>
              <b className="ky-fact-real">
                <CountUp value={f.value} />
              </b>
              <span className="ky-facts__lbl">{f.label}</span>
            </li>
          ))}
        </Reveal>
      </section>

      {/* 3. Bir talebin yolu (kaydırmaya bağlı ilerleme) */}
      <section className="ky-sec" id="yolculuk" aria-labelledby="karay-yolculuk">
        <div className="ky-wrap ky-split">
          <div className="ky-split__aside">
            <SectionHead
              id="karay-yolculuk"
              kicker={t('yolUst')}
              title={t('yolBaslik')}
              lead={t('yolMetin')}
            />
          </div>
          <Journey steps={JOURNEY.map((s) => ({ tag: s.tag, title: s.title, text: s.text, plan: s.plan ? planPhrase(s.plan, undefined, tPaket) : undefined }))} />
        </div>
      </section>

      {/* 4. Modüller */}
      <section className="ky-sec ky-sec--tint" id="ozellikler" aria-labelledby="karay-ozellikler">
        <div className="ky-wrap">
          <SectionHead id="karay-ozellikler" kicker={t('ozellikUst')} title={t('ozellikBaslik')} lead={t('ozellikMetin')} />
          <Reveal as="ul" className="ky-mods" each tone="marketing">
            {MODULES.map((m) => {
              const Icon = MODUL_SIMGELERI[m.key];
              return (
                <li key={m.key} className="ky-mod" data-wide={m.wide ? '' : undefined} data-key={m.key}>
                  <span className="ky-mod__ic" aria-hidden="true">
                    <Icon />
                  </span>
                  <h3>{m.title}</h3>
                  <p>{m.text}</p>
                  <p className="ky-mod__plan">
                    {m.plan ? planPhrase(m.plan, undefined, tPaket) : tPaket('tumPaketler')}
                    {m.more && ` · ${t('rozetEki', { ne: m.more.what, paket: planPhrase(m.more.keys, undefined, tPaket) })}`}
                  </p>
                  {m.key === 'match' && (
                    <div className="ky-mod__viz ky-mod__viz--match" aria-hidden="true">
                      <span className="ky-chip">{t('kriterOrnegi')}</span>
                      <i />
                      <span className="ky-chip ky-chip--on">{t('uygunIlanlar')}</span>
                    </div>
                  )}
                  {m.key === 'analitik' && (
                    <div className="ky-mod__viz ky-mod__viz--chart" aria-hidden="true">
                      <svg viewBox="0 0 240 70" preserveAspectRatio="none">
                        <path className="a" d="M0 58 L30 50 L60 54 L90 38 L120 42 L150 26 L180 30 L210 16 L240 12" />
                        <path className="b" d="M0 64 L30 60 L60 62 L90 54 L120 56 L150 46 L180 48 L210 40 L240 36" />
                      </svg>
                    </div>
                  )}
                </li>
              );
            })}
          </Reveal>
        </div>
      </section>

      {/* 5. Panel: gerçek ekran görüntüsü, lacivert imza bandı */}
      <section className="ky-sec ky-sec--navy" id="panel" aria-labelledby="karay-panel">
        <div className="ky-wrap ky-panelsec">
          <Reveal className="ky-panelsec__txt" tone="marketing">
            <p className="ky-kicker ky-kicker--inv">{t('panelUst')}</p>
            <h2 id="karay-panel">{t('panelBaslik')}</h2>
            <p className="ky-head__lead">{t('panelMetin')}</p>
            <ul className="ky-tick">
              <li>{t('panelMadde1')}</li>
              <li>{t('panelMadde2')}</li>
              <li>{t('panelMadde3', { roller: rolListesi })}</li>
            </ul>
          </Reveal>
          <Reveal as="div" className="ky-shot" effect="wipe" tone="marketing">
            <Image src={panelShot} alt={t('panelGorselAdi', { marka: PLATFORM_BRAND.name })} sizes="(min-width: 1000px) 56vw, 92vw" loading="lazy" />
            <p className="ky-shot__cap">{t('panelGorselNotu')}</p>
          </Reveal>
        </div>
      </section>

      {/* 6. Ofis siteleri: tasarım aileleri + canlı tema vitrini + yayın akışı */}
      <section className="ky-sec" id="siteler" aria-labelledby="karay-siteler">
        <div className="ky-wrap">
          <SectionHead
            id="karay-siteler"
            kicker={t('siteUst')}
            title={t('siteBaslik')}
            lead={t('siteMetin', { aile: GALLERY_FAMILIES.length, tema: THEME_LIST.length })}
          />
        </div>
        <div className="ky-wrap" id="tasarimlar">
          <DesignGallery />
        </div>
        <div className="ky-wrap ky-sub" id="temalar">
          <div className="ky-sub__head">
            <h3>{t('temaBaslik')}</h3>
            <p>{t('temaMetin')}</p>
          </div>
          <ThemeStage baseConfig={parseSiteConfig({})} {...(t.locale !== 'tr' && { metinler: temaMetinleri() })} />
        </div>
        <div className="ky-wrap ky-sub" id="akis">
          <div className="ky-sub__head">
            <h3>{t('akisBaslik')}</h3>
            <p>{t('akisMetin', { sayi: WALK_STEPS.length })}</p>
          </div>
          <Reveal as="ol" className="ky-walk" each tone="marketing">
            {WALK_STEPS.map((s) => (
              <li key={s.chip}>
                <span className="ky-pill" data-status={s.durum}>
                  {s.chip}
                </span>
                <h4>{s.title}</h4>
                <p>{s.text}</p>
              </li>
            ))}
          </Reveal>
          <figure className="ky-phone">
            <Image src={mobileShot} alt={t('telefonGorselAdi')} sizes="180px" loading="lazy" />
            <figcaption className="ky-note">{t('telefonGorselNotu')}</figcaption>
          </figure>
        </div>
      </section>

      {/* 7. Ürün turu videosu */}
      <section className="ky-sec ky-sec--tint" id="tanitim" aria-labelledby="karay-tanitim">
        <div className="ky-wrap ky-video">
          <SectionHead id="karay-tanitim" kicker={t('videoUst')} title={t('videoBaslik')} lead={t('videoMetin')} />
          <figure className="ky-cinema-wrap">
            <KarayTourVideo />
            <figcaption className="ky-note">{t('videoNotu')}</figcaption>
          </figure>
        </div>
      </section>

      {/* 8. Güvenlik */}
      <section className="ky-sec" id="guvenlik" aria-labelledby="karay-guvenlik">
        <div className="ky-wrap">
          <SectionHead id="karay-guvenlik" kicker={t('guvenlikUst')} title={t('guvenlikBaslik')} lead={t('guvenlikMetin')} />
          <Reveal as="ul" className="ky-secu" each tone="marketing">
            {SECURITY.map(([title, text], i) => {
              const Icon = SECURITY_ICONS[i] ?? ShieldCheck;
              return (
                <li key={title}>
                  <span className="ky-mod__ic" aria-hidden="true">
                    <Icon />
                  </span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </li>
              );
            })}
          </Reveal>
          <ul className="ky-roles" aria-label={t('rollerAdi')}>
            {ROLES.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* 9. Paketler (katalogdan) */}
      <section className="ky-sec ky-sec--tint" id="paketler" aria-labelledby="karay-paketler">
        <div className="ky-wrap">
          <SectionHead
            id="karay-paketler"
            kicker={t('paketUst')}
            title={t('paketBaslik')}
            lead={t('paketMetin')}
          />
          <PlanCards />
          <details className="ky-ptd">
            <summary>{t('karsilastir')}</summary>
            <PlanTable />
          </details>
          <p className="ky-plans__cta">
            <a className="ky-btn ky-btn--pri" href="#bilgi">
              {t('paketBilgi')} <Arrow />
            </a>
          </p>
        </div>
      </section>

      {/* 10. Kurulum (sıralı adımlar) */}
      <section className="ky-sec" id="kurulum" aria-labelledby="karay-kurulum">
        <div className="ky-wrap">
          <SectionHead id="karay-kurulum" kicker={t('kurulumUst')} title={t('kurulumBaslik', { sayi: STEPS.length })} lead={t('kurulumMetin')} />
          <Reveal as="ol" className="ky-steps" each tone="marketing">
            {STEPS.map((s, i) => (
              <li key={s.title}>
                <span className="ky-steps__n" aria-hidden="true">
                  {i + 1}
                </span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </Reveal>
        </div>
      </section>

      {/* 11. SSS */}
      <section className="ky-sec ky-sec--tint" id="sss" aria-labelledby="karay-sss">
        <div className="ky-wrap ky-faq">
          <div className="ky-faq__h">
            <SectionHead id="karay-sss" kicker={t('sssUst')} title={t('sssBaslik')} />
            <p className="ky-faq__more">
              {t('baskaSoru')} <a href="#bilgi">{t('bizeYazin')}</a>
            </p>
          </div>
          <div className="ky-faq__l">
            {FAQ.map((f) => (
              <details key={f.q}>
                <summary>{f.q}</summary>
                <p>{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 12. İletişim */}
      <section className="ky-sec ky-sec--form" id="iletisim" aria-labelledby="karay-iletisim">
        <span id="bilgi" className="sr-only" aria-hidden />
        <span id="demo" className="sr-only" aria-hidden />
        <div className="ky-wrap ky-formsec">
          <div className="ky-formsec__txt">
            <p className="ky-kicker ky-kicker--inv">{t('iletisimUst')}</p>
            <h2 id="karay-iletisim">{t('iletisimBaslik')}</h2>
            <p className="ky-head__lead">
              {t('iletisimMetin', { marka: PLATFORM_BRAND.name })}
            </p>
            {(profile.email || profile.phone || profile.address) && (
              <dl className="ky-contact">
                {profile.email && (
                  <div>
                    <dt>{t('eposta')}</dt>
                    <dd>
                      <a href={`mailto:${profile.email}`}>{profile.email}</a>
                    </dd>
                  </div>
                )}
                {profile.phone && (
                  <div>
                    <dt>{t('telefon')}</dt>
                    <dd>
                      <a href={`tel:${profile.phone.replace(/[^+0-9]/g, '')}`}>{profile.phone}</a>
                    </dd>
                  </div>
                )}
                {(profile.address || profile.city) && (
                  <div>
                    <dt>{t('adres')}</dt>
                    <dd>{[profile.address, profile.city].filter(Boolean).join(', ')}</dd>
                  </div>
                )}
              </dl>
            )}
            {/* Yardımcı maskot: bu bölümün gerçek destek kanalının (iletişim formu) görsel yüzü; dekoratif */}
            <HelperMascot width={120} sizes="(min-width: 640px) 104px, 88px" className="ky-helper" />
          </div>
          <Reveal className="ky-formcard" tone="marketing">
            <KarayLeadForm />
          </Reveal>
        </div>
      </section>
    </>
  );
}
