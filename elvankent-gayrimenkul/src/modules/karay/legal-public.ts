import { KARAY_LEADS_OPEN } from '@/modules/karay/availability';
import { findKarayLegal, KARAY_LEGAL, KARAYS_COMPANY } from '@/modules/karay/legal';

/**
 * karays.com yasal sayfalarında ziyaretçiye GÖSTERİLEN metin. legal.ts'teki metinler tamamlanmadığından sayfaya, sayfa verisine ya da
 * istemciye verilmez. Burada yalnız kodla doğrulanabilen cümleler vardır; bilinmeyen alan yazılmaz, satırı hiç gösterilmez.
 *  - barındırma: vercel.json; ölçüm: components/common/vercel-insights.tsx (yalnız onayla)
 *  - hata kaydı: api/monitoring/client-error, modules/monitoring/report.ts (scrub)
 *  - tarayıcı kaydı ve oturum çerezleri: components/common/cookie-consent.tsx, platform/auth/session.ts
 */
export interface KarayPublicLegal {
  slug: string;
  title: string;
  status: string;
  sections: { heading: string; body: string }[];
}

const PREPARING = 'Bu metin hazırlanıyor. Tamamlandığında bu sayfada yayımlanacak.';
const PREPARING_FACTS = 'Bu metin hazırlanıyor. Aşağıda karays.com tanıtım sayfalarının bugün nasıl çalıştığı yazıyor.';

const form = KARAY_LEADS_OPEN
  ? []
  : [{ heading: 'Form', body: 'Bu sayfalarda şu anda form yok. Site sizden ad, telefon ya da e-posta istemez ve form ile kişisel veri toplamaz.' }];

const measurement = {
  heading: 'Ziyaret ölçümü',
  body: 'Vercel Web Analytics ve Vercel Speed Insights yalnızca çerez bildiriminde "Kabul et" derseniz ya da "Çerez tercihleri"nde "Analitik" seçeneğini açarsanız yüklenir. Kararınızı sayfanın altındaki "Çerez tercihleri" düğmesinden değiştirebilirsiniz.',
};

const technical = [
  ...form,
  {
    heading: 'Barındırma',
    body: 'Sayfalar Vercel Inc. (ABD) altyapısından sunulur. Bir sayfayı açtığınızda IP adresiniz ve tarayıcı bilginiz teknik olarak bu sağlayıcıya ulaşır ve Türkiye dışında işlenir.',
  },
  measurement,
  {
    heading: 'Hata kaydı',
    body: 'Sayfada beklenmeyen bir hata olursa hata iletisi, teknik izi ve sayfanın yolu kaydedilir. Bu kayıt Vercel\'de ve hata izleme hizmeti Sentry\'de tutulabilir. E-posta ve telefon biçimindeki metinler kayıttan önce maskelenir.',
  },
  { heading: 'Kapsam', body: 'Emlak ofislerinin siteleri ve "Müşteri girişi" ile açılan yönetim paneli bu açıklamanın dışındadır.' },
];

const contact = { heading: 'E-posta', body: KARAYS_COMPANY.eposta };

const FACTS: Record<string, KarayPublicLegal['sections']> = {
  kvkk: technical,
  gizlilik: technical,
  'cerez-politikasi': [
    { heading: 'Tarayıcınızda tutulan kayıt', body: 'eg:consent: çerez tercihiniz. Tarayıcınızın yerel depolamasında durur; 12 ay sonra tercihiniz yeniden sorulur.' },
    measurement,
    {
      heading: 'Müşteri girişi yapan kullanıcılar',
      body: 'Yönetim paneline giriş yapılınca oturum için sb-…-auth-token, giriş yapılan alan için eg_scope ve seçili ofis için eg_active_org çerezleri yazılır. Oturum çerezi, panel 30 gün kullanılmazsa kendiliğinden biter. Açık ya da koyu görünüm tercihi tarayıcının yerel depolamasında ky:admin-theme adıyla durur. Giriş yapmayan ziyaretçide bunlar oluşmaz.',
    },
    { heading: 'Reklam', body: 'Reklam ya da pazarlama çerezi kullanılmaz.' },
  ],
  basvuru: [{ heading: 'Kişisel verileriniz hakkında soru', body: `Bu siteyle ilgili sorunuzu ${KARAYS_COMPANY.eposta} adresine yazabilirsiniz. Bir emlak ofisinin sitesindeki verileriniz için o ofise başvurun.` }],
  kunye: [{ heading: 'Site', body: 'KARAYS, emlak ofisleri için bir yazılım platformudur. Emlak ofisi değildir; ilan sahibi değildir.' }, contact],
};

const toPublic = ({ slug, title }: { slug: string; title: string }): KarayPublicLegal => {
  const facts = FACTS[slug];
  if (slug === 'kunye' || slug === 'basvuru') return { slug, title, status: 'Bu sayfa hazırlanıyor. Eksik bilgiler tamamlandığında eklenecek.', sections: facts };
  return { slug, title, status: facts ? PREPARING_FACTS : PREPARING, sections: facts ?? [] };
};

export function findKarayPublicLegal(slug: string): KarayPublicLegal | null {
  const doc = findKarayLegal(slug);
  return doc && toPublic(doc);
}

/** Alt bilgide bağlanan sayfalar: bugün içeriği olanlar. Diğer adresler açılmaya devam eder. */
export const KARAY_LEGAL_LINKS: readonly { slug: string; title: string }[] = KARAY_LEGAL.filter((d) => d.slug in FACTS).map(({ slug, title }) => ({ slug, title }));
