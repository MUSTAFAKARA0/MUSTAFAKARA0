# Mimari

KARAYS, emlak ofisleri için bir yazılım platformudur. Tek kod tabanı ve tek veritabanı üzerinde birden fazla emlak ofisi (kiracı) çalışır; her ofisin kendi web sitesi, yönetim paneli, kullanıcıları ve yalıtılmış verisi vardır. Yeni ofis kodla değil **veriyle** açılır: müşteri başına klasör, tema kopyası ya da kod dallanması yoktur.

Bu belge genel bakıştır. Ayrıntılar: [docs/MIMARI_KATMANLAR.md](./docs/MIMARI_KATMANLAR.md) (katmanlar, tema, site düzenleyici), [docs/MODULLER.md](./docs/MODULLER.md) (CRM modülleri), [docs/VERITABANI_YAYIN_SURECI.md](./docs/VERITABANI_YAYIN_SURECI.md) (veritabanı yayını), [docs/TESTLER.md](./docs/TESTLER.md) (testler). Panel kullanımı: [ADMIN_GUIDE.md](./ADMIN_GUIDE.md).

```
İstek ──► src/proxy.ts: alan adı → yüzey ve kiracı anahtarı
             ├─► /t/{kiracı}/…   herkese açık ofis sitesi
             ├─► /admin/…        ofis paneli (ofis oturumu)
             ├─► /platform/…     KARAYS konsolu (platform oturumu + süper admin)
             ├─► /karay/…        KARAYS tanıtım sayfası
             └─► /api/…          uç noktalar
                    │
                    ▼
          Supabase: PostgreSQL (RLS) · Auth · Storage
```

## 1. Teknoloji

| Katman | Teknoloji |
| --- | --- |
| Uygulama | Next.js 16 (App Router, Server Actions, `proxy.ts`), React 19, TypeScript |
| Arayüz | Tailwind CSS 4, Radix UI, lucide-react, sonner; hareket için GSAP |
| Veri | Supabase PostgreSQL + Row Level Security (RLS), Supabase Auth (`@supabase/ssr`), Supabase Storage |
| Doğrulama | Zod 4 (sunucuda) |
| Görsel | sharp (sunucuda işleme), tus-js-client (devam ettirilebilir yükleme) |
| Harita | Leaflet + sunucu üzerinden döşeme vekili |
| Diğer | `next/og` (paylaşım görselleri), qrcode (QR kod) |
| Test | node:test (birim, güvenlik, derleme), Playwright + axe (uçtan uca) |

Node.js 20.9 ya da üstü gerekir. Barındırma yapılandırması `vercel.json` ve `next.config.ts` içindedir.

## 2. Çok kiracılı (multi-tenant) yapı

### Alan adı → yüzey → kiracı

Karar tek yerdedir: `src/platform/tenant/host.ts`. `src/proxy.ts` bunu oturum çerezlerine dokunmadan önce çağırır.

| Yüzey | Alan adı | Ne açılır |
| --- | --- | --- |
| `karay` | `KARAY_HOSTS` listesi | Kökte tanıtım sayfası, `/platform`, `/admin` girişi |
| `shared` | `PLATFORM_ROOT_DOMAIN`, `localhost`, IP, `*.vercel.app` | Varsayılan kiracının sitesi, `/admin`, `/platform`; `KARAY_HOSTS` tanımlı değilse `/karay` |
| `tenant` | Ofislerin alan adları ve `{kısa-ad}.{PLATFORM_ROOT_DOMAIN}` | Yalnız ofis sitesi ve `/admin`; `/platform` ve `/karay` 404 |

