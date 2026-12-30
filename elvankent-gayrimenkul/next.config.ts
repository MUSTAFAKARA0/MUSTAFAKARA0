import type { NextConfig } from 'next';
import { isIndexable } from './src/lib/site-env';
import { contentSecurityPolicy } from './src/lib/csp';
import { storageImagePatterns } from './src/lib/image-remote-patterns';
import { storageUrlFor } from './src/lib/supabase-origins';
import { karayHostConfigFromEnv } from './src/platform/tenant/host';
import { STATIC_ASSET_PATHS, hstsStaticHeaderRules } from './src/platform/tenant/hsts';
import { karayHostsBuildWarning, robotsStaticHeaderRules } from './src/platform/tenant/robots-tag';
import { gsapTelifKancasi } from './scripts/gsap-telif-bildirimi';

/** Değişken değeri (baştaki/sondaki boşluk ve satır sonları atılır) */
function envValue(name: string): string {
  return (process.env[name] ?? '').trim();
}

/** Adres değişkenini okur; geçersizse hangi değişken olduğunu açıkça söyler */
function envUrl(name: string): URL | null {
  const raw = envValue(name);
  if (!raw) return null;
  try {
    return new URL(raw);
  } catch {
    const preview = raw.length > 30 ? `${raw.slice(0, 30)}…` : raw;
    throw new Error(
      `Ortam değişkeni ${name} geçerli bir adres değil (şu an: "${preview}"). ` +
        'Değer https:// ile başlamalıdır; değişkenin adını değer kutusuna yazmayın.',
    );
  }
}

/**
 * Vercel'de derleme başlamadan yaygın kurulum hatalarını tek seferde ve açıkça bildirir
 * (eksik değer, değer kutusuna değişken adının yazılması, anon ve service_role
 * anahtarlarının karıştırılması). Gizli değerlerin kendisi yazdırılmaz.
 */
