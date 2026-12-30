# KARAYS

Emlak ofisleri için **çok kiracılı** yazılım platformu: her ofisin kendi web sitesi, ilan yönetimi, CRM'i, alan adı, markası ve yalıtılmış verisi olur. "Örnek Gayrimenkul" depodaki örnek (varsayılan) ofistir. Klasör adı tarihsel nedenlerle `elvankent-gayrimenkul` olarak kalmıştır.

- **Ziyaretçi:** gelişmiş arama ve filtreler, SEO dostu kategori ve bölge sayfaları, 4K fotoğraflardan üretilen hızlı galeri (tam ekran, yakınlaştırma, klavye/kaydırma), gizlilik korumalı harita, WhatsApp/telefon, bilgi-randevu-değerleme formları, favoriler ve karşılaştırma (üyeliksiz), paylaşım, müşteriye özel ilan seçkileri, blog, dinamik paylaşım görselleri.
- **Ofis paneli (`/admin`):** özet panel, otomatik kaydeden ilan sihirbazı, 4K fotoğraf yükleme (devam ettirilebilir), sıralama/kapak/döndürme, QR kod ve PDF broşür, CRM (talepler, müşteriler, arama kriterleri, görevler ve Bugün, satış panosu, takvim, randevular), KARAYS Match, Akıllı Sunum, Talep Radar, analitik, medya kütüphanesi, blog ve sayfalar, bölge sayfaları, SEO ve yönlendirmeler, şirket ayarları (white-label), kullanıcılar ve roller, güvenlik kayıtları, veri dışa aktarma.
- **Süper admin (`/platform`):** organizasyonlar, planlar ve abonelikler, alan adları, kullanıcılar, sistem kayıtları.

## Belgeler

| Belge | İçerik |
| --- | --- |
| [docs/YENI_YAZILIMCI.md](./docs/YENI_YAZILIMCI.md) | **İlk gün buradan başlayın:** okuma sırası, beş tuzak, ilk örnek iş |
| [docs/durum/](./docs/durum/) | Güncel proje durumu ve karar kayıtları |
| [docs/MODULLER.md](./docs/MODULLER.md) | Match, Akıllı Sunum, görevler / Bugün / takvim / sabah özeti, CRM analitik: kod, SQL, paket ve izin kapıları |
| [docs/VERITABANI_YAYIN_SURECI.md](./docs/VERITABANI_YAYIN_SURECI.md) | `migrations` ve `pending` farkı, runbook adımları, yerel prova, onay, geri alma |
| [docs/TESTLER.md](./docs/TESTLER.md) | Birim, güvenlik ve uçtan uca testlerin yapısı, komutları ve ortam değişkenleri (yalnız adları) |
| [SETUP.md](./SETUP.md) | Kurulum, V1 → V2 yükseltme, ortam değişkenleri, canlıya alma kontrol listesi |
| [ADMIN_GUIDE.md](./ADMIN_GUIDE.md) | Yönetim paneli kullanım kılavuzu |
| [ARCHITECTURE.md](./ARCHITECTURE.md) | Mimari, çok kiracılı yapı, güvenlik katmanları, medya hattı, SEO |
| [docs/DEMO_SETUP.md](./docs/DEMO_SETUP.md) | Ayrı demo/önizleme ortamı (Supabase demo projesi + Vercel Preview) ve telefon kabul testi |
| [docs/PLATFORM_VE_KIRACI.md](./docs/PLATFORM_VE_KIRACI.md) | Platform sahibi (KARAY) ↔ kiracı (emlak ofisi) ayrımı: marka, yetki, tema, veritabanı |
| [docs/TELEFON_KABUL_TESTI.md](./docs/TELEFON_KABUL_TESTI.md) | Gerçek telefonda yapılacak kısa kabul testi ve MFA (iki adımlı doğrulama) kurulumu |
| [docs/PRODUCTION_MIGRATION.md](./docs/PRODUCTION_MIGRATION.md) | Canlı veritabanı yükseltmesi: yedek, sıra, kontroller, geri dönüş |
| [docs/DEPLOYMENT_RUNBOOK.md](./docs/DEPLOYMENT_RUNBOOK.md) | 15 adımlık canlıya çıkış sırası |
| [docs/OPERATIONS.md](./docs/OPERATIONS.md) | Bildirimler, hata izleme/uptime, MFA, harita sağlayıcısı, alan adları |
| [docs/BACKUP_RESTORE.md](./docs/BACKUP_RESTORE.md) | Veritabanı + Storage yedekleme ve geri yükleme |
| [docs/LOCATION_DATA.md](./docs/LOCATION_DATA.md) | Türkiye il/ilçe/mahalle verisi: kaynak, CSV biçimi, içe aktarma |
| [docs/LEGAL_DATA_MAP.md](./docs/LEGAL_DATA_MAP.md) | Kişisel veri haritası (teknik envanter; hukuki görüş değildir) |
| [docs/GO_LIVE_CONTENT_CHECKLIST.md](./docs/GO_LIVE_CONTENT_CHECKLIST.md) | Gerçek içerik ve SEO geçiş listesi |
| [docs/UCUNCU_TARAF_VARLIKLAR.md](./docs/UCUNCU_TARAF_VARLIKLAR.md) | Üçüncü taraf varlıklar ve lisanslar: yazı tipleri, ikonlar, kütüphaneler, GSAP, görsel kaynakları |