Kiracı anahtarı: geliştirme / önizleme adresleri ve `NEXT_PUBLIC_SITE_URL` → varsayılan kiracı (`DEFAULT_TENANT_SLUG`, yoksa veritabanındaki `organizations.is_default`); platform alt alan adı → kısa ad; diğerleri → `organization_domains` tablosundaki **aktif** alan adı. Proxy istemcinin gönderdiği `x-tenant-key` başlığını her zaman ezer ve isteği `/t/{anahtar}/…` yoluna yeniden yazar; dıştan gelen `/t/*` ana sayfaya yönlendirilir (`next.config.ts`), proxy'ye ulaşırsa 404. Böylece her ofisin sayfaları önbellekte ayrı durur.

### Veri yalıtımı

1. **Veritabanı (asıl güvence):** Ofise ait tablolarda `organization_id` vardır. RLS, `user_org_ids('<izin>')` ile kullanıcının gerçek, etkin üyeliğini, rol iznini ve oturumun iki adımlı doğrulama düzeyini denetler.
2. **Tetikleyiciler ve fonksiyonlar:** kiracılar arası bağlantıyı, ofis değiştirmeyi, üyelik kurallarını, kota ve paket sınırlarını, yayın koşullarını uygular.
3. **Sunucu:** Sayfa, sunucu eylemi ve API uçları ofisi istemciden almaz; oturumun doğrulanmış üyeliğinden alır (`src/platform/auth/session.ts`). Menüde bir öğenin gizlenmesi güvenlik önlemi değildir.

## 3. Yetki modeli

Bir işlemin yapılabilmesi için birbirinden ayrı dört soru sorulur:

| Soru | Kaynak (kod) | Veritabanı |
| --- | --- | --- |
| Rolün izni var mı? | `src/platform/auth/permissions.ts` | `role_permissions` + `user_org_ids()` |
| Paket bu özelliği içeriyor mu? | `src/platform/features/catalog.ts`, `resolve.ts` | `plan_features`, ofise özel haklar, `org_feature_set()` |
| Abonelik yazmaya açık mı? | `src/modules/billing/` | `org_entitlement()` |
| Kota doldu mu? | `plans` sınırları | Kullanıcı, ilan ve depolama tetikleyicileri |

**Roller:** `owner` (Sahip), `admin` (Yönetici), `agent` (Danışman), `editor` (Editör), `viewer` (İzleyici). Yöneticinin sahipten farkı `billing.manage` iznidir; ayrıca sahip rolünü yalnız sahip atar, bir yöneticinin rolünü yalnız sahip değiştirir ve kimse kendi üyeliğini değiştiremez. Ofis üyeliğinden bağımsız **süper admin** işareti (`profiles.is_super_admin`) yalnız sunucuda `scripts/create-admin.mjs` ile verilir.

İzin listesi: `properties.read/create/update/publish/delete`, `media.manage`, `leads.read/create/update/delete`, `appointments.read/manage`, `collections.manage`, `content.manage`, `seo.manage`, `settings.manage`, `users.manage`, `analytics.read`, `audit.read`, `data.export`, `billing.manage`.

**Danışman görünürlüğü** (`crm_settings.agent_scope`): danışman yalnız kendi kayıtlarını (`own`), kendi kayıtları ile ortak havuzu (`own_pool`) ya da hepsini (`all`) görür. Yeni ofiste varsayılan `own`'dur. Kural RLS'tedir; liste, arama, eşleşme, görev ve analitik aynı kuralı paylaşır. Atamayı yalnız sahip ve yönetici değiştirir; havuz görünürlüğünde danışman atanmamış talebi üstlenebilir.

**Paket özellikleri:** `PLAN_FEATURE_MATRIX` üç paketi tanımlar (Başlangıç, Profesyonel, Kurumsal). `hasFeature` okumayı, `canUseFeature` yeni kayıt ve düzenlemeyi belirler. Paket matrisi veritabanındaki `enforce_feature_matrix` bayrağıyla devreye girer; kapalıyken `plans` tablosundaki eski özellik sütunları geçerlidir. Bilinmeyen anahtar hak vermez.

