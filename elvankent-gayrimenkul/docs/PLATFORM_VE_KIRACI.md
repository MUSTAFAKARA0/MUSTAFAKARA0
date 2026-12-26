# Platform sahibi (KARAY) ↔ kiracı (emlak ofisi)

```
KARAY  — platform sahibi, SaaS altyapı sağlayıcısı (süper admin: /platform)
  └─ Gayrimenkul Platformu
       ├─ Kiracı 1: Örnek Gayrimenkul  (örnek ofis; kendi sitesi + /admin)
       ├─ Kiracı 2: …                        (gelecekte)
       └─ Kiracı N: …
```

Örnek Gayrimenkul platformun sahibi değildir; platformun ilk açılan, örnek ofisidir (gerçek işletme değildir). KARAY ile bu ofis hiçbir ekranda aynı şirket gibi görünmez.

| Deneyim | Marka | Başlık |
| --- | --- | --- |
| KARAY Super Admin (`/platform`) | Platform markası (`platform-brand.ts`, kodla; KARAY logo paketi, Poppins, lacivert) | `[KARAY] Platform yönetimi`; genel bakışta "Platform sahibi → müşteri ofisleri", ilk ofis etiketli |
| Ofis paneli (`/admin`) | Kiracı markası (`organization_settings`) | `[ofis logosu] Örnek Gayrimenkul · Ofis Yönetimi`; menüde "Web sitesi › Marka ve Görünüm"; altta küçük "KARAY altyapısıyla çalışır" |
| Kiracı sitesi | Kiracı markası + site yapılandırması (`site_configs`) | `[logo] Örnek Gayrimenkul`; KARAY adı/logosu/renkleri yer almaz |

Platform markası (platform_branding) kodla gelir ve yalnızca `.platform-scope` kapsayıcısında uygulanır; kiracı markası (tenant_branding) veritabanındadır ve yalnızca o kiracının sitesinde/panelinde uygulanır. Biri diğerini değiştiremez (TEST-KARAY-05/06).

## Nerede tanımlı?

| Kavram | Yer |
| --- | --- |
| Platform sahibi (KARAY) markası | `src/platform/branding/platform-brand.ts` (ad, ürün adı, renkler, logo/simge yeri). Kodla gelir; veritabanında değildir, hiçbir kiracı değiştiremez. |
| Platform yöneticisi (süper admin) | `profiles.is_super_admin` (yalnızca veritabanı/servis anahtarıyla atanır; kullanıcılar bu sütunu değiştiremez) |
| Platform alanı | `/platform` (`src/app/platform`): dış katman KARAY teması ve simgesi, `(konsol)` katmanı süper admin kontrolü, `/platform/giris` ayrı giriş |
| Kiracı (emlak ofisi) | `organizations` (+ `subscriptions`, `organization_domains`) |
| Kiracı markası | `organization_settings` (logo, renkler, iletişim, SEO) — yalnızca o kiracının sitesinde ve ofis panelinde kullanılır |
| Kiracı sitesinin görünümü | `site_configs` (tema, renkler, menü, ana sayfa, sayfalar, SEO, durum, özellik bayrakları) — yalnızca KARAY › Web Siteleri'nden (docs/WEB_SITESI_YONETIMI.md) |
| Kiracı kullanıcıları ve rolleri | `organization_members` (owner, admin, agent, editor, viewer) + `role_permissions` |
| Örnek Gayrimenkul | `organizations` satırı `slug = 'elvankent'`, `is_default = true` ("varsayılan kiracı" = ana alan adında açılan site; sahiplik anlamı yoktur) |

## Yetki farkı

| | Süper admin (KARAY) | Kiracı yöneticisi (ör. Örnek Gayrimenkul sahibi) |
| --- | --- | --- |
| Kapsam | Platform geneli | Yalnızca kendi `organization_id`'si |
| Alan | `/platform` | `/admin` |
| Kiracı listesi, oluşturma, askıya alma | Evet (`platform_*` fonksiyonları, içeride `is_super_admin()`) | Hayır |
| Plan/abonelik, plan limitleri, alan adları | Evet | Hayır (yalnızca kendi planını görür) |
| Tüm kullanıcılar, sistem kayıtları | Evet | Yalnızca kendi ofisinin kullanıcıları ve kayıtları |
| Kiracının CRM/ilan verisi | Üye değilse doğrudan okuyamaz (platform yalnızca özet/kullanım görür) | Kendi ofisinin verisi (rolüne göre) |
| Kendi markası | Kodla (platform-brand.ts) | Panel › Şirket Ayarları |

