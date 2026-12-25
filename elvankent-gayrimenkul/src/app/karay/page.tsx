import Image from 'next/image';
import { Fingerprint, KeyRound, ScrollText, ShieldCheck } from 'lucide-react';
import { JsonLd } from '@/components/common/json-ld';
import { AnchorGlide } from '@/components/karay/anchor-glide';
import { HelperMascot } from '@/components/brand/helper-mascot';
import { FAQ, JOURNEY, MODULES, ROLES, SECURITY, STEPS, WALK_STEPS } from '@/components/karay/content';
import { DesignGallery, GALLERY_FAMILIES } from '@/components/karay/design-gallery';
import { HeroMock } from '@/components/karay/hero-mock';
import { HeroScene } from '@/components/karay/hero-scene';
import { Journey } from '@/components/karay/journey';
import { KarayKaro } from '@/components/karay/karay-karo';
import { KarayLeadForm } from '@/components/karay/karay-lead-form';
import { KarayTourVideo } from '@/components/karay/karay-tour-video';
import { Soon } from '@/components/karay/soon';
import { PlanCards, PlanTable } from '@/components/karay/plan-table';
import { planPhrase } from '@/components/karay/plans';
import { ThemeStage } from '@/components/karay/theme-stage';
import { CountUp } from '@/components/motion/count-up';
import { Reveal } from '@/components/motion/reveal';
import { MOTION_BOOT_SCRIPT } from '@/lib/motion/level';
import { karaySiteUrl } from '@/modules/karay/site';
import { KARAY_LEADS_OPEN } from '@/modules/karay/availability';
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