**Abonelik aşamaları** (`enforce_subscription_policy` bayrağı açıkken)**:** tam hak → ek süre → kısıtlı (yeni kayıt kapalı, görüntüleme ve dışa aktarma açık) → askıda (ziyaretçi sitesi de kapalı). Süreler `platform_settings` içindedir; veriler otomatik silinmez.

**Oturum:** `/admin` ve `/platform` ayrı girişlerdir; biriyle açılan oturum diğerinde geçmez. İki adımlı doğrulama (TOTP) kuran kişi, kodu girmeden ofis verisine erişemez. Ofis sahibi bunu sahip ve yöneticiler için zorunlu kılabilir; süper admin zorunluluğu veritabanı bayrağıyla yönetilir. Şifre değişikliği bekleyen kullanıcı yalnız Hesabım sayfasını açabilir.

## 4. Katmanlar ve klasörler

Bir dosya kendi katmanını ve alt katmanları içe aktarabilir. Sınırlar `eslint.config.mjs` ile zorunludur ve `tests/unit/boundaries.test.mjs` ile denetlenir.

| Katman | Klasörler | Sorumluluk |
| --- | --- | --- |
| Ofis paneli | `src/app/admin`, `src/components/admin`, `src/app/api/admin`, `src/app/actions/admin-*.ts` | İlan, CRM, içerik, ayarlar |
| KARAYS konsolu | `src/app/platform`, `src/components/platform`, `src/app/api/platform` | Ofisler, planlar, siteler |
| Ofis sitesi (Site Engine) | `src/app/t`, `src/components/{layout,home,property,search,content,gallery,forms,site,patterns}` | Yapılandırmayı çizer |
| Tanıtım sayfası | `src/app/karay`, `src/components/karay`, `src/modules/karay` | KARAYS sayfası ve başvuru formu |
| Site önizlemesi | `src/app/site-onizleme`, `src/site-preview` | Tasarımı gerçek bileşenlerle gösterir |
| Site düzenleyici | `src/site-editor`, `src/components/site-editor` | Taslak, yayın, geri alma; iki panelin ortak kodu |
| Tasarım kataloğu | `src/site-factory` | Site tipleri ve tasarım aileleri (yalnız veri) |
| Yapılandırma / tema | `src/site-config`, `src/theme-engine` | Şema, varsayılanlar; renk, yazı tipi, varyantlar |
| Alan servisleri | `src/modules/*` | properties, crm, presentations, media, content, billing, domains, notifications, onboarding, seo, maps, audit, export, monitoring… |
| Ortak arayüz | `src/components/{ui,panel,brand,common}` | Temel bileşenler |
| Çekirdek | `src/lib`, `src/platform`, `src/types`, `src/hooks` | Oturum, izin, paket, kiracı çözümleme, istemciler |

Diğer klasörler:

```
supabase/migrations/   temel şema (sırayla uygulanır)
supabase/pending/      runbook ile yayınlanan veritabanı değişiklikleri
supabase/ops/          her değişikliğin runbook'u ve salt okunur denetim sorguları
tests/                 unit · security · e2e · build · support
scripts/               yönetici oluşturma, yedek/geri yükleme, konum aktarımı, prova betikleri
docs/                  işletim, yayın ve modül belgeleri
```

`src/app/layout.tsx` yoktur: her yüzeyin (`t`, `admin`, `platform`, `karay`, `site-onizleme`) kendi kök düzeni ve kendi stil yükü vardır.

## 5. Veritabanı

Başlıca tablo grupları:

| Grup | Örnek tablolar |
| --- | --- |
| Kiracılık | `organizations`, `organization_domains`, `organization_members`, `role_permissions`, `organization_settings`, davet tabloları |
| Paket ve abonelik | `plans`, `plan_features`, `subscriptions`, `subscription_payment_events`, `org_billing_profiles`, `platform_settings` |
| İlan | `properties`, `property_locations`, `media_assets`, `redirects` |
| CRM | `customers`, `leads`, `appointments`, `search_criteria`, `match_events`, `collections`, `tasks`, `task_events`, `notifications`, `crm_settings` |
| Site | `site_configs`, `site_config_revisions` |
| Kayıt | `audit_logs`, `notification_deliveries` |