### Belge indeksi (diğer klasörler)

`docs/` altında yukarıdaki tabloda olmayan belgeler de vardır. Güncel durum için önce `docs/durum/` okunur.

| Konum | İçerik |
| --- | --- |
| [docs/durum/](./docs/durum/) | `MASTER_STATUS.md` (tek güncel durum belgesi), karar kayıtları; `OPEN_ISSUES.md` ve `NEW_CHAT_CONTEXT.md` 23.12.2026'nın tarihî kaydıdır |
| [docs/operations/](./docs/operations/) | Operasyon kılavuzları: yedek ve geri yükleme, olay yanıtı, alan adı bağlama, müşteri karşılama ve devri |
| [docs/ui2/](./docs/ui2/) | KARAYS arayüz tasarım sistemi ve arayüz raporları |
| [docs/drafts/](./docs/drafts/) | Taslaklar; bağlayıcı değildir |
| `ops-requests/` | İş akışlarını başlatan **tek kullanımlık** istek dosyaları (denetim, geri yükleme provası); `r2-diagnose.request` artık tetik değildir. Sahip onayı olmadan düzenlenmez ve yeniden tetiklenmez |

## Hızlı başlangıç

Gereksinimler: **Node.js 22** önerilir (en az 20.9; `package.json` › `engines`; CI ve Vercel 22 kullanır) ve npm 10+. Yerel veritabanı gerektiren testler için ayrıca Docker ve Supabase CLI 2.121.0 gerekir (bkz. [SETUP.md](./SETUP.md) › "Yerel Supabase").

```bash
cp .env.example .env.local        # değerleri doldurun
npm ci                            # kilit dosyasındaki sürümleri kurar (npm install değil)
npm run dev                       # http://localhost:3000
```