Kontrol katmanları:
1. **Sunucu:** `/platform` sayfaları `requireSuperAdminPage()` — süper admin değilse **404** (alanın varlığı bile gösterilmez) ve güvenlik kaydı. Platform işlemleri `requireSuperAdmin()`. Ofis paneli `requirePageContext()` / `requirePermission()`; aktif ofis, istemciden gelen değere göre değil kullanıcının veritabanındaki üyeliklerine göre seçilir (çerez yalnızca tercihtir).
2. **Proxy:** oturumsuz `/platform` → `/platform/giris`, oturumsuz `/admin` → `/admin/giris`.
3. **Veritabanı (RLS):** tüm tablolar kiracıya göre süzülür; platform fonksiyonları `is_super_admin()` ister; `is_super_admin` sütunu kullanıcılara kapalıdır.
4. **Giriş:** `/platform/giris` yalnızca süper admini kabul eder; ofis hesabıyla giriş reddedilir.

## Oturum ayrımı (ofis paneli ↔ platform)

Aynı kişi hem süper admin hem bir ofisin üyesi olsa bile iki alan **ayrı oturumdur**:

| Giriş | Açılan alan | Diğer alan |
| --- | --- | --- |
| `/admin/giris` (ofis) | `/admin` | `/platform` açılmaz → `/platform/giris` şifre ister |
| `/platform/giris` (KARAY) | `/platform` | `/admin` açılmaz → `/admin/giris` ofis hesabıyla giriş ister |

- Ofis panelinde platforma bağlantı yoktur; platformda ofis paneline geçiş düğmesi yoktur.
- Ofis girişi `next=/platform` yönlendirmesini kabul etmez; ofisi olmayan hesap ofis girişinden giremez.
- Alan, `eg_scope` çerezinde **imzalı** tutulur (sunucu anahtarıyla HMAC; kullanıcıya ve o girişte açılan oturuma bağlı). Elle yazılan, başka girişten kalan veya başka kullanıcıya ait değer geçersizdir. Çerez yalnızca alanı seçer; yetkinin kaynağı yine veritabanıdır.
- Platform işlemleri (server action) ve ofis işlemleri/API'leri de aynı kuralla korunur.
- Şifre yenileme de ayrıdır: KARAY girişindeki "Şifremi unuttum" → `/platform/sifremi-unuttum` → e-postadaki bağlantı → `/platform/sifre-yenile` (KARAY markalı). Bağlantıyla açılan oturum konsolu açmaz; yeni şifreyle platform girişi yapılır. Supabase'teki izinli dönüş adresi aynıdır (`/admin/auth/callback`), ayar değişikliği gerekmez.
- **Şifre hesaba aittir, alana değil:** aynı hesap iki alanda da kullanılıyorsa şifre değişikliği ikisini de etkiler. Tam ayrım için KARAY ve ofis için ayrı hesap kullanın (aşağıda "Hesapları ayırma").
- Test: `tests/e2e/owner-separation.spec.ts` › TEST-OWNER-09, TEST-OWNER-10.

## Marka ve tema yalıtımı

- **Platform:** `PLATFORM_SCOPE` kapsayıcısına bağlı tema (renkler + sans-serif başlık). Kapsayıcı sayfada yoksa hiçbir yeri etkilemez. Platform simgesi KARAY favicon'udur (logo paketi). Kiracı logosu/simgesi platformda kullanılmaz.
- **Kiracı sitesi:** yalnızca o kiracının `organization_settings` renkleri, logosu ve simgesi. Yüklenmiş site simgesi yoksa ofis adının baş harfinden ve renginden **otomatik simge** üretilir (`/site-icon`). Önceden tüm sitelerde kullanılan "E" simgesi kaldırıldı. KARAY adı kiracı sitesinde **görünmez** ("Powered by KARAY" ileride platform ayarı olarak düşünülebilir).
- **Ofis paneli:** tema ve logo, **giriş yapan kullanıcının aktif ofisinden** gelir (önceden alan adının ofisinden geliyordu; aynı adresten giren başka bir ofis, varsayılan ofisin renklerini görürdü — düzeltildi).
- Bir kiracının tema değişikliği yalnızca kendi `organization_settings` satırını değiştirir (RLS); platform teması kodla gelir, kiracıyı etkilemez.

