# Test yapısı

**Son güncelleme:** 30.12.2026
**Kaynak:** `package.json` betikleri, `tests/` klasörü, `playwright.config.ts`, `.github/workflows/elvankent-ci.yml`. Dosya sayıları bu tarihteki dal durumudur.

## Özet

| Katman | Konum | Komut | Gereken ortam |
| --- | --- | --- | --- |
| Birim | `tests/unit/` | `npm run test:unit` | Node.js 20.9+; çoğu test veritabanı gerektirmez |
| Güvenlik (RLS, izolasyon, roller) | `tests/security/` | `npm run test:rls` | Yerel Supabase; servis anahtarları ve bazı testlerde `DB_URL` |
| Uçtan uca | `tests/e2e/` | `npm run test:e2e` | Çalışan uygulama + Supabase; Playwright ve Chromium |
| Derleme çıktısı | `tests/build/` | `npm run test:build` | Önce `npm run build`; veritabanı gerekmez |
| Yardımcılar | `tests/support/`, `tests/security/totp.mjs`, `tests/e2e/parts.mjs` | — | Testler tarafından içe aktarılır |

`npm test` yalnızca `test:unit` ve `test:rls` komutlarını sırayla çalıştırır; E2E ayrıdır.

## Birim testleri (`tests/unit/`)

- Çalıştırma: `npm run test:unit`. Node'un yerleşik test çalıştırıcısı kullanılır; yol takma adları `tests/unit/register-alias.mjs` ile tanımlanır.
- **Tüm depo gerekir.** Birim testlerin bir kısmı (CI iş akışı, yedek, GSAP ve hareket kuralları) uygulama klasörünün **üstündeki** dosyaları okur (`.github/workflows/*`, `.claude/skills/KAYNAKLAR.md`). Yalnız `elvankent-gayrimenkul/` kopyalanırsa bu testler `ENOENT` ile düşer.
- Dosyalar çoğunlukla kaynak kodun sözleşmesini ve yapılandırmayı denetler. Örnekler: `feature-matrix.test.mjs` (paket matrisi kodu ile bekleyen SQL tohumunu karşılaştırır), `calendar-digest.test.mjs`, `presentations.test.mjs`, `canli-sema-tespiti.test.mjs` (betik güvenliği ve yerel olmayan `DB_URL` reddi).
- `DB_URL` içeren birkaç birim testi vardır (`launch-readiness`, `security-backup`, `workflow-secrets`, `canli-sema-tespiti`, `restore-drill`, `r2-diagnose`). Bunların `DB_URL` olmadan nasıl davrandığı bu belgede doğrulanmadı.

## Kod kapsamı (yalnız birim testleri)

- Komut: `npm run test:kapsam` (dosya dosya: `npm run test:kapsam -- --dosyalar`). Node'un yerleşik ölçümü kullanılır; ek paket yoktur. Her test dosyası ayrı ölçülür, çalışan satırlar birleştirilir; aynı kodda aynı sayı çıkar (yaklaşık bir dakika). CI'da koşmaz, sınır koymaz.
- **30.12.2026 ölçümü:** birim testlerinin yüklediği 282 dosyada satırların %91,0'i çalışıyor. `src` altındaki 846 dosyanın tamamına oranı %26,4.
- **Neyi saymaz:** güvenlik ve tarayıcı testlerinin çalıştırdığı kod. Sayfa ve bileşenler (`.tsx`) Node'da çalışmadığı için birim testlerinde yüklenmez; bunları tarayıcı testleri dener. Bu yüzden iki sayı da ürünün gerçekte ne kadarının sınandığını tek başına göstermez.