Öne çıkan kurallar:

- **İlan numarası** ofise özel öneklidir (ör. `ABC-2026-0001`). Yayındaki ilanın adresi değişirse eski adres yenisine yönlenir.
- **Konum gizliliği:** açık adres ve kesin koordinat ayrı tablodadır (`property_locations`) ve ziyaretçiye gönderilmez. Herkese açık nokta *tam*, *yaklaşık (~200 m)* ya da *yalnız mahalle* olarak hesaplanır. Yaklaşık noktanın kaynağı API'ye kapalı tablolardadır (`location_privacy`); ada / parsel `property_parcels` tablosunda, ziyaretçiye ve başka ofise kapalıdır. Yayındaki ilanda doluysa yalnız ilan sayfasının sunucu çizimi gösterir (`src/modules/properties/public-parcel.ts`); liste, harita, karşılaştırma, sunum ve arama motoru verisi taşımaz.
- **Denetim kaydı** tetikleyicilerle yazılır, panelden değiştirilemez; 730 günden eski kayıtları günlük görev siler.
- **Eşzamanlı düzenleme:** ilan, talep, görev ve site taslağı kayıtları sürüm ya da zaman damgasıyla korunur; eski sürümün üzerine sessizce yazılmaz.

### Veritabanı yayın yöntemi

`supabase/migrations/` yeni kurulumun temel şemasıdır. Sonraki değişiklikler `supabase/pending/` altında durur ve canlıya **kendiliğinden uygulanmaz**. Her birinin `supabase/ops/<modül>/` altında bir runbook'u vardır: `01` ön kontrol, `02` durumu kaydet, `03` uygula, `04` son kontrol, `05` geri al. Sıra: ön koşul → yazılı onay → taze yedek → yerel prova (`scripts/rehearse-runbooks.sh`, yalnız yerel adres kabul eder) → uygulama. Bir ortamda hangi değişikliğin bulunduğu, hiçbir şey yazmayan `supabase/ops/canli_sema_tespiti.sql` ile görülür.

CI, `pending` dosyalarını test veritabanına uygular; ayrıca `pending` uygulanmamış eski şemayla da bir iş çalıştırır. Yeni kod, ilgili fonksiyon ya da tablo yoksa çoğu ekranda "güncelleme uygulandığında görünür" türünden bir bilgi gösterir. Yöntemin tamamı: [docs/VERITABANI_YAYIN_SURECI.md](./docs/VERITABANI_YAYIN_SURECI.md).

## 6. Başlıca veri akışları

**Web formu → talep.** Form → `submitLead` (`src/app/actions/public.ts`): gizli tuzak alanı, en kısa doldurma süresi, Zod ve KVKK onayı → `submit_lead` (veritabanında IP özetine göre hız sınırı) → müşteri + talep, gerekirse randevu → panelde rozet → yanıttan sonra e-posta bildirimi ve `notification_deliveries` kaydı. E-posta gönderilemese de talep panelde kalır.

**Satış panosu.** Talepler ofisin aşamaları arasında taşınır (`src/modules/crm/pipeline.ts`). Kazanıldı ve Kaybedildi sabittir; kaybedilende neden istenir. Aşama geçmişi satış analitiğinin girdisidir.

**KARAYS Match.** Müşterinin arama kriterleri yayındaki ilanlarla karşılaştırılır. Kural veritabanında tek fonksiyondadır (`_crm_match_pairs`); müşteriden ilana ve ilandan müşteriye aynı kural çalışır. Yalnız kesin eşleşme olay üretir; yalnız fiyatı bütçe aralığını en çok %10 aşan ya da altında kalan ilanlar "bütçeye yakın" başlığıyla ayrı gösterilir. Müşteriye kendiliğinden mesaj gitmez.