function checkDeploymentEnv(): void {
  if (process.env.VERCEL !== '1') return;
  const problems: string[] = [];
  const looksLikeName = (v: string) => /^[A-Z][A-Z0-9_]+$/.test(v);
  const required = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY', 'NEXT_PUBLIC_SITE_URL', 'IP_HASH_SALT', 'CRON_SECRET'];
  for (const name of required) {
    const v = envValue(name);
    if (!v) problems.push(`${name} tanımlı değil veya boş.`);
    else if (looksLikeName(v)) problems.push(`${name}: değer kutusuna bir değişken adı yazılmış ("${v}"). Gerçek değeri yazın.`);
  }
  for (const name of ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SITE_URL']) {
    const v = envValue(name);
    if (v && !looksLikeName(v) && !/^https?:\/\/[^\s/]+/.test(v)) problems.push(`${name} https:// ile başlayan bir adres olmalı.`);
  }
  const anon = envValue('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const service = envValue('SUPABASE_SERVICE_ROLE_KEY');
  if (anon && service && anon === service) problems.push('SUPABASE_SERVICE_ROLE_KEY, anon anahtarıyla aynı. Supabase\'deki service_role (secret) anahtarını girin.');
  if (anon.startsWith('sb_secret_')) problems.push('NEXT_PUBLIC_SUPABASE_ANON_KEY alanına gizli (sb_secret_) anahtar girilmiş. Buraya anon / publishable anahtar yazılır.');
  if (service.startsWith('sb_publishable_')) problems.push('SUPABASE_SERVICE_ROLE_KEY alanına herkese açık (sb_publishable_) anahtar girilmiş. Buraya gizli (sb_secret_) anahtar yazılır.');
  const signing = envValue('APP_SIGNING_SECRET');
  if (signing && signing.length < 32) problems.push('APP_SIGNING_SECRET en az 32 karakter olmalı (openssl rand -hex 32) ya da hiç tanımlanmamalı.');
  if (problems.length) {
    throw new Error(`Ortam değişkenlerinde ${problems.length} sorun var:\n  - ${problems.join('\n  - ')}\n`);
  }
}

checkDeploymentEnv();
const supabaseUrl = envUrl('NEXT_PUBLIC_SUPABASE_URL');
const storageUrl = envUrl('NEXT_PUBLIC_SUPABASE_STORAGE_URL');

// Yalnızca kendi Supabase adreslerimizin public Storage yolu (SEC-06; başka projeler reddedilir)
const remotePatterns = storageImagePatterns([supabaseUrl, storageUrl]);

// Tarayıcının bağlandığı adresler: ana adres ve depolama adresi (açık değişken yoksa env.ts'deki kuralla
// türetilir; büyük yüklemeler PROJE.storage.supabase.co'ya gider)
const storageOrigin = storageUrl?.origin ?? (supabaseUrl ? new URL(storageUrlFor(supabaseUrl.origin)).origin : undefined);
const supabaseOrigins = [supabaseUrl?.origin, storageOrigin].filter((o): o is string => Boolean(o));

// src/lib/csp.ts. D-15 (1) kararı (24.11.2026): joker (*.supabase.co) kapalı; yalnız kendi ana ve depolama adreslerimiz.
const csp = contentSecurityPolicy({ supabaseOrigins, supabaseWildcard: false, development: process.env.NODE_ENV === 'development' });

const securityHeaders = [
  { key: 'Content-Security-Policy', value: csp },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  // Strict-Transport-Security burada YOK: alan adına göre değişir (D-15/PF-10). src/proxy.ts her yanıta
  // hstsForHost ile ekler; proxy'nin atladığı yollar için aşağıdaki STATIC_ASSET_PATHS kuralları.
];

// Proxy'nin atladığı statik yollar (STATIC_ASSET_PATHS) için aynı alan adı kararı
const hstsStaticRules = hstsStaticHeaderRules(STATIC_ASSET_PATHS, karayHostConfigFromEnv(process.env));

// Derleme uyarısı (yalnız `next build`): KARAY_HOSTS derlemede yoksa KARAY sayfası noindex derlenir
if (process.env.NEXT_PHASE === 'phase-production-build' || process.argv.includes('build')) {
  const warning = karayHostsBuildWarning(process.env, isIndexable());
  if (warning) console.warn(warning);
}

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: {
    formats: ['image/avif', 'image/webp'],
    qualities: [60, 75, 85],
    // srcset genişlikleri sunucuda üretilen varyantlarla (320…2880) hizalıdır
    deviceSizes: [640, 960, 1440, 2048, 2880],
    imageSizes: [160, 320, 480],
    remotePatterns,
    // Proxy'nin alan adına göre koruduğu yollar (/karay, /platform…) burada yer almaz: iyileştirici yerel
    // görseli Host'suz bir iç istekle okur ve o istek bu yollarda 404 alır (P3-F1). KARAY sayfası
    // görselleri statik import eder (/_next/static/media; Next bu yolu kendisi ekler).
    localPatterns: [{ pathname: '/demo/**' }, { pathname: '/og-default.png' }, { pathname: '/placeholder-property.svg' }],
    // Yerel Supabase ile geliştirme/test için (canlıda kapalı kalmalı)
    dangerouslyAllowLocalIP: process.env.NEXT_IMAGE_ALLOW_LOCAL_IP === '1',
  },
  // OG görselleri için fontlar sunucu paketine dahil edilir
  outputFileTracingIncludes: {
    '/t/*/og': ['./assets/fonts/**/*'],
    '/t/*/ilan/*/og': ['./assets/fonts/**/*'],
  },
  compiler: {
    // GSAP telif / lisans bildirimleri: küçültücü kaynak dosyalardaki `/*! … */` başlıklarını siler ve bunu kapatacak
    // bir ayar sunmaz. Derleme bitince (tür denetimi ve statik sayfa üretiminden önce) GSAP kodu taşıyan parçalara
    // özgün başlıklar node_modules'taki kaynaktan aynen geri konur (scripts/gsap-telif-bildirimi.ts).
    // Karar yalnız derleme çıktısına (pakete gerçekten giren GSAP koduna) dayanır. Gerçek eksiklikte (başlık okunamadı/
    // eklenemedi, çıktıda listedeki bileşenlerle tanınmayan ya da izi değişmiş GSAP kodu) HATA ATAR: Next
    // (build/after-production-compile.js) hatayı yeniden fırlatır ve `next build` sıfır dışı çıkışla biter; bildirimsiz
    // GSAP kodu yayına çıkmaz. İleti sorunlu dosya/bileşeni adlandırır. Yalnız üretim derlemesinde çalışır (`next dev` değil).
    runAfterProductionCompile: async ({ projectDir, distDir }) => {
      console.log(`  ${gsapTelifKancasi({ projectDir, distDir })}`);
    },
  },
  // Immutable statik varlık düzeni KAPALI (Next 16.3+ resmî kullanıcı vazgeçme ayarı; nextjs.org/docs/app/api-reference/
  // config/next-config-js/supportsImmutableAssets). Neden: Vercel bağdaştırıcısı bu düzeni varsayılan olarak açar; o zaman
  // parçalar dağıtımlar arası PAYLAŞILAN /_next/static/immutable/* ad alanına, Turbopack'in derleme sırasında hesapladığı
  // içerik özetiyle (immutable-static-hashes.json; dosya adı bu özetin ilk 13 karakteri) yüklenir. Yukarıdaki telif kancası
  // dosyayı özet hesaplandıktan SONRA değiştirdiği için ad ve özet başlıksız içeriği gösterir; Vercel'de bu adlarda başlıksız
  // dosyanın sunulduğu gözlendi: GSAP başlıkları yayına ulaşmıyor. Kapalıyken parçalar dağıtıma özel /_next/static/chunks/*
  // altında (skew protection açıksa `?dpl=<dağıtım>` ile) sunulur ve kancanın yazdığı baytlar gider.
  // Öncelik mekanizması: gerçek Vercel bağdaştırıcısı (@vercel/next) yalnız experimental.supportsImmutableAssets değerini
  // yazar, üst düzey değeri görmez ve kullanıcı vazgeçmesine "uyma" mantığı da yoktur. Üst düzey false'u koruyan Next'in
  // kendi finalizeConfig önceliğidir (node_modules/next/dist/server/config.js: `config.supportsImmutableAssets ??
  // config.experimental.supportsImmutableAssets`; üst düzey değer tanımlıysa experimental değeri onu ezmez).
  // RİSK: ileride bağdaştırıcı üst düzey alanı yazmaya başlarsa bu ayar sessizce ezilir; bunu yalnız GERÇEK yayından
  // indirilen istemci dosyalarında telif başlığı kontrolü yakalar (CI'daki Vercel düzeni adımı bağdaştırıcıyı taklit eder).
  // Doğrulama: CI "Vercel düzeni" adımı (tests/build/vercel-duzeni-adaptoru.mjs, Vercel'in modifyConfig mantığı).
  supportsImmutableAssets: false,
  experimental: {
    // `next dev` AGENTS.md'ye yükseltme yönergesi eklemesin; sürüm yükseltme kararı depoda verilir
    agentUpgrade: false,
    optimizePackageImports: ['lucide-react'],
    // Yüzey başına ayrı kök layout (kiracı sitesi, ofis paneli, KARAY platformu, KARAY sayfası)
    // olduğundan hiçbir rotayla eşleşmeyen adreslerin 404'ü app/global-not-found.tsx'tir.
    globalNotFound: true,
  },
  async headers() {
    // Production dışındaki ortamlar (demo, önizleme, yerel) dizine eklenmez; TEK istisna KARAY_HOSTS alan adlarıdır.
    // Bu karar host'a bağlıdır: proxy'nin işlediği yollarda başlığı YALNIZ proxy verir (src/proxy.ts, robotsTagForHost;
    // yapılandırma başlığı istek adresini görür, proxy'nin /karay'a yeniden yazdığı yolu görmez ve proxy onu silemez).
    // Burada yalnız proxy'nin atladığı statik dosya yolları kalır (KARAY alan adı `missing` host koşuluyla hariç).
    const robots = isIndexable() ? [] : [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }];
    // Site önizlemeleri (KARAY sihirbazı, ofis tasarım önizlemesi) yalnızca kendi panellerinde çerçeve içinde açılır:
    // aynı köken dışında çerçevelenemez (yalnızca bu yolda 'none' → 'self')
    const previewHeaders = securityHeaders.map((h) =>
      h.key === 'Content-Security-Policy' ? { ...h, value: csp.replace("frame-ancestors 'none'", "frame-ancestors 'self'") } : h.key === 'X-Frame-Options' ? { ...h, value: 'SAMEORIGIN' } : h,
    );
    return [
      { source: '/:path*', headers: securityHeaders },
      ...hstsStaticRules,
      { source: '/site-onizleme', headers: previewHeaders },
      // Ofis tasarım önizlemesi: yalnızca ofis panelinin kendi sayfasında (aynı köken) çerçevelenir
      { source: '/site-onizleme/ofis', headers: previewHeaders },
      ...(robots.length ? robotsStaticHeaderRules(STATIC_ASSET_PATHS, karayHostConfigFromEnv(process.env)) : []),
    ];
  },
  async redirects() {
    // Kalıcı (308) yönlendirmeler: eski site ve V1 adresleri.
    // İlan/sayfa bazlı dinamik yönlendirmeler veritabanındaki `redirects` tablosundadır.
    return [
      // Kiracı sayfalarının iç adresi (/t/{anahtar}/…) dış adres değildir: bulunulan sitenin ana sayfasına gider. Yönlendirmeler
      // proxy'den ÖNCE ve yalnız gelen adrese bakar (Next "Execution order"); proxy'nin /t/… yeniden yazmasına uygulanmaz.
      { source: '/t/:path*', destination: '/', permanent: false },
      { source: '/index.html', destination: '/', permanent: true },
      { source: '/index.php', destination: '/', permanent: true },
      { source: '/iletisim.html', destination: '/iletisim', permanent: true },
      { source: '/hakkimizda.html', destination: '/hakkimizda', permanent: true },
      // V1 → V2: "işyeri" kategorisi "ticari" oldu
      { source: '/isyeri', destination: '/ticari', permanent: true },
      { source: '/satilik-isyeri', destination: '/satilik-ticari', permanent: true },
      { source: '/kiralik-isyeri', destination: '/kiralik-ticari', permanent: true },
      // V1 yönetim paneli adresleri
      { source: '/admin/ilan-ekle', destination: '/admin/ilanlar/yeni', permanent: true },
      { source: '/admin/ilan/:id', destination: '/admin/ilanlar/:id', permanent: true },
      { source: '/admin/mesajlar', destination: '/admin/talepler', permanent: true },
    ];
  },
};

export default nextConfig;