| Alan | Yüklenen / toplam dosya | Yüklenen dosyalarda | Bütün kodda |
| --- | --- | --- | --- |
| `src/modules` | 134 / 163 | %88,1 | %77,1 |
| `src/platform` | 26 / 48 | %93,9 | %84,9 |
| `src/lib` | 34 / 41 | %93,0 | %83,9 |
| `src/site-factory` | 28 / 29 | %100,0 | %97,7 |
| `src/theme-engine` | 12 / 15 | %100,0 | %80,4 |
| `src/app` (sayfa ve eylemler) | 8 / 197 | %90,7 | %5,8 |
| `src/components` | 24 / 325 | %99,8 | %3,1 |

## Güvenlik testleri (`tests/security/`)

- Çalıştırma: `npm run test:rls`. Betik `.env.local` dosyasını (varsa) okur ve testleri **tek tek** (`--test-concurrency=1`) çalıştırır.
- Gerekli ortam değişkenleri (yalnız adları): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
- `DB_URL` (adı): bazı testler SQL'i doğrudan çalıştırmak için kullanır (ör. `crm-analytics.test.mjs`, `match-events.test.mjs`, `presentations.test.mjs`). Değer yalnızca yerel adres olabilir; bu testler `127.0.0.1` veya `localhost` dışını reddeder. Yerelde `DB_URL` yoksa ilgili testler atlanır; CI'da `crm-analytics.test.mjs` `DB_URL` yoksa hata verir (dosya kodu).
- `rls.test.mjs` başlığına göre testler kendi geçici organizasyonlarını (`rlstest-*`) ve kullanıcılarını (`rls-*@example.test`) oluşturup sonunda siler; mevcut verilere dokunmaz.
- `excel-aktar.test.mjs`: Excel aktarma betiğini komut satırından, çalışma anında üretilen küçük dosyalarla dener ([EXCEL_AKTARMA.md](./EXCEL_AKTARMA.md)).
- `ilan-aktar-panel.test.mjs`: panelden Excel / CSV ile ilan alma ucunu gerçek oturum ve veritabanıyla dener.
- Sahip modüllerin testleri: `match-core`, `match-events`, `presentations`, `tasks`, `task-assignment`, `task-visibility`, `task-notify-scope`, `digest`, `crm-analytics`, `activity-integrity`, `assignment-scope`, `sales-pipeline`, `search-criteria`, `subscription-entitlements`, `feature-matrix`, `tenant-hardening`, `platform-admin-mfa` ve diğerleri (tam liste için klasöre bakın).

## Derleme çıktısı testleri (`tests/build/`)

- Çalıştırma: `npm run build` ardından `npm run test:build`. CI'da `quality` işinde her derlemeden sonra koşar.
- `sayfa-agirligi.test.mjs`: karays.com, ofis ana sayfası, ilan listesi, ilan sayfası, panel özeti ve panel ilan listesinin ilk açılışta indirdiği JavaScript ve CSS'in gzip toplamını ölçer. Sınır 31.12.2026 ölçümünün yaklaşık %3 üstüdür; aşılınca hangi sayfanın kaç KB aştığı yazılır. Artış bilerek yapıldıysa sınır aynı PR'da yükseltilir. Görsel, yazı tipi, HTML ve sonradan yüklenen parçalar ölçülmez.
- `gsap-telif-ciktisi.test.mjs`, `karay-yasal-kanonik.test.mjs`: derlenmiş parçalardaki lisans bildirimleri ve yasal sayfaların adresi.

## Uçtan uca testler (`tests/e2e/`)