**Akıllı Sunum.** Seçki bağlantısı `/s#<anahtar>` biçimindedir: anahtar adresin sunucuya gönderilmeyen parçasındadır, istek gövdesiyle iletilir ve veritabanında yalnız özeti tutulur. Ziyaretçi ilanları görür, beğenir ya da ilgilenmediğini bildirir, randevu ister (`/api/sunum`). `SUNUM_ZIYARETCI_ANAHTARI` tanımlı değilse sunum salt okunur açılır.

**Görev, Bugün, takvim.** Görevler müşteri, talep ya da ilana bağlanabilir. Bugün ekranı her bölümü ayrı yükler; biri hata verirse diğerleri çalışır (`src/modules/crm/today.ts`). Takvim ayrı tablo tutmaz; randevu ve görevleri birlikte okur. Panel içi bildirimler `notifications` tablosundan gelir.

**Analitik.** Ziyaretçi etkileşimi `/api/track` ile çerezsiz sayılır. Satış ve ekip sayıları veritabanı fonksiyonlarında hesaplanır; danışman listede görmediği kaydı analitikte de görmez. Talep Radar etkin arama kriterlerinden ofis içi toplu görünüm üretir; 5'ten az tekil müşteriye dayanan hücrelerde sayı gösterilmez.

**Site düzenleyici.** Ofis (`/admin/site`) ve konsol (`/platform/siteler`) aynı formları ve aynı servisi (`src/site-editor/service.ts`) kullanır:

```
form → site_configs.draft → Önizle (yalnız imzalı önizleme çereziyle) → Yayınla → site_configs.published + sürüm
                                                                              → ofis sitesi → Theme Engine → CSS değişkenleri
```

Marka, renk, menü, sayfa, SEO ve alt/üst bölüm bu akıştan geçer; her yayın geri yüklenebilir bir sürümdür. Tek taslak vardır: ofis ve konsol aynı taslağı düzenler. Taslak dışında kalıp hemen geçerli olanlar: sabit sayfa metinleri, yönlendirmeler, yetki belgesi numarası, alan adları.

**Davet.** Ofis sahibi ve ekip üyeleri e-postadaki tek kullanımlık, süreli bağlantıyla katılır; şifreyi kişi kendisi belirler. Anahtar adres parçasında (`#t=`) taşınır, veritabanında özeti durur. Ekip üyeliği, davet kabul edilince oluşur.

**İlk kurulum.** Yeni açılan ofiste ayar yetkisi olan kullanıcı `/admin/kurulum` akışına yönlenir: ofis bilgileri, tasarım, palet, önizleme, onay. Tamamlanınca tasarım ailesi, tema, renkler ve yazı tipi ofis için kilitlenir; konsoldan yeniden açılabilir.

**Özel alan adı.** Ekle → TXT kaydıyla sahiplik doğrulaması → DNS yönlendirme kontrolü → aktif (`src/modules/domains/service.ts`). Site yalnız aktif alan adında açılır. Barındırma tarafındaki alan adı kaydı uygulama tarafından yapılmaz; elle eklenir.

**Abonelik ve ödeme.** Abonelikler konsoldan elle yönetilir; dönem uzatma `subscription_payment_events` tablosuna olay olarak yazılır. Dönemi ileri alan her konsol yolu (uzatma, plan ataması, deneme bitişi) "ücretsiz / havaleyle ödendi" seçimini aynı satıra yazar; havalenin iadesi `subscription_extension_refunds` tablosundadır ve dönemi değiştirmez. Platformun ofis üzerindeki işlemlerinde işlem kaydında yapan "KARAYS"tır; gerçek kişi `audit_platform_actors` tablosundadır (yalnız konsol). **Çevrimiçi ödeme kapalıdır:** depoda gerçek bir ödeme sağlayıcısı sürücüsü yoktur, `/api/odeme/bildirim/*` 404 döner. Açılması için hem yapılandırılmış gerçek sürücü hem veritabanı bayrağı gerekir. Tasarım: [docs/BILLING_ARCHITECTURE.md](./docs/BILLING_ARCHITECTURE.md).