Veritabanı: boş projede tek komut, `scripts/bos-kurulum.sh` (ayrıntılar, elle kurulum ve V1'den yükseltme için **SETUP.md**). İsteğe bağlı olarak `supabase/seed.sql` DEMO olarak işaretli örnek ilanları ekler. `supabase/pending/` altındaki dosyalar canlıya kendiliğinden uygulanmaz; bkz. aşağıdaki **Veritabanı değişiklikleri** bölümü.

## Modüller (özet)

Ayrıntı ve dosya listesi: [docs/MODULLER.md](./docs/MODULLER.md). Aşağıdaki modüllerin SQL'i `supabase/pending/` altındadır; bir veritabanında kurulu olup olmadıkları `supabase/ops/canli_sema_tespiti.sql` ile görülür.

| Modül | Ne yapar | Paket kapısı |
| --- | --- | --- |
| KARAYS Match | Müşteri arama kriteri ↔ yayındaki ilan eşleştirme; kesin eşleşmelerden olay ve işaretler (yeni / iletildi / ilgisiz) | `match.core` (Profesyonel, Kurumsal) |
| Akıllı Sunum | Seçkiden güvenli sunum bağlantısı; ziyaret, geri bildirim, randevu isteği; anahtar URL parçasında taşınır | `crm.collections` (Profesyonel, Kurumsal) |
| Görevler ve Bugün | Görevler, `/admin/bugun` ekranı, uygulama içi bildirimler, takvim ve isteğe bağlı sabah özeti e-postası (yalnız sayılar) | `crm.tasks`, `crm.calendar_advanced`, `notify.morning_digest` (Profesyonel, Kurumsal) |
| CRM analitik | Satış ve ekip performansı; sayılar veritabanında, çağıranın yetkisiyle hesaplanır | `analytics.conversion` (Profesyonel, Kurumsal); `analytics.agent_performance` (Kurumsal) |

Paket özelliği, abonelik durumu, rol ve kota ayrı kavramlardır. Kapıların tam listesi: `src/platform/features/catalog.ts`.

## Veritabanı değişiklikleri

- `supabase/migrations/` → temel şema; yeni kurulumda ve yükseltmede sırayla uygulanır.
- `supabase/pending/` → temel şemadan sonraki ek paketler. Kurulu bir veritabanına yalnızca `supabase/ops/<modül>/` runbook'uyla, **sahibin yazılı onayından sonra** alınır: `01_preflight` → `02_save_state` → `03_apply` → `04_postflight`; geri alma `05_rollback`.
- `supabase/schema/bugunku_sema.sql` → bütün dosyalar uygulandıktan sonraki tam şema (yalnız okunur). Boş veritabanına ilk kurulum: `scripts/bos-kurulum.sh`.
- Canlıdaki durumu görmek için `supabase/ops/canli_sema_tespiti.sql` (yalnız okur).
- Runbook provası: `DB_URL=… bash scripts/rehearse-runbooks.sh` (yalnız yerel veritabanı).

Adım adım süreç, onay, yedek ve geri alma kuralları: [docs/VERITABANI_YAYIN_SURECI.md](./docs/VERITABANI_YAYIN_SURECI.md).

## Testler (özet)

| Katman | Konum | Komut | Gereken ortam |
| --- | --- | --- | --- |
| Birim | `tests/unit/` | `npm run test:unit` | Veritabanı çoğunlukla gerekmez; **tüm depo** gerekir (bkz. [docs/TESTLER.md](./docs/TESTLER.md)) |
| Güvenlik (RLS) | `tests/security/` | `npm run test:rls` | Yerel Supabase; `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`; bazı testlerde `DB_URL` (yalnız yerel) |
| Uçtan uca | `tests/e2e/` | `npm run test:e2e` | Çalışan uygulama; `E2E_BASE_URL`, `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD` |

Ayrıntı: [docs/TESTLER.md](./docs/TESTLER.md). Değer tanımlarını `.env.example` içinde bulursunuz; bu belgede değer yoktur.

Yönetici / süper admin hesabı:

```bash
npm run create-admin -- eposta@ornek.com                                   # güçlü şifre üretir, bir kez gösterir
npm run create-admin -- eposta@ornek.com '<yerel-test-parolasi>'                 # varsayılan ofiste owner
npm run create-admin -- eposta@ornek.com '<yerel-test-parolasi>' --super-admin   # + platform yöneticisi
```

## Komutlar

| Komut | Açıklama |
| --- | --- |
| `npm run dev` | Geliştirme sunucusu |
| `npm run build` / `npm start` | Production build / sunucu |
| `npm run typecheck` / `npm run lint` | TypeScript / ESLint |
| `npm run check` | typecheck + lint + build |
| `npm test` | Birim testleri + güvenlik testleri (`test:unit`, `test:rls`: kiracı izolasyonu, roller, depolama, yetki yükseltme, MFA) |
| `npm run prelaunch [-- --production]` | Canlıya çıkış kontrolü (ortam değişkenleri, demo veri, hukuk onayı, MFA…) |
| `npm run backup:storage` / `npm run restore:storage` | Storage yedeği / geri yükleme (bkz. docs/BACKUP_RESTORE.md) |
| `npm run import:locations -- --file=… [--apply]` | İl/ilçe/mahalle CSV içe aktarma (bkz. docs/LOCATION_DATA.md) |
| `npm run test:e2e` | Playwright uçtan uca testler (ziyaretçi, yönetici, responsive) |
| `npm run create-admin -- e-posta şifre [--org=] [--role=] [--super-admin]` | Hesap oluşturur, ofise üye yapar |
| `npm run db:types` | Tip dosyasını (`src/types/supabase.ts`) yerel şemayla karşılaştırır (`DATABASE_URL`) |
| `npm run yerel:kur` / `npm run yerel:durdur` | Yerel veritabanı, demo verisi ve iki sunucu; tek komut (bkz. SETUP.md › D) |
| `npm run db:sema` | Tek parça şema dökümünü ve kurulum son kontrol listesini yeniden üretir |
| `npm run assets` | Favicon, varsayılan OG görseli ve DEMO görselleri yeniden üretir |

## Teknoloji

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind CSS 4 · Radix UI · Supabase (PostgreSQL + RLS, Auth, Storage) · Zod · sharp · tus-js-client · Leaflet · Playwright

## Lisans

Bu depo açık kaynak değildir ve kullanım izni verilmemiştir. Üçüncü taraf parçalar kendi lisansındadır: [LICENSE](../LICENSE) · [üçüncü taraf varlıklar](./docs/UCUNCU_TARAF_VARLIKLAR.md).