/** Rakam şeridi: yalnız dizi uzunlukları (uydurma istatistik yok) */
const FACTS = [
  { value: MODULES.length, label: 'modül, tek panelde' },
  { value: THEME_LIST.length, label: 'site teması' },
  { value: GALLERY_FAMILIES.length, label: 'tasarım ailesi' },
  { value: ROLES.length, label: 'ekip rolü' },
  { value: PLAN_IDS.length, label: 'paket' },
] as const;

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
  const profile = await getKarayProfile();
  const base = await karaySiteUrl();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: profile.companyName,
    description: 'Gayrimenkul teknolojileri ve SaaS platformu',
    url: `${base.origin}${base.path('/')}`,
    logo: `${base.origin}${PLATFORM_BRAND.icons.app}`,
    // Başvuru kapalıyken arama motoruna iletişim kanalı bildirilmez
    ...(KARAY_LEADS_OPEN && profile.email ? { email: profile.email } : {}),
    ...(KARAY_LEADS_OPEN && profile.phone ? { telephone: profile.phone } : {}),
    ...(profile.socials.length ? { sameAs: profile.socials.map((s) => s.href) } : {}),
  };
  return (
    <>
      <JsonLd data={jsonLd} />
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
                  Emlak ofisleri için yazılım altyapısı
                </p>
                <h1 id="karay-hero">
                  <span data-hero="line">Talepten satışa,</span> <span data-hero="line">ofisinizin bütün işi</span> <span data-hero="line">tek panelde.</span>
                </h1>
                <p className="ky-hero__lead" data-hero="support">
                  Müşteri takibi, satış aşamaları, görevler, ilan eşleştirme ve kendi markanızla bir web sitesi. Bir talebi ilk mesajdan sunuma ve randevuya kadar aynı yerden yürütürsünüz.
                </p>
                <div className="ky-hero__cta" data-hero="support">
                  {KARAY_LEADS_OPEN ? (
                    <a className="ky-btn ky-btn--light" href="#demo">
                      Demo iste <Arrow />
                    </a>
                  ) : (
                    <Soon what="Demo" className="ky-soon--hero" />
                  )}
                  <a className="ky-btn ky-btn--ghost" href="#yolculuk">
                    Nasıl çalıştığını gör
                  </a>
                </div>
              </div>
              <KarayKaro width={120} sizes="(min-width: 1080px) 120px, 88px" loading="eager" className="ky-hero__karo" />
            </div>
            <figure className="ky-hero__stage">
              <HeroMock />
              <figcaption className="ky-note">Örnek arayüz çizimi; ad ve sayılar örnektir.</figcaption>
            </figure>
          </div>
        </HeroScene>
      </section>

      {/* 2. Rakam şeridi: yalnız dizi uzunlukları */}
      <section className="ky-facts" aria-label={`${PLATFORM_BRAND.name} kısaca`}>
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
              kicker="Nasıl çalışır"
              title="Bir talep, tek bir yerde sonuçlanır."
              lead="Sitenizden gelen mesaj kaybolmaz: kritere dönüşür, uyan ilanla buluşur, müşteriye sunulur ve takvimde takip edilir. Her adım aynı panelde."
            />
          </div>
          <Journey steps={JOURNEY.map((s) => ({ tag: s.tag, title: s.title, text: s.text, plan: s.plan ? planPhrase(s.plan) : undefined }))} />
        </div>
      </section>

      {/* 4. Modüller */}
      <section className="ky-sec ky-sec--tint" id="ozellikler" aria-labelledby="karay-ozellikler">
        <div className="ky-wrap">
          <SectionHead id="karay-ozellikler" kicker="Özellikler" title="Ofisin her gün kullandığı araçlar, bir arada." lead="Yalnızca platformda bugün çalışan özellikler. Rozet, özelliğin hangi pakette olduğunu gösterir." />
          <Reveal as="ul" className="ky-mods" each tone="marketing">
            {MODULES.map((m) => {
              const Icon = m.icon;
              return (
                <li key={m.key} className="ky-mod" data-wide={m.wide ? '' : undefined} data-key={m.key}>
                  <span className="ky-mod__ic" aria-hidden="true">
                    <Icon />
                  </span>
                  <h3>{m.title}</h3>
                  <p>{m.text}</p>
                  <p className="ky-mod__plan">
                    {m.plan ? planPhrase(m.plan) : 'Tüm paketler'}
                    {m.more && ` · ${m.more.what}: ${planPhrase(m.more.keys)}`}
                  </p>
                  {m.key === 'match' && (
                    <div className="ky-mod__viz ky-mod__viz--match" aria-hidden="true">
                      <span className="ky-chip">Kriter: 3+1 · bütçe · bölge</span>
                      <i />
                      <span className="ky-chip ky-chip--on">Yayındaki uygun ilanlar</span>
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
            <p className="ky-kicker ky-kicker--inv">Yönetim paneli</p>
            <h2 id="karay-panel">Ofisinizin rengiyle, ofisinizin adıyla.</h2>
            <p className="ky-head__lead">Panelde KARAYS değil sizin markanız görünür: menü, düğmeler ve grafikler ofisinizin rengini alır. Telefonda da aynı panel çalışır.</p>
            <ul className="ky-tick">
              <li>Girişte Bugün ekranı: günün görevleri ve randevuları</li>
              <li>Talepler, müşteriler, ilanlar ve eşleşmeler aynı menüde</li>
              <li>Her kişi kendi rolüyle: {ROLES.map((r) => r.toLocaleLowerCase('tr')).join(', ')}</li>
            </ul>
          </Reveal>
          <Reveal as="div" className="ky-shot" effect="wipe" tone="marketing">
            <Image src={panelShot} alt={`${PLATFORM_BRAND.name} yönetim paneli: ölçüm kartları, 30 günlük grafikler ve site kurulum adımları`} sizes="(min-width: 1000px) 56vw, 92vw" loading="lazy" />
            <p className="ky-shot__cap">Gerçek ekran görüntüsü · örnek ofis verisi</p>
          </Reveal>
        </div>
      </section>

      {/* 6. Ofis siteleri: tasarım aileleri + canlı tema vitrini + yayın akışı */}
      <section className="ky-sec" id="siteler" aria-labelledby="karay-siteler">
        <div className="ky-wrap">
          <SectionHead
            id="karay-siteler"
            kicker="Ofis siteleri"
            title="Her ofise kendi sitesi, aynı sağlam altyapı."
            lead={`${GALLERY_FAMILIES.length} tasarım ailesi ve ${THEME_LIST.length} tema: ana sayfa düzeni, yazı tipi, kartlar ve renk dili değişir. Görseller tasarım ailelerinin gerçek önizlemeleridir, içerik örnektir.`}
          />
        </div>
        <div className="ky-wrap" id="tasarimlar">
          <DesignGallery />
        </div>
        <div className="ky-wrap ky-sub" id="temalar">
          <div className="ky-sub__head">
            <h3>Temaları canlı deneyin</h3>
            <p>Önizleme, ofis sitelerinin kullandığı gerçek tema motoruyla çizilir; örnek marka adı gerçek bir müşteri değildir.</p>
          </div>
          <ThemeStage baseConfig={parseSiteConfig({})} />
        </div>
        <div className="ky-wrap ky-sub" id="akis">
          <div className="ky-sub__head">
            <h3>Önce taslak, sonra yayın. Canlı site hiç bozulmaz.</h3>
            <p>Logo, metin, menü ya da SEO: her değişiklik aynı {WALK_STEPS.length} adımdan geçer.</p>
          </div>
          <Reveal as="ol" className="ky-walk" each tone="marketing">
            {WALK_STEPS.map((s) => (
              <li key={s.chip}>
                <span className="ky-pill" data-status={s.chip}>
                  {s.chip}
                </span>
                <h4>{s.title}</h4>
                <p>{s.text}</p>
              </li>
            ))}
          </Reveal>
          <figure className="ky-phone">
            <Image src={mobileShot} alt="Örnek ofis sitesinin telefondaki hali" sizes="180px" loading="lazy" />
            <figcaption className="ky-note">Telefonda örnek ofis sitesi · gerçek ekran görüntüsü</figcaption>
          </figure>
        </div>
      </section>

      {/* 7. Ürün turu videosu */}
      <section className="ky-sec ky-sec--tint" id="tanitim" aria-labelledby="karay-tanitim">
        <div className="ky-wrap ky-video">
          <SectionHead id="karay-tanitim" kicker="Ürün turu" title="KARAYS'ı 2 dakikada görün" lead="Bir müşteri mesajının talepten sunuma, randevudan satış takibine uzanan yolu. Türkçe seslendirme ve altyazı var." />
          <figure className="ky-cinema-wrap">
            <KarayTourVideo />
            <figcaption className="ky-note">Ürün turu · yaklaşık 2 dakika · örnek ofis verisi</figcaption>
          </figure>
        </div>
      </section>

      {/* 8. Güvenlik */}
      <section className="ky-sec" id="guvenlik" aria-labelledby="karay-guvenlik">
        <div className="ky-wrap">
          <SectionHead id="karay-guvenlik" kicker="Güvenlik" title="Her ofisin verisi yalnız kendisinin." lead="Yalıtım veritabanı düzeyindedir; yetki her işlemde sunucuda denetlenir." />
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
          <ul className="ky-roles" aria-label="Rol bazlı yetki rolleri">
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
            kicker="Paketler"
            title="Ofis büyüdükçe paket de büyür."
            lead={
              KARAY_LEADS_OPEN
                ? 'Her paket bir öncekini kapsar. Fiyat ve paket sınırları (kullanıcı, ilan, depolama) için ofisinizin ihtiyaçlarına göre bilgi veriyoruz.'
                : 'Her paket bir öncekini kapsar. Karşılaştırma bilgi içindir; paketler henüz satışta değil.'
            }
          />
          <PlanCards />
          <details className="ky-ptd">
            <summary>Tüm özellikleri karşılaştır</summary>
            <PlanTable />
          </details>
          {KARAY_LEADS_OPEN && (
            <p className="ky-plans__cta">
              <a className="ky-btn ky-btn--pri" href="#bilgi">
                Paketler için bilgi al <Arrow />
              </a>
            </p>
          )}
        </div>
      </section>

      {/* 10. Kurulum (sıralı adımlar) */}
      <section className="ky-sec" id="kurulum" aria-labelledby="karay-kurulum">
        <div className="ky-wrap">
          <SectionHead id="karay-kurulum" kicker="Kurulum" title={`${KARAY_LEADS_OPEN ? 'Formdan' : 'Hazırlıktan'} yayına, ${STEPS.length} adımda.`} lead="Her adımda ne olacağı baştan bellidir." />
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
            <SectionHead id="karay-sss" kicker="Sık sorulanlar" title="Akla gelenler, açık cevaplarla." />
            {KARAY_LEADS_OPEN && (
              <p className="ky-faq__more">
                Başka bir sorunuz mu var? <a href="#bilgi">Bize yazın</a>
              </p>
            )}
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

      {/* 12. İletişim formu; başvuru kapalıyken yerinde "Yakında" (eski #demo / #bilgi bağlantıları yine buraya iner) */}
      <section className="ky-sec ky-sec--form" id="iletisim" aria-labelledby="karay-iletisim">
        <span id="bilgi" className="sr-only" aria-hidden />
        <span id="demo" className="sr-only" aria-hidden />
        <div className="ky-wrap ky-formsec" data-soon={KARAY_LEADS_OPEN ? undefined : ''}>
          <div className="ky-formsec__txt">
            <p className="ky-kicker ky-kicker--inv">{KARAY_LEADS_OPEN ? 'Bilgi al' : 'Yakında'}</p>
            <h2 id="karay-iletisim">{KARAY_LEADS_OPEN ? 'Ofisinizi tanıyalım, sitenizi birlikte kuralım.' : `${PLATFORM_BRAND.name} yakında.`}</h2>
            <p className="ky-head__lead">
              {KARAY_LEADS_OPEN
                ? `Formu doldurun; ofisinizi, ilan sayınızı ve ihtiyaçlarınızı konuşalım. Talebiniz yalnızca ${PLATFORM_BRAND.name} ekibine iletilir; herhangi bir emlak ofisiyle paylaşılmaz.`
                : 'Şu anda bilgi ve demo başvurusu almıyoruz. Ürünü bu sayfadaki video ve tema önizlemeleriyle inceleyebilirsiniz.'}
            </p>
            {KARAY_LEADS_OPEN && (profile.email || profile.phone || profile.address) && (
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
            {/* Yardımcı maskot: bu bölümün gerçek destek kanalının (iletişim formu; kapalıyken "Yakında") görsel yüzü; dekoratif */}
            <HelperMascot width={120} sizes="(min-width: 640px) 104px, 88px" className="ky-helper" />
          </div>
          {KARAY_LEADS_OPEN && (
            <Reveal className="ky-formcard" tone="marketing">
              <KarayLeadForm />
            </Reveal>
          )}
        </div>
      </section>
    </>
  );
}