## 7. Medya hattı

```
Tarayıcı ─(1) yetki + kota + sınır kontrolü, "pending" kayıt, imzalı yükleme adresi
         ─(2) dosya doğrudan Storage'a (6 MB'tan büyükse TUS ile devam ettirilebilir)
         ─(3) sunucu gerçek dosya türünü doğrular, yönü düzeltir, WebP boyutlarını üretir
```

- **Boyutlar:** 320 · 640 · 960 · 1440 · 2048 · 2880 px; büyütme yapılmaz.
- **Sınırlar:** dosya başına 50 MB, en az 600×400 px, en çok 100 MP, ilan başına 50 fotoğraf. JPG, PNG, WEBP, AVIF kabul edilir; HEIC tarayıcıda dönüştürülmeye çalışılır.
- **Kovalar:** `media-originals` (özel; orijinal ve konum bilgisi burada kalır), `media` (herkese açık, üretilen boyutlar), `branding` (marka görselleri). `property-images` eski kovadır.
- **Yollar** `organizations/{ofis}/…` ile başlar ve kullanıcının dosya adını içermez.
- **Marka görselleri** sunucuda yeniden kodlanır. SVG yalnız logo, mobil logo ve site simgesinde seçilebilir; güvenlik denetiminden sonra yükleyenin tarayıcısında PNG'ye çevrilir, sunucu SVG kabul etmez.

## 8. Önbellek

Herkese açık veriler ofise özel etiketlerle önbelleğe alınır (`src/lib/cache-tags.ts`: `org:{id}`, `:properties`, `:content`, `:redirects`). Panelden yapılan değişiklik yalnız ilgili ofisin etiketlerini geçersiz kılar. İlan, blog yazısı ve bölge ayrıntı sayfaları 300 saniyelik ISR önbelleğindedir (süre dolunca eski sayfa verilir, yenisi arkada üretilir); ofis sitesinin öteki sayfaları her istekte sunucuda üretilir. Panel ve önizleme yanıtları önbelleğe alınmaz.

ISR sayfalarının ağacında (`not-found.tsx` dahil) `headers()` ve `cookies()` kullanılmamalıdır; sayfayı istek anında dinamiğe çevirir.

## 9. SEO

- Başlık, açıklama, kanonik adres, Open Graph ve paylaşım görselleri (`/og`, `/ilan/{slug}/og`).
- Yapılandırılmış veri: `RealEstateAgent` / `LocalBusiness` / `Organization`, `WebSite`, `BreadcrumbList`, `RealEstateListing`, `BlogPosting`. Uydurma puan ya da yorum eklenmez.
- Ofise özel `sitemap.xml` (demo ilanlar hariç), `robots.txt`, `manifest.webmanifest`.
- Üretim dışındaki ortamlar arama motorlarına kapalıdır (`SITE_ENV`, `src/lib/site-env.ts`); yalnız `KARAY_HOSTS` alan adlarında bu karar ayrıdır.

## 10. Zamanlanmış işler

`vercel.json` iki günlük görev tanımlar; ikisi de `CRON_SECRET` ister.

| Yol | Saat (UTC) | İş |
| --- | --- | --- |
| `/api/cron/media-cleanup` | 03:17 | 24 saatten eski yarım yüklemeleri, silme kuyruğunu ve sahipsiz dosyaları temizler; 730 günden eski denetim kayıtlarını ve 180 günden eski sunum olaylarını siler |
| `/api/cron/morning-digest` | 04:05 | Sabah özeti e-postası. **Varsayılan kapalıdır:** `MORNING_DIGEST_ENABLED=1` değilse hiçbir e-posta göndermez |