## Veritabanı değişikliği

`supabase/migrations/20260929000001_platform_owner_isolation.sql`:
- `organizations`, `organization_settings`, `organization_domains` tablolarındaki **herkese açık okuma** politikaları kaldırıldı. Önceden herkese açık anahtarla (veya herhangi bir ofis kullanıcısıyla) tüm aktif ofislerin listesi, ayarları ve alan adları toplu olarak çekilebiliyordu.
- Site, ofisini yalnızca adresiyle/alan adıyla **tek tek** bulur: `public_tenant(p_slug | p_hostname)`, `public_tenant_settings(p_org)` (son değiştiren kullanıcı bilgisi boş döner), `public_tenant_domains(p_org)`. Askıdaki ofis bulunamaz.
- Süper admin için `settings_platform_read`, `domains_platform_read` politikaları.
- Tekrar çalıştırılabilir, veri değiştirmez; kod migration öncesi ve sonrası çalışır; geri dönüş SQL'i dosyanın sonunda.
- Not: bir ofisin **kamuya açık sitesindeki** bilgileri (logo, telefon, adres) doğası gereği herkese açıktır — ama yalnızca ofisin adresi bilinerek, tek tek okunabilir; liste çekilemez.

## KARAYS logosu ve maskotlar

Platformun görünen adı KARAYS'tır (eski adı KARAY; `/karay` rotası, `KARAY_HOSTS` ve kod adları teknik kimlik olarak kalır). Onaylı KARAYS görsel paketinden (`KARAYS_Orijinal_Gorsel_Paketi`, K-16) yalnızca kullanılan dosyalar eklendi; her dosya paketteki `VARLIK_LISTESI.json` ile doğrulandı ve KARO animasyonu dışında değiştirilmeden kopyalandı (birim testi SHA-256 ile denetler: `tests/unit/platform-brand-assets.test.mjs`):

| Dosya | Nerede |
| --- | --- |
| `src/platform/branding/assets/karays-logo-yatay.webp` | Platform girişi, konsol başlığı, KARAYS sayfası başlığı ve alt bilgisi (`PlatformWordmark`) |
| `src/platform/branding/assets/karays-amblem.webp` | Konsol › Genel bakış › Platform yapısı |
| `src/platform/branding/assets/karo/KARO-durus.png`, `KARO-hareketli.webp` | KARO (ana maskot): KARAYS sayfası hero'su; platform giriş ve şifre ekranları (geniş ekran) |
| `src/platform/branding/assets/karays-helper/karays-yardimci-maskot.png` | Yardımcı maskot: KARAYS sayfası › İletişim; Konsol › KARAYS talepleri boş durumu |
| `public/brand/karays/favicon.ico`, `karays-icon-192.png`, `karays-icon-180.png`, `karays-icon-512.png` | Sekme ve ana ekran simgeleri; yapılandırılmış verideki logo |
| `public/karay/og-karays.png` | Paylaşım görseli (1200 × 630): yatay logo ve KARO, oranları korunarak (pakette paylaşım görseli yoktur) |

