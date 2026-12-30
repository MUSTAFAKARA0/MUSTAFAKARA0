# Kurulum ve Canlıya Alma (V2)

Bu belge; mevcut V1 sitesini V2'ye yükseltmeyi, sıfırdan kurulumu ve yerel geliştirmeyi adım adım anlatır. Mimari ayrıntılar için [ARCHITECTURE.md](./ARCHITECTURE.md), panel kullanımı için [ADMIN_GUIDE.md](./ADMIN_GUIDE.md).

> **Önemli:** Veritabanı değişiklikleri geri alınması zor işlemlerdir. Aşağıdaki adımlara başlamadan önce **mutlaka yedek alın** (`pg_dump`; planınız sağlıyorsa Supabase Dashboard › Database › Backups).

---

## A. Mevcut canlı sistemi (V1) V2'ye yükseltme

### 1. Yedek alın

- Supabase Dashboard › **Database › Backups** bölümünden güncel yedeği doğrulayın (yalnız ücretli planda vardır; ücretsiz planda sağlayıcı yedeği yoktur, bkz. `docs/BACKUP_RESTORE.md`), ya da:
  ```bash
  pg_dump "postgresql://postgres:SIFRE@db.PROJE.supabase.co:5432/postgres" -Fc -f yedek-v1.dump
  ```

### 2. Migration'ları sırayla uygulayın

V1'de ilk dört dosya (`20260922000001…04`) zaten uygulanmıştır. **Bunları tekrar çalıştırmayın.** Bu dosyalardan sonraki **tüm** dosyaları (`20260926000001_v2_enums.sql` ile başlar), `supabase/migrations/` klasöründe bulunduğu haliyle **dosya adı sırasıyla** uygulayın. Güncel liste için `ls supabase/migrations` kullanın; bu belgede dosya listesi ya da sayısı tutulmaz, çünkü klasör büyür.

> `supabase/pending/` klasöründeki dosyalar **migration değildir**; bu adımda uygulanmaz. Canlıya yalnızca `supabase/ops/<modül>/` runbook'uyla ve sahibin yazılı onayıyla alınır ([docs/VERITABANI_YAYIN_SURECI.md](./docs/VERITABANI_YAYIN_SURECI.md)).

> Canlıda uygulamadan önce ayrıntılı prova, kontrol ve geri dönüş planı: [docs/PRODUCTION_MIGRATION.md](./docs/PRODUCTION_MIGRATION.md). Canlıya çıkış sırası: [docs/DEPLOYMENT_RUNBOOK.md](./docs/DEPLOYMENT_RUNBOOK.md).

İki yöntem:

- **Supabase CLI (önerilir):** `supabase link --project-ref PROJE` ardından `supabase db push`. CLI hangi dosyaların uygulandığını takip eder, yalnızca eksik olanları çalıştırır.
- **SQL Editor:** her dosyanın içeriğini sırayla yapıştırıp çalıştırın. Bir dosya hata verirse **sonrakilere geçmeyin**; hatayı giderin.

Migration'lar V1 verisini korur ve taşır: ilanlar, fotoğraflar, iletişim talepleri, işletme ayarları ve yönlendirmeler varsayılan kiracıya (Örnek Gayrimenkul) bağlanır. V1'deki yönetici hesapları varsayılan kiracının **sahibi (owner)** olur.

### 3. Ortam değişkenlerini güncelleyin (Vercel › Project Settings › Environment Variables)

Tam liste ve açıklamalar `.env.example` dosyasındadır. V1'e göre **yeni** olanlar:

