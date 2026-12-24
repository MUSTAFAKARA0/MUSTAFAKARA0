# Production dağıtım sırası (runbook)

Önkoşul: demo ortamında telefon kabul testi tamamlandı ve bulunan hatalar düzeltildi. Her adımı işaretleyerek ilerleyin; bir adım başarısızsa **durun** ve geri dönüş planına bakın.

## V1 / V2 uyumsuzluğunu önleme

- V2 kodu V1 şemasıyla **çalışmaz**; V1 kodu V2 şemasıyla **çalışmaz**. Bu yüzden sıra: yedek → migration → kontrol → **hemen** V2 dağıtımı.
- V2 build'i önceden hazırlanır (Vercel'de production dağıtımı "Promote" beklemeye alınır), migration biter bitmez tek tıkla yayına alınır. Aradaki süre birkaç dakikadır; bu sürede site hata verebilir → düşük trafik saati seçin.
- Vercel › proje › **Settings › Environments › Production › Branch Tracking**: production dalı seçilir (bu depoda `claude/elvankent-real-estate-platform-vxq9dj`; `main` dalı yoktur); bu dala birleştirme yapılana kadar production değişmez. Otomatik production dağıtımını istemiyorsanız aynı sayfada otomatik alan adı atamasını kapatıp elle **Promote** kullanın.
- Vercel › Settings › **Build and Deployment**: Framework Preset **Next.js**, Root Directory **`elvankent-gayrimenkul`**, Node.js **22.x** (demo kurulumunda bu üçünün yanlış olması 404 ve derleme hatasına yol açtı).
- Vercel içe aktarma ekranı deponun **varsayılan dalını** okur; GitHub › Settings › General › Default branch doğru dal olmalıdır.
- CI: GitHub › Settings › Branches › production dalı için `quality` işi **required status check** yapılır (başarısız build birleşemez).

## Sıra