- Çalıştırma: `npm run test:e2e` (`playwright.config.ts`). Varsayılan adres `http://localhost:3000`; uygulamanın çalışıyor olması gerekir (`npm run dev` ya da başka bir adrese yönelik ayar).
- Ortam değişkenleri (yalnız adları):
  - `E2E_BASE_URL`: uygulama adresi (varsayılan `http://localhost:3000`)
  - `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD`: panel testlerinin giriş yaptığı hesap (nasıl oluşturulur: [SETUP.md](../SETUP.md) › D › "Uçtan uca test hazırlığı")
  - `E2E_KARAY_BASE_URL`: `KARAY_HOSTS` ile derlenmiş ikinci sunucu (dizinleme testi); tanımsızsa o test atlanır
  - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`: bazı spec'ler geçici veri için kullanır
  - `DB_URL`: bazı spec'ler (ör. `presentations.spec.ts`) için
  - `PLAYWRIGHT_CHROMIUM_PATH`: isteğe bağlı, Chromium yolu
  - `E2E_PART`: CI'da testleri üç parçaya böler (`tests/e2e/parts.mjs`); yerelde tanımsız bırakılır, bütün testler çalışır
- Projeler (`playwright.config.ts`): `desktop` (Desktop Chrome), `mobile` (Pixel 7; yalnız `visitor`, `responsive`, `acceptance`), `iphone` (iPhone 13 ekran boyutu ve dokunma, Chromium ile; gerçek Safari değildir).
- CI güvenlik kuralı: `CI=true` iken `NEXT_PUBLIC_SUPABASE_URL` yerel değilse Playwright yapılandırması başlamaz.

## CI'da veritabanı işi

`.github/workflows/elvankent-ci.yml` içindeki `database` işi sırasıyla şunları yapar (ayrıntı için dosyanın ilgili bölümü):

1. Yerel Supabase'i başlatır; migration'lar sıfırdan uygulanır.
2. Demo seed'i (`supabase/seed.sql`) ayrıca ve açık onayla uygular.
3. `scripts/rehearse-runbooks.sh` ile runbook provasını çalıştırır.
4. `supabase/pending/*.sql` dosyalarının hepsini test veritabanına uygular.
5. Birim, güvenlik ve E2E testlerini çalıştırır.
6. `npm run db:types` ile tip dosyasını (`src/types/supabase.ts`) kurulan şemayla karşılaştırır. Yeni sütun ya da işlev eklenince ya tip dosyasına yazılır ya da `scripts/db-types-disarida.json` listesine eklenir.

Bu adımlar yalnızca CI'daki geçici veritabanında çalışır; canlıya bir etkisi yoktur. Pending dosyaları canlıya bu iş üzerinden alınmaz (bkz. [VERITABANI_YAYIN_SURECI.md](./VERITABANI_YAYIN_SURECI.md)).

## Yerelde tam tur (öneri)

Tek komut: `npm run yerel:kur` veritabanını, demo verisini, test yöneticisini, taze derlemeyi ve iki sunucuyu hazırlar ([SETUP.md](../SETUP.md) › D). Elle adımlar:

1. Yerel Supabase'i başlatın (`supabase start`) ve veritabanını sıfırlayın (`supabase db reset`); demo seed'i gerekiyorsa ayrıca uygulayın.
2. `.env.local` dosyasını `.env.example` üzerinden hazırlayın (değerleri kendiniz girin; bu belgede değer yoktur).
3. `npm run test:unit`
4. `npm run test:rls`
5. `npm run test:e2e` (uygulama ayakta olmalı; önce SETUP.md › D › "Uçtan uca test hazırlığı")

Adım 1'in ayrıntıları (Supabase CLI 2.121.0, `supabase init`, `config.toml` ve TOTP ayarı, seed, `.env.local`) [SETUP.md](../SETUP.md) › D › "Yerel Supabase" bölümündedir; bu adımlar CI'daki `database` işinden türetilmiştir.

## Dikkat

- Güvenlik testleri ve runbook provası **yalnızca yerel veya test veritabanında** çalıştırılır. Canlı bağlantı bilgisi hiçbir test komutuna verilmez.
- Testler `.env.local` dosyasını okur. Bu dosyayı depoya eklemeyin.
- Bekleyen (pending) dosyalar test veritabanında uygulanmış kabul edilir; yerelde pending uygulanmamış bir veritabanında bazı E2E ve güvenlik testleri beklenen şekilde başarısız olabilir (doğrulanmadı; runbook provası temiz veritabanı ister).