| Değişken | Zorunlu | Gizli | Not |
| --- | --- | --- | --- |
| `DEFAULT_TENANT_SLUG` | Hayır | Hayır | Ör. `elvankent`. Boşsa veritabanında varsayılan işaretli ofis kullanılır |
| `KARAY_HOSTS` | Çok kiracılı canlıda evet | Hayır | KARAYS alan adları, virgülle. `PLATFORM_ROOT_DOMAIN` tanımlı değilse, alan adı bağlanmamış ofislerin davet bağlantıları buraya gider |
| `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM` | Canlıda evet | `RESEND_API_KEY` gizli | `EMAIL_PROVIDER=resend`. Yoksa davet ve bildirim e-postası gönderilemez |
| `CRON_SECRET` | Evet | **Evet** | `openssl rand -hex 32` — iki zamanlanmış görevi doğrular: `/api/cron/media-cleanup` (03:17 UTC) ve `/api/cron/morning-digest` (04:05 UTC) |
| `SUNUM_ZIYARETCI_ANAHTARI` | Evet (Akıllı Sunum için) | **Evet** | `openssl rand -hex 32` (en az 32 karakter). `IP_HASH_SALT` ile aynı olmamalı. Tanımsızsa sunumlar salt okunur açılır: açılış sayımı, geri bildirim ve randevu isteği kapalı kalır |
| `APP_SIGNING_SECRET` | Hayır (önerilir) | **Evet** | `openssl rand -hex 32` (en az 32 karakter; diğer sırlardan farklı). Sunucu imzalarını Supabase anahtarından ayırır; aşağıdaki "İmza sırrı" bölümü |
| `MORNING_DIGEST_ENABLED` | Hayır | Hayır | Yalnız `1` iken sabah özeti e-postası gönderilir; boş ya da başka değer = kapalı (`/api/cron/morning-digest` bu durumda hiçbir şey göndermez) |
| `MEDIA_STRAY_SWEEP` | Hayır | Hayır | Medya temizliğindeki sahipsiz dosya süpürmesini kapatan anahtar: yalnız `off` değeri kapatır. Veritabanını yedekten geri yüklemeden önce `off` yapın ([docs/BACKUP_RESTORE.md](./docs/BACKUP_RESTORE.md)) |
| `PAYMENT_ENV` | Hayır | Hayır | `sandbox` ya da `live`. Yalnız süper admin › Ödemeler ekranında ödeme modu özetinde gösterilir; başka bir değer ya da boş = ortam gösterilmez. Ödeme davranışını değiştirmez |
| `PLATFORM_ROOT_DOMAIN` | Çok kiracılı canlıda evet | Hayır | SaaS alt alan adları için (ör. `platform.com`). Yoksa özel alan adı olmayan ofisin sitesi açılmaz |
| `NEXT_PUBLIC_SUPABASE_STORAGE_URL` | Hayır | Hayır | Boşsa otomatik türetilir |
| `MAP_PROVIDER`, `MAP_API_KEY`, `MAP_STYLE`, `MAP_ATTRIBUTION` | Hayır | `MAP_API_KEY` gizli | Harita sağlayıcısı (V1'deki `MAP_TILE_URL` çalışmaya devam eder) |

`SUPABASE_SERVICE_ROLE_KEY`, `APP_SIGNING_SECRET`, `IP_HASH_SALT`, `SUNUM_ZIYARETCI_ANAHTARI`, `CRON_SECRET`, `MAP_API_KEY` **asla** `NEXT_PUBLIC_` önekiyle tanımlanmaz.

**İmza sırrı (`APP_SIGNING_SECRET`).** Platform oturumu, site önizleme bağlantısı ve alan adı doğrulama kodu bu sırla imzalanır. Tanımlı değilse imzalar önceki gibi `SUPABASE_SERVICE_ROLE_KEY` ile üretilir ve o anahtar yenilenince geçersizleşir. 32 karakterden kısa değer kabul edilmez: Vercel derlemesi durur. Sır tanımlanıp yeniden dağıtılınca bir kez şunlar olur:

| İmza | Ne olur |
| --- | --- |
| Platform (KARAYS) oturumu | Platform yöneticisi `/platform/giris` üzerinden yeniden girer. Ofis kullanıcılarının oturumu etkilenmez |
| Açık site önizleme bağlantısı | Geçersiz olur; panelden yeniden açılır (ömrü zaten 1 saat) |
| Bekleyen alan adı doğrulama kodu | Çalışmaya devam eder: panel aynı kodu gösterir, DNS'e yazılmış kod doğrulanır. Yeni kodlar yeni sırla üretilir |

Supabase anahtarını yenileyecekseniz sırrı önce tanımlayın ve en az 7 gün bekleyin (bekleyen kodların ömrü); beklemezseniz o sırada bekleyen alan adları için panelden **Yeni kod oluştur** gerekebilir. Sır sonradan **değiştirilir, silinir ya da sırsız eski bir dağıtıma dönülürse** platform oturumu ve açık önizleme bağlantıları yine geçersiz olur; bekleyen alan adlarında panel farklı bir kod gösterebilir. DNS'e önceden yazılmış kod doğrulanmaya devam eder; kod henüz yazılmadıysa panelden **Yeni kod oluştur** kullanın. Sır silinirse imzalar yeniden `SUPABASE_SERVICE_ROLE_KEY` ile üretilir.

### 4. Supabase Auth ayarları

Dashboard › **Authentication › URL Configuration**:

- **Site URL:** `https://ornek-gayrimenkul.example`
- **Redirect URLs:** `https://ornek-gayrimenkul.example/admin/auth/callback` (şifre sıfırlama bağlantıları bu adrese döner; özel alan adı eklenen her ofis için de ekleyin)

Önerilen: Authentication › Providers › Email'de **"Allow new users to sign up" kapalı** olsun (kullanıcılar panelden eklenir).

### 5. Dağıtım (deploy)

Kodu production dalına birleştirin. Bu depoda production dalı **`claude/elvankent-real-estate-platform-vxq9dj`**'dir (`main` dalı yoktur); Vercel yalnız bu dalı yayınlar (`vercel.json` › `git.deploymentEnabled`). `vercel.json` içindeki iki zamanlanmış görev (`/api/cron/media-cleanup` 03:17 UTC, `/api/cron/morning-digest` 04:05 UTC) otomatik tanımlanır; Vercel `CRON_SECRET` değerini isteğe otomatik ekler.

### 6. Süper admin (platform yöneticisi) hesabı

Kendi bilgisayarınızda, `.env.local` içinde `NEXT_PUBLIC_SUPABASE_URL` ve `SUPABASE_SERVICE_ROLE_KEY` tanımlıyken:

```bash
npm run create-admin -- sizin@eposta.com '<guclu-parola>' --super-admin
```

Bu komut hesabı varsayılan kiracıya **owner** olarak da ekler. Yalnızca platform yöneticisi olacaksanız `--no-org` ekleyin.

### 7. Canlıda kontrol listesi

- [ ] Ana sayfa, `/satilik`, bir ilan detayı ve `/iletisim` açılıyor.
- [ ] `/admin/giris` ile giriş yapılıyor; panel özeti geliyor.
- [ ] Bir ilana fotoğraf yüklenip işleniyor (4K dahil); ilan sitede görünüyor.
- [ ] İletişim formundan gönderilen test talebi **Talepler** ekranına düşüyor.
- [ ] `/sitemap.xml` ve `/robots.txt` açılıyor; Google Search Console'a site haritası gönderildi.
- [ ] **Güvenlik / Loglar** ekranında giriş kaydı görünüyor.
- [ ] Hukuki metinler (KVKK, gizlilik, çerez, kullanım koşulları) ofisin bilgilerine göre düzeltildi ve panelde ofis onayı verildi (onay hukuki inceleme yerine geçmez).
- [ ] Demo ilanlar, gerçek ilanlar eklendikten sonra **Ayarlar › Demo ilanlar** ekranından kaldırıldı.

### Geri dönüş (acil durum)

Uygulama sürümünü Vercel'de önceki dağıtıma "Promote" ederek geri alabilirsiniz; ancak V2 veritabanı şeması V1 koduyla uyumlu **değildir**. Veritabanını geri almak gerekirse 1. adımdaki yedekten geri yükleme yapılır (yükseltmeden sonra girilen veriler kaybolur). Bu nedenle yükseltmeyi düşük trafikli bir saatte yapın.

---

## B. Sıfırdan kurulum (yeni proje)

1. [supabase.com](https://supabase.com) üzerinde yeni proje oluşturun (bölge: Frankfurt `eu-central-1` önerilir).
2. Tam şemayı tek komutla kurun (yalnız **boş** projede; psql ve Supabase CLI 2.121.0 gerekir):
   ```bash
   DB_URL='postgresql://KULLANICI:SIFRE@SUNUCU:5432/postgres' bash scripts/bos-kurulum.sh --uzak
   ```
   - Adres: Supabase Dashboard › **Connect** › Direct connection ya da Session pooler. Şifredeki özel karakterler adres biçiminde yazılır (ör. `@` → `%40`); adres kabuk geçmişinde kalmasın diye satırın başına boşluk koyun.
   - Betik `supabase/migrations/` ve `supabase/pending/` dosyalarını sırayla uygular, sonra `supabase/ops/kurulum_son_kontrol.sql` ile veritabanını depoyla karşılaştırır. Çıktıda `1 · SONUÇ · TAMAM` görünmeli. Veritabanı boş değilse hiçbir şey yapmadan durur.
   - **Tablo erişimi:** Supabase yeni açılan tabloları API'ye artık kendiliğinden açmıyor (yeni projelerde 30.05.2026'dan, var olan projelerde 30.10.2026'dan beri; [duyuru](https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically)). Dosyaların çoğu bu yetkiye dayanır; betik onu ilk tablodan önce verir ve açık bırakır. Dosyaları **elle** uygulayacaksanız önce şunu çalıştırın:
     ```sql
     alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
     alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
     alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
     ```
     Atlanırsa kurulum hatasız biter ama site ve panel tabloları okuyamaz (`permission denied`, 42501). Tablolar kurulduktan sonra toplu yetki vermeyin: bilerek kapatılan yetkiler de açılır. Projeyi silip yeniden açın.
   - Bu yol yerelde, boş veritabanında (tablo erişimi kapalıyken de) denendi; barındırılan yeni bir projede denenmedi. Yarıda kalırsa projeyi silip yeniden açın.
   - **Kurulu (içinde kayıt olan) bir veritabanında bu komut kullanılmaz.** Orada her paket `supabase/ops/<modül>/` runbook'uyla, tek tek ve sahibin onayıyla alınır ([docs/VERITABANI_YAYIN_SURECI.md](./docs/VERITABANI_YAYIN_SURECI.md)). Sonraki paketler yeni projede de bu yolla gelir.
   - **Paket matrisini açın:** `supabase/ops/feature_matrix/06_activate.sql`. Açılana kadar paket hakları eski dört sütundan okunur: Başlangıç ve Profesyonel ofis kendi alan adını ekleyemez, tanıtım sayfasındaki paket tablosu ise matrisi gösterir. Durum: `/platform/planlar` ekranında kutular yerine özellik listesi görünüyorsa matris açıktır.
3. İsteğe bağlı: `supabase/seed.sql` ile **DEMO** olarak işaretli örnek ilanları ekleyin (gerçek mülk değildir; tekrar çalıştırılabilir).
   - Geçişler varsayılan ofisi eski adıyla kurar; demo verisi bu adı "Örnek Gayrimenkul" yapar. Demo verisi yüklemezseniz ofis adını panelde **Marka ve Görünüm** sayfasından değiştirin; `/platform` listesindeki ad için ekran yoktur, SQL Editor'de `update public.organizations set name = 'OFİS ADI' where is_default;` çalıştırın.
4. `.env.example` → `.env.local` kopyalayıp doldurun; aynı değerleri Vercel'e girin.
5. Vercel'e bağlayıp yayınlayın; A.4–A.7 adımlarını uygulayın.

## C. Yeni bir emlak ofisi (kiracı) ekleme

1. Süper admin hesabıyla `/platform` › **Yeni ofis**: ad, kısa ad (alt alan adı), ilan no öneki, plan, sahip e-postası. Sahip hesabı yoksa şifresiz açılır; davet e-postası kendiliğinden gider ve sahip şifresini o bağlantıdan belirler (`EMAIL_PROVIDER=resend` gerekir). E-posta gidemezse organizasyon sayfasındaki **Davet gönder** düğmesini kullanın.
2. Özel alan adı kullanılacaksa: ofis sayfasında alan adını ekleyin (birincil işaretleyin), **Vercel › Domains** bölümüne aynı alan adını ekleyin ve DNS kaydını (CNAME/A) sağlayıcınızda tanımlayın. Supabase Auth › Redirect URLs listesine `https://ALANADI/admin/auth/callback` ekleyin.
3. Alt alan adı kullanılacaksa `PLATFORM_ROOT_DOMAIN` tanımlı olmalı ve Vercel'e joker alan adı (`*.platform.com`) eklenmelidir.
4. Ofis sahibi giriş yapıp **Marka ve Görünüm** sayfasından logo, renk ve iletişim bilgilerini girer.

## D. Yerel geliştirme

Gereksinimler: **Node.js 22** önerilir (en az 20.9; `package.json` › `engines`; CI ve Vercel 22 kullanır), npm 10+.

```bash
cp .env.example .env.local   # yerel veya test Supabase projesinin bilgileri
npm ci                       # kilit dosyasındaki sürümleri kurar (npm install değil)
npm run dev                  # http://localhost:3000
```

Uygulama derlemesi (`npm run build`) ortam değişkeni istemez; eksik değişkenler çalışma zamanında hata verir.

### Tek komutla (önerilen)

Docker, psql ve Supabase CLI 2.121.0 kuruluysa (`npm i supabase@2.121.0` ayrı bir klasörde; komutun yolu `SUPABASE_BIN` ile verilir):

```bash
npm run yerel:kur       # boş veritabanı + demo verisi + yönetici + taze derleme + 3000 ve 3001 sunucuları; sonunda TAMAM yazar
npm run test:unit       # sonra testler
npx playwright install chromium   # yalnız ilk kez: tarayıcı testlerinin tarayıcısı
npm run test:e2e
npm run yerel:durdur    # sunucuları ve bu yerel veritabanını (verisiyle) kaldırır; SUPABASE_BIN verdiyseniz burada da verin
```

- `.env.local` yoksa yerel değerlerle yazılır; varsa ve başka bir projeyi gösteriyorsa betik durur. Dolu bir yerel veritabanında da durur.
- Yalnız veritabanı: `npm run yerel:kur -- --yalniz-veritabani`.
- Başka bir Supabase yığını 543xx portlarını kullanıyorsa `YEREL_PORT_ON=553 npm run yerel:kur` (kapatırken de aynı değer). Excel, teslim ve silme betikleri yalnız 54322 ve 55322 kapılarını tanır.
- Güvenlik testlerinden (`npm run test:rls`) önce platform MFA bayrağını açın; aşağıda "Uçtan uca test hazırlığı" 4. adım.

Aşağıdaki iki bölüm aynı işi elle, adım adım anlatır.

### Yerel Supabase

`test:rls` ve `test:e2e` (ve bazı `test:unit` dosyaları) için yerel veritabanı gerekir. Aşağıdaki adımlar CI'daki `database` işinden (`.github/workflows/elvankent-ci.yml` › "Yerel Supabase") türetilmiştir ve 23.12.2026'da temiz bir klonda baştan sona denenmiştir (Linux, Node 22). Yalnız yerel yığına uygulayın, canlı bağlantı bilgisi kullanmayın.

1. **Docker** çalışıyor olmalı. **Supabase CLI 2.121.0** kurun (ör. ayrı bir klasörde `npm i supabase@2.121.0`, komut `node_modules/.bin/supabase`): CI bu sürümü sabitler (`supabase/setup-cli` › `version: 2.121.0`), çünkü `supabase init` şablonu sürüme göre değişir.
2. Depoda `supabase/config.toml` yoktur. Uygulama klasöründe bir kez oluşturun: `supabase init` (CI: `[ -f supabase/config.toml ] || supabase init --force`).
3. TOTP/MFA testleri için `supabase/config.toml` içinde `[auth.mfa.totp]` altındaki `enroll_enabled` ve `verify_enabled` değerlerini `true` yapın. CI bunu şu komutla yapar:
   ```bash
   sed -i '/^\[auth.mfa.totp\]/,/^\[/ { s/enroll_enabled = false/enroll_enabled = true/; s/verify_enabled = false/verify_enabled = true/ }' supabase/config.toml
   ```
4. Demo seed'i açık onay ister; `start` sırasında kendiliğinden çalışmasın diye dosyayı geçici olarak kenara alın (`mv supabase/seed.sql /tmp/seed.sql`; işiniz bitince geri koyun, depoya değişiklik olarak eklemeyin).
5. Yığını başlatın: `supabase start -x studio,imgproxy,realtime,edge-runtime,logflare,vector,supavisor`. `supabase/migrations/` dosyaları sıfırdan uygulanır. (CI aynı komutu imaj çekme sınırı için `scripts/ci-supabase-start.sh` ile artan beklemeli yeniden denemeyle çalıştırır.)
6. `supabase status -o env` çıktısındaki `API_URL`, `PUBLISHABLE_KEY`, `SECRET_KEY` ve `DB_URL` değerlerini `.env.local` içine şu adlarla yazın: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `DB_URL`. Ayrıca `NEXT_IMAGE_ALLOW_LOCAL_IP=1`, `NEXT_PUBLIC_SITE_URL=http://localhost:3000` ve yerelde üretilmiş `IP_HASH_SALT`, `SUNUM_ZIYARETCI_ANAHTARI`, `CRON_SECRET` ekleyin (`openssl rand -hex 32`). `.env.local` yazdıktan sonra `node scripts/check-env-file.mjs .env.local` ile bash ve Node'un dosyayı aynı okuduğunu denetleyebilirsiniz.
7. Demo verisi (isteğe bağlı): `PGOPTIONS='-c app.allow_demo_seed=on' psql "$DB_URL" -v ON_ERROR_STOP=1 -q -f /tmp/seed.sql`.
8. `supabase/pending/` dosyaları migration değildir; ancak RLS ve E2E testleri bunların uygulanmış olduğu bir veritabanı bekler. CI bunları dosya adı sırasıyla uygular: `for f in supabase/pending/*.sql; do psql "$DB_URL" -X -v ON_ERROR_STOP=1 -q -f "$f"; done`. Önce `bash scripts/rehearse-runbooks.sh` (yalnız yerel veritabanı) çalıştırılır; ayrıntı: [docs/TESTLER.md](./docs/TESTLER.md).

9. Bilgisayarda dolu bir gösterim ofisi isterseniz: [docs/DEMO_SETUP.md](./docs/DEMO_SETUP.md).

Kaldırmak için: `supabase stop --no-backup` (yalnız bu yerel yığını ve verisini siler). Elle kurulumda proje kimliği klasör adından gelir; aynı adlı iki kopya aynı yerel veritabanını paylaşır.

### Uçtan uca test hazırlığı

CI'daki "E2E hazırlık" adımının yereldeki karşılığıdır. Yukarıdaki 8 adımdan sonra (7. adımdaki demo verisi bu testler için **gereklidir**):

1. `.env.local` içindeki şu satırları doldurun, yoksa ekleyin (gerçek e-posta ve DNS yok; testler sahte sunucuları kendisi açar): `SITE_ENV=demo`, `EMAIL_PROVIDER=resend`, `RESEND_API_KEY=ci-test-key`, `RESEND_API_BASE=http://127.0.0.1:4010`, `EMAIL_FROM='KARAY CI <davet@example.test>'`, `DOMAIN_DNS_RESOLVER_URL=http://127.0.0.1:4011/dns-query`, `DOMAIN_TARGET_CNAME=sites.karay.test`, `DOMAIN_TARGET_A=203.0.113.10`.
2. Yerel test yöneticisi: `npm run create-admin -- e2e-admin@example.test 'KENDI-TEST-SIFRENIZ' --role=owner --super-admin` (yalnız yerel veritabanı).
3. Tarayıcı: `npx playwright install chromium`.
4. Testler platform girişini kodsuz yapar; bayrak yalnız bu yerel veritabanında kapatılır (adres bilerek elle yazılır, `$DB_URL` kullanılmaz): `psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -c "update public.platform_settings set require_platform_admin_mfa = false where id"`. Güvenlik testlerini (`test:rls`) yeniden çalıştırmadan önce `true` yapın.
5. `npm run build` ve `npm start` (3000). Dizinleme testi ikinci bir derleme ister: uygulamanın ayrı bir kopyasında `KARAY_HOSTS=karay.example.test npm run build`, sonra `KARAY_HOSTS=karay.example.test npm start -- -p 3001`.
6. `E2E_ADMIN_EMAIL=e2e-admin@example.test E2E_ADMIN_PASSWORD='KENDI-TEST-SIFRENIZ' E2E_KARAY_BASE_URL=http://localhost:3001 npm run test:e2e`.

`DB_URL` yalnız **yerel** adres olabilir (testler `127.0.0.1`/`localhost` dışını reddeder). `DATABASE_URL`'den farklıdır: o yalnız `npm run db:types` içindir.

## E. Kalite kontrolleri

```bash
npm run typecheck    # TypeScript
npm run lint         # ESLint (React Compiler kuralları dahil)
npm run test:unit    # Birim testleri
npm run test:rls     # Güvenlik testleri (kendi geçici test ofislerini oluşturup siler)
npm run test:e2e     # Playwright (E2E_ADMIN_EMAIL / E2E_ADMIN_PASSWORD gerekir)
npm run build        # Production build
npm run check        # typecheck + lint + build
npm run prelaunch    # canlıya çıkış kontrolü (-- --production ile canlı değerlerde)
npm run db:types     # Tip dosyası şemayla uyumlu mu (DATABASE_URL gerekir)
npm run db:sema      # Tek parça şema dökümü (taze yerel veritabanı gerekir)
```

> `test:rls` ve `test:e2e` gerçek veritabanına yazar. **Canlı veritabanında çalıştırılmaz**; yalnız yerel ya da ayrı bir test projesinde kullanın.

## F. Yedekleme ve veri dışa aktarma

- Veritabanı: gece yedeği (GitHub Actions, `pg_dump`). Sağlayıcının kendi yedeğine güvenmeyin; plana göre hiç olmayabilir.
- Depolama: Supabase veritabanı yedekleri Storage dosyalarını kapsamaz. Otomatik gece yedeği (GitHub Actions) ve elle yedek/geri yükleme: [docs/BACKUP_RESTORE.md](./docs/BACKUP_RESTORE.md).
- Panelden: **Ayarlar › Veri dışa aktarma** ile ilanlar, müşteriler ve talepler CSV/JSON olarak indirilebilir (her dışa aktarma güvenlik kaydına yazılır).