Sahipsiz dosya temizliği `MEDIA_STRAY_SWEEP=off` ile durdurulur; veritabanı geri yüklemeden önce kapatılması gerekir ([docs/BACKUP_RESTORE.md](./docs/BACKUP_RESTORE.md)). Günlük yedek, yedek izleme ve kesinti izleme GitHub Actions iş akışlarındadır.

## 11. Dış servisler

| Servis | Kullanım | Yapılandırma |
| --- | --- | --- |
| Supabase | Veritabanı, kimlik doğrulama, depolama | Zorunlu |
| Vercel | Barındırma, zamanlanmış görev; Speed Insights ve Web Analytics yalnız ziyaretçi analitik onayı verirse yüklenir | `vercel.json` |
| E-posta (Resend) | Talep bildirimi, davet, şifre sıfırlama | `EMAIL_PROVIDER`; varsayılan `none` (gönderilmez) |
| Harita | OSM, MapTiler, Stadia, Mapbox ya da özel şablon; döşemeler `/api/tiles` üzerinden gelir, anahtar tarayıcıya gitmez | `MAP_PROVIDER` |
| Hata izleme | Tek satır JSON günlük; isteğe bağlı Sentry ve webhook; kişisel veri maskelenir | `SENTRY_DSN`, `ERROR_WEBHOOK_URL` |

WhatsApp ve telefon düğmeleri yalnız bağlantıdır; WhatsApp ya da SMS gönderen bir bütünleşme yoktur. `GET /api/health` uygulama ve veritabanı erişimini bildirir. Ortam değişkenlerinin adları ve açıklamaları `.env.example` dosyasındadır.

## 12. Güvenlik özeti

- `SUPABASE_SERVICE_ROLE_KEY` yalnız sunucu modüllerinde (`server-only`), dar kapsamlı sistem işlemleri için kullanılır.
- IP adresi düz metin olarak değil, tuzlu özet olarak işlenir. Talep e-postası varsayılan olarak kişisel veri içermez.
- İçerik güvenliği politikası ve güvenlik başlıkları `next.config.ts`, alan adına bağlı başlıklar `src/proxy.ts` içindedir.
- Panel, konsol, önizleme ve sunum sayfaları `noindex` ve `no-store` ile sunulur.
- Dışa aktarma izin ister, denetim kaydına yazılır; CSV çıktısı formül enjeksiyonuna karşı korunur.
- Kişisel veri işlemleri (dışa aktarma, anonimleştirme, kalıcı silme) müşteri kartından yapılır.

## 13. Testler

| Katman | Konum | Komut |
| --- | --- | --- |
| Birim ve sözleşme | `tests/unit/` | `npm run test:unit` |
| Güvenlik (RLS, roller, yalıtım) | `tests/security/` | `npm run test:rls` (yalnız yerel ya da ayrı test veritabanı) |
| Uçtan uca | `tests/e2e/` | `npm run test:e2e` |
| Derleme çıktısı | `tests/build/` | `npm run test:build` (önce `npm run build`) |

`npm run check` tür denetimi, lint ve derlemeyi çalıştırır. CI (`elvankent-ci`) bunlara ek olarak bağımlılık ve gizli anahtar taraması, runbook ve geri yükleme provası yapar; sonuç `ci-gate` işinde toplanır.

## 14. Bilinen sınırlamalar

- Çevrimiçi ödeme ve sabah özeti kapalıdır (bkz. §6 ve §10).
- WhatsApp, SMS ve takvim eşitlemesi yoktur; bildirimler panel içi ve e-postadır.
- Depodaki başlangıç konum verisi sınırlıdır; tam veri `npm run import:locations` ile yüklenir ([docs/LOCATION_DATA.md](./docs/LOCATION_DATA.md)).
- Özel alan adının barındırmaya eklenmesi elle yapılır. `DOMAIN_PROVIDER` seçeneği eski soyutlamadan kalmıştır; bugünkü akış onu çağırmaz.
