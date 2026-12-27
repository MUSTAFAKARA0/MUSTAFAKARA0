# Abonelik ve organizasyon durumları (OPS-02)

Üç ayrı mekanizma vardır:

| Mekanizma | Neyi belirler | Ne zaman etkin |
| --- | --- | --- |
| `org_plan()` | İlan, kullanıcı ve depolama kotası | Etkin abonelik (`trialing` / `active` / `past_due`) varken; yokken §1'deki bayrağa bağlı |
| `org_entitlement()` | Abonelik aşaması: tam hak, ek süre, kısıtlı, askıda | `platform_settings.enforce_subscription_policy` açıkken |
| `organizations.status` | `suspended` / `cancelled`: panel ve site abonelikten bağımsız kapanır | Her zaman |

`subscriptions.status` değerleri: `trialing`, `active`, `past_due`, `cancelled`, `expired`.

## 1. Kotalar
Limit yalnız **yeni kayıtta** denetlenir: paket düşürülünce mevcut kayıtlar kalır, limitin altına inilene kadar yenisi eklenemez. İlan ve
kullanıcı limiti tetikleyicide, depolama `media_upload_allowed()` içinde denetlenir.

Etkin aboneliği olmayan ofiste sonuç `platform_settings.enforce_subscription_limits` bayrağına bağlıdır: kapalıyken (varsayılan) bu üç
kota uygulanmaz, açıkken üç limit de sıfırdır.

Paket özellikleri (CRM, analitik, PDF, alan adı) kotadan ayrı hesaplanır; etkin aboneliği olmayan ofiste kapanabilir: `supabase/pending/20261208000001_feature_matrix.sql`.

## 2. Abonelik aşamaları (`enforce_subscription_policy` açıkken)
| Durum | Süre | Sonuç |
| --- | --- | --- |
| Deneme | Bitiş tarihine kadar | Tam hak |
| Deneme bitti | 1–30. gün | Ek süre yok; kısıtlı |
| Ödenmiş dönem (`active`, `past_due`, `cancelled`) | Dönem sonuna kadar | Tam hak |
| Ödenmiş dönem bitti | 1–7. gün | Ek süre: tam kullanım, yenileme uyarısı |
| Ödenmiş dönem bitti | 8–30. gün | Kısıtlı |
| `expired` | — | Dönem sonu yazılıysa ödenmiş dönem, değilse deneme kuralı işler |
| Deneme ya da dönem bitti | 31. günden itibaren | Ziyaretçi sitesi askıda |

Kısıtlı aşamada yeni ilan, kullanıcı, medya ve CRM kaydı açılamaz, ilan yayına alınamaz; ziyaretçi sitesi açık kalır, talep ve randevu
formları kapanır. Mevcut kayıtlar okunur ve düzenlenir (`restricted_edit_lock` açıksa düzenleme de kapanır); dışa aktarma, yayından
kaldırma ve kişisel veri silme çalışır. Dönem sonu ve iptal tarihi olmayan `active` abonelik süresizdir; aboneliği olmayan ofis kısıtlı
sayılır. Süreler `paid_grace_days` (7) ve `site_suspend_after_days` (30) ayarlarından gelir. Aşama saklanmaz, her sorguda hesaplanır:
yenilemede haklar kendiliğinden döner. Hiçbir aşamada otomatik veri silme yoktur. Bayrak kapalıyken aşama yalnız hesaplanır.

Bu bölüm geçerli sahip kararıdır (06.12.2026). İptal için verilen D-05 kararı (01.11.2026: dönem sonundan sonra 14 gün salt okunur, sonra
askı) **GEÇERSİZ; yerine 06.12.2026 kararı**.

Panel şeridi: günler ve bayrak `org_entitlement()` dönüşünden okunur. Bayrak kapalıyken ya da ayar okunamadığında metin kısıtlama ve kapanma
söylemez; yalnız dönem sonunu, verinin silinmeyeceğini, indirme önerisini ve ödeme gecikmesinde (okunabildiyse) ek süreyi yazar.

## 3. Veritabanı dosyaları
| Dosya | Ne yapar |
| --- | --- |
| `supabase/pending/20261025000001_quota_lock.sql` | İlan ve üye eklemeleri, sayımdan önce organizasyon başına kilit alır; eşzamanlı istekler limiti aşamaz |
| `supabase/pending/20261025000002_ops02_subscription_limits.sql` | `enforce_subscription_limits` bayrağı (varsayılan kapalı) |
| `supabase/pending/20261026000001_media_quota_lock.sql` | Depolama kotasını, medya kaydı eklenirken organizasyon başına kilitle yeniden denetler |
| `supabase/pending/20261207000001_subscription_entitlements.sql` | Abonelik aşamaları ve `enforce_subscription_policy` bayrağı (varsayılan kapalı) |

Bir dosya `supabase/migrations/` altına taşınırsa `karay_schema_version()` o dosyanın kimliğine güncellenir.

## 4. Testler ve işletim
Kota testleri: `tests/security/subscription-limits.test.mjs` (SL-01…). Bayraklar, etkilenecek organizasyonlar listelendikten sonra platform
yöneticisince açılır. Günlük işlemler (yenileme, ödeme gecikmesi, iptal): [operations/README.md](operations/README.md#süre-dolunca-ne-olur).