- Sayfada çizilen görseller statik import edilir (`next/image` boyutlandırır, `/_next/static/media` değişmez önbellek; proxy'den geçmez). Sabit adresle istenen simgeler `public/brand/karays/` altındadır; `/platform` altında tutulmaz (o yol konsol rotasıdır, proxy oturumsuz isteği giriş sayfasına yönlendirir; K-15).
- Logodaki yazı koyu lacivert, pakette beyaz logo yok: koyu zeminde (konsol başlığı, KARAYS alt bilgisi) logo açık bir plaka üzerindedir.
- KARO: sunucu çiziminde ve "hareketi azalt" tercihinde animasyonla eşleşen sabit poz; hareket serbest ve ekran genişse (≥ 768 px) sayfa yüklendikten sonra hazır animasyon (90 kare, ≈3 sn) bir kez oynar ve sabit poza döner (otomatik hareket 5 saniyeyi geçmez). Animasyon dosyası (2,1 MB) aynı görsel öğeye istenir ve bir kez indirilir; yüklenirken sabit poz görünür kalır. Dar ekranda indirilmez.
- `KARO-hareketli.webp` paketteki özgün dosyanın (`04_KARO_ANIMASYON/KARO-hareketli.webp`, 384 × 512, 4.214.142 bayt, SHA-256 `819c1ff4…1d720`) küçültülmüş türevidir: 300 × 400 (en büyük gösterim 150 px × 2 yoğunluk), WebP kalite 80, 2.084.962 bayt. 90 kare, kare süreleri (3 sn), döngü ve saydamlık aynıdır; saydamlık kanalındaki gürültü (gövdede 248–254, boşlukta 1–8) tam opak/tam saydama çekildi. Özgün dosyada üst veri (EXIF, XMP, C2PA köken kaydı) yoktu; dönüşümde silinen köken kaydı yoktur. Özgün dosya görsel paketinde ve git geçmişindedir.
- Yardımcı maskotun özel adı yoktur ve statiktir; yalnızca gerçek bir destek/rehber alanının görsel yüzüdür. Sohbet, çevrimiçi durumu veya yanıt göstermez.
- Kiracı (emlak ofisi) sitelerinde ve ofis panelinde platform logosu ve maskotlar kullanılmaz (white-label; birim testi ve E2E TEST-KARAY-02/06).
- Eklenmeyenler: PDF/MP4 önizleme, WebM (alfa desteği tarayıcıya göre değişir; `.webm` proxy'nin statik uzantıları arasında değildir), kareler, sprite atlas, üretim betiği, HTML katalog, yalnız yazı ("karays-yazi") ve sunum referansı.

Renkler: Lacivert `#0B1B3A` (butonlar, başlık zemini), Sinyal Mavisi `#2F6BFF` (vurgu), Bulut `#F4F7FB` (sayfa zemini); Turkuaz ve Arduvaz tanımlı. Yazı tipi: Poppins (yalnızca platform alanında yüklenir; kiracı sitelerinin yazı tipleri değişmez). Tümü `src/platform/branding/platform-brand.ts` içinde tanımlıdır.

## Demo şeridi ve "gerçek ofis" işareti

Demo ortamında (`SITE_ENV=demo` ya da önizleme) her ofisin sitesinde ve panelinde "DEMO ORTAMI" şeridi görünür. Şerit yalnız "gerçek ofis" diye **açıkça** işaretlenen ofiste kapanır; işaret yoksa, süresi dolmuşsa ya da okunamazsa görünür kalır. İlan üstündeki DEMO etiketi, arama motoru ayarı (noindex) ve platform konsolundaki şerit işaretten etkilenmez.

İşaret, ofis hakları tablosunda `org.demo` için kapalı bir kayıttır. Konsolda düğmesi yoktur; canlıda yazmak ayrı onay ve yedek ister:

```sql
-- Aç: şerit bu ofiste kapanır. Beklenen: 1 satır. 0 satır: kısa ad yanlış ya da ofis kurgusal (org.demo açık); kurgusal ofise dokunulmaz
insert into public.org_feature_grants (organization_id, feature_key, enabled, reason)
select id, 'org.demo', false, 'Gerçek ofis: demo şeridi kapalı' from public.organizations where slug = 'OFIS-KISA-ADI'
on conflict (organization_id, feature_key) do update set enabled = false, reason = excluded.reason, expires_at = null
  where not org_feature_grants.enabled;
-- Geri al: şerit yeniden görünür
delete from public.org_feature_grants g using public.organizations o where g.organization_id = o.id and o.slug = 'OFIS-KISA-ADI' and g.feature_key = 'org.demo' and not g.enabled;
```

Sonuç genelde 5–10 dakikada görünür (ofis verisi ve sayfa önbelleği); az açılan sayfa ilk ziyarette eski hâlini gösterebilir. Kurgusal ofisin `org.demo` kaydı ayrıca gerçek kişilere e-posta gitmesini engeller: bu kayıt kapatılmaz ya da silinmez, yanlışlıkla değişirse `enabled = true` geri yazılır.

Örnek ofislerin de kullandığı ortak giriş adresi varsayılan ofise aittir; varsayılan ofis işaretlenirse şerit o giriş sayfasında da görünmez. Panelin "sayfa bulunamadı" ekranı ofisi bilmez, şerit orada her zaman görünür.

## "Yalnız site ve ilan" kipi

Ofis bazında açılır; varsayılan kapalıdır. Konsol › Organizasyonlar › ofis › "Yalnız site ve ilan". Ön koşul: `site_only` paketi (`supabase/ops/site_only/README.md`); uygulanmamışsa düğme görünmez ve hiçbir davranış değişmez.

| Alan | Kipte |
|---|---|
| Müşteri, talep, eşleşme, sunum, randevu, görev, sabah özeti | Kapalı: menüde yok, doğrudan adres açıklama sayfasına gider, sunucu eylemi ve dışa aktarma reddeder, veritabanı yazmaz |
| Site formları (iletişim, ilan, randevu, değerleme, arama talebi) | Yok. Yerinde ofisin yayımladığı telefon ve WhatsApp düğmesi durur; numara yoksa düğme de yoktur |
| İlanda "Açık adres (gizli)" | Alan görünmez, değer reddedilir. Harita noktası ve ada/parsel kalır (ada/parsel doluysa ilan sayfasında görünür) |
| İlan metni | Kişi adı yazılması engellenemez; formda uyarı gösterilir |
| Görüntülenme ve tıklama sayacı | Yazılmaz (ziyaretçinin IP özeti de): uç kaydetmez, veritabanı reddeder. Genel bakış, Analitik ve ilanın yayın adımında sayı yerine kısa açıklama durur; ilan listesinde sütun çıkmaz |
| Hazır yasal metinler (KVKK, gizlilik, çerez, kullanım) | Form, talep kaydı ve sayaç anlatmayan sürüm gösterilir. Ofisin kaydettiği metin değişmez; kiple uyuşmuyorsa panel uyarır. Kip okunamazsa geniş metin gösterilir |
| Site, ilan, fotoğraf, ekip, favori ve karşılaştırma | Aynen çalışır |

Ofiste bu kayıtlardan biri varsa (çöp kutusu dâhil) kip açılmaz, ekranda sayılar görünür, hiçbir kayıt silinmez. Kapalı izin ve özelliklerin tek listesi `src/platform/features/site-only.ts` dosyasındadır; müşteri verisi kullanan yeni bir özellik oraya eklenir (`tests/unit/site-only.test.mjs` denetler).

İşaret okunamazsa sitede form gizlenir, görüntülenme sayılmaz ve sabah özeti gönderilmez. Panel kısa süre müşteri bölümlerini gösterebilir; kayıt yine veritabanında reddedilir.

## Hesapları ayırma (demo için öneri)

Demo kurulumu tek hesapla başladığı için sizin hesabınız hem süper admin hem Örnek Gayrimenkul sahibidir. Ayrım için:
1. Örnek Gayrimenkul paneli › **Kullanıcılar** › **Yeni kullanıcı** › rol **Sahip** ile bu ofise ayrı bir hesap açın.
2. O hesapla giriş yapıp Kullanıcılar listesinde **kendi (KARAY) hesabınızı** ofisten kaldırın.
3. Bundan sonra siz `/platform/giris` ile KARAY konsoluna girersiniz; bu ofisi Organizasyonlar › Örnek Gayrimenkul sayfasından (plan, durum, alan adı) yönetirsiniz.

## Testler

- `tests/security/rls.test.mjs` › "Platform sahibi ↔ kiracı ayrımı" (veritabanı).
- `tests/e2e/owner-separation.spec.ts` › TEST-OWNER-01…08 (uygulama + veritabanı).
- `tests/e2e/karay-branding.spec.ts` › TEST-KARAY-01…15 (marka ve kiracı ayrımı).
- `tests/e2e/site-builder.spec.ts` › TEST-SITE-01…12 (KARAY Web Sitesi Yönetimi; ayrıntı: docs/WEB_SITESI_YONETIMI.md).