| # | Adım | Nasıl | Kontrol |
| --- | --- | --- | --- |
| 0 | Prova | docs/PRODUCTION_MIGRATION.md › "Canlıdan önce son prova" (canlı yedeğin kopyasında) | kopya projede postflight 22/22 TAMAM (26 satır; 4'ü önceki sayılarla KARŞILAŞTIRMA satırı), site çalışıyor |
| 1 | Yedek | Supabase Backups/PITR + `pg_dump -Fc` + `npm run backup:storage` | dosyalar oluştu |
| 2 | Yedek doğrulama | `pg_restore --list`, `manifest.json` dosya sayısı | hata yok, sayılar mantıklı |
| 3 | Veritabanı migration | docs/PRODUCTION_MIGRATION.md (klasörde 31 dosya; V1'de 4'ü uygulanmış, geri kalan 27 dosya sırayla uygulanır); kaynak `supabase/migrations/`; `supabase/pending/` uygulanmaz | `postflight_v2.sql` 23/23 TAMAM (27 satır; 4'ü önceki sayılarla KARŞILAŞTIRMA satırı) |
| 4 | Ortam değişkenleri | Vercel › Production: tablo aşağıda | `npm run prelaunch -- --production` (yerelde canlı değerlerle) kritik yok |
| 5 | Depolama | Supabase › Storage: 4 kova; `media-originals` özel | postflight #12 TAMAM |
| 6 | Auth | Site URL, Redirect URL `/admin/auth/callback`, sign-up kapalı, TOTP açık. Şifre sıfırlama ve davet e-postaları KARAY'ın sağlayıcısıyla (EMAIL_PROVIDER) gider; Supabase'te özel SMTP isteğe bağlıdır | test hesabıyla şifre sıfırlama e-postası geliyor (ofis alan adında da) |
| 7 | RLS | postflight #2–#4 | TAMAM |
| 8 | Build | Vercel production build (CI `quality` yeşil) | build başarılı |
| 9 | Deploy | Vercel › Promote to Production | dağıtım "Ready" |
| 10 | Smoke test | `/api/health` → 200 `db: ok`; `/`, `/satilik`, bir ilan, `/iletisim` | 200, hata yok |
| 11 | Public site | mobil + masaüstü: arama, filtre, galeri, WhatsApp, telefon | çalışıyor |
| 12 | Admin | giriş (+MFA), ilan oluştur/düzenle/fotoğraf/yayınla, kullanıcılar | çalışıyor |
| 13 | Form / CRM | test talebi gönder → Talepler'de + menü rozeti + bildirim e-postası | geldi |
| 14 | SEO | `/robots.txt` Sitemap satırı var; `/sitemap.xml`; sayfa kaynağında noindex YOK; Search Console'a site haritası | tamam |
| 15 | Rollback planı hazır | docs/PRODUCTION_MIGRATION.md › Geri dönüş | sorumlu kişi ve yedek dosyası belli |

## Bölge (hız için kritik)

Sunucu fonksiyonları veritabanıyla aynı bölgede çalışmalıdır: her panel sayfası veritabanına 10–20 kez gidip gelir. `vercel.json` içinde `"regions": ["fra1"]` (Frankfurt) tanımlıdır; Supabase projesi de **Frankfurt (eu-central-1)** olmalıdır. Supabase başka bölgedeyse `regions` değerini ona en yakın Vercel bölgesiyle değiştirin.

## Production ortam değişkenleri (Vercel › Production)

| Değişken | Zorunlu | Not |
| --- | --- | --- |
| `SITE_ENV` | evet | `production` (değilse site noindex kalır; build sırasında okunur, değişince yeniden dağıtın) |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | evet | canlı proje |
| `NEXT_PUBLIC_SITE_URL` | evet | `https://ornek-gayrimenkul.example` |
| `DEFAULT_TENANT_SLUG` | isteğe bağlı | `elvankent` — tanımsızsa veritabanındaki varsayılan kiracı (`is_default`) kullanılır |
| `IP_HASH_SALT`, `CRON_SECRET` | evet | 32+ karakter rastgele (gizli). `CRON_SECRET` iki zamanlanmış görevi doğrular: `/api/cron/media-cleanup` (03:17 UTC) ve `/api/cron/morning-digest` (04:05 UTC) |
| `SUNUM_ZIYARETCI_ANAHTARI` | evet (Akıllı Sunum için) | 32+ karakter rastgele (gizli, `openssl rand -hex 32`); `IP_HASH_SALT` ile aynı olmamalı. Tanımsızsa sunumlar salt okunur açılır (açılış sayımı, geri bildirim, randevu isteği kapalı) |
| `APP_SIGNING_SECRET` | önerilir | 32+ karakter rastgele (gizli, `openssl rand -hex 32`), diğer sırlardan farklı. Supabase anahtarını yenilemeden önce tanımlanır; etkisi: [SETUP.md](../SETUP.md) › "İmza sırrı" |
| `MORNING_DIGEST_ENABLED` | isteğe bağlı | yalnız `1` iken sabah özeti e-postası gönderilir; boş/başka değer = kapalı |
| `MEDIA_STRAY_SWEEP` | isteğe bağlı | yalnız `off` iken medya temizliğindeki sahipsiz dosya süpürmesi kapalıdır; veritabanı yedekten geri yüklenmeden önce `off` yapılır (docs/BACKUP_RESTORE.md) |
| `PAYMENT_ENV` | isteğe bağlı | `sandbox` ya da `live`; yalnız süper admin › Ödemeler ekranında ödeme modu özetinde gösterilir, davranışı değiştirmez |
| `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM` | evet | davet, şifre sıfırlama ve talep bildirimleri (docs/OPERATIONS.md); gönderici alan adında SPF/DKIM/DMARC |
| `KARAY_HOSTS` (veya `PLATFORM_ROOT_DOMAIN`) | evet | alan adı henüz bağlanmamış ofislerin davet bağlantıları KARAY alan adına gider (yoksa varsayılan kiracının alan adına düşer) |
| `DOMAIN_TARGET_CNAME`, `DOMAIN_TARGET_A` | önerilir | Vercel › Domains'in verdiği gerçek değerler; yoksa özel alan adı bağlantısını yalnızca süper admin elle onaylar |
| `SENTRY_DSN` veya `ERROR_WEBHOOK_URL` | önerilir | hata iletimi |
| `MAP_PROVIDER`, `MAP_API_KEY` | önerilir | MapTiler/Stadia |
| `PLATFORM_ADMIN_MFA_REQUIRED` | önerilir (P1-A migration'ı canlıya alınana kadar) | `true` — migration sonrası veritabanı bayrağı geçerlidir |
| `NEXT_IMAGE_ALLOW_LOCAL_IP` | **TANIMLAMAYIN** | yalnızca yerel |

`NEXT_PUBLIC_` önekiyle hiçbir gizli değer tanımlanmaz (`npm run prelaunch` bunu denetler).

Vercel'de değişken türü: `NEXT_PUBLIC_…` değişkenleri **Config** (tarayıcıya zaten gider); `SUPABASE_SERVICE_ROLE_KEY`, `APP_SIGNING_SECRET`, `IP_HASH_SALT`, `SUNUM_ZIYARETCI_ANAHTARI`, `CRON_SECRET`, `RESEND_API_KEY`, `MAP_API_KEY` **Secret/Sensitive**. Değer kutusuna yalnızca değer yazılır (değişken adı değil), sonunda satır sonu bırakılmaz. Derleme, bu tür hataları Türkçe olarak listeleyip durur (`next.config.ts` › ortam değişkeni kontrolü).

## Yayın sonrası ilk 24 saat

- Vercel › Logs'ta `"level":"error"` araması; Sentry/webhook bildirimleri.
- Uptime izleme `/api/health` (5 dk aralık).
- Speed Insights'ta mobil LCP/INP/CLS (gerçek kullanıcı verisi birkaç gün içinde oluşur).
