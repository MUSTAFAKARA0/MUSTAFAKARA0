# Abonelik ve organizasyon durumları (OPS-02)

Abonelik durumu **yetkiyi değil kotayı** belirler; siteyi ve paneli organizasyon durumu kapatır.

- `subscriptions.status`: `trialing`, `active`, `past_due`, `cancelled`, `expired`
- `organizations.status`: `active`, `suspended`, `cancelled`

## 1. Limitler
`org_plan(org)` etkin aboneliğin (`trialing` / `active` / `past_due`) paket satırını döndürür. İlan ve kullanıcı limiti tetikleyicide, depolama
`media_upload_allowed` içinde denetlenir. Limit yalnız **yeni kayıtta** uygulanır: paket düşürülünce mevcut kayıtlar kalır, limitin altına
inilene kadar yenisi eklenemez. `platform_settings.enforce_subscription_limits` açıkken etkin aboneliği olmayan ofis sıfır limit alır.

## 2. Durum tablosu
| Durum | Panel okuma | Yeni ilan / üye / yükleme | Mevcut kaydı düzenleme | Dışa aktarma |
| --- | --- | --- | --- | --- |
| `trialing`, `active` | Evet | Paket limitine kadar | Evet | Evet |
| `past_due` | Evet | Paket limitine kadar | Evet | Evet |
| `cancelled`, `expired` (limit bayrağı açık) | Evet | Hayır | Evet | Evet |
| organizasyon `suspended` | Hayır | Hayır | Hayır | Platform yöneticisi aracılığıyla |

Yeniden etkinleştirmede haklar geri gelir, veri değişmez. Abonelik hiçbir aşamada veriyi otomatik silmez. Ek süre ve kısıtlı aşamanın
ayrıntısı: [BILLING_ARCHITECTURE.md](BILLING_ARCHITECTURE.md).

## 3. Veritabanı dosyaları ve testler
| Dosya | Ne yapar |
| --- | --- |
| `supabase/pending/20261025000001_quota_lock.sql` | İlan ve üye eklemeleri, sayımdan önce organizasyon başına kilit alır; eşzamanlı istekler limiti aşamaz |
| `supabase/pending/20261025000002_ops02_subscription_limits.sql` | `enforce_subscription_limits` bayrağı (varsayılan kapalı) |
| `supabase/pending/20261026000001_media_quota_lock.sql` | Depolama kotasında aynı kilit |

Testler: `tests/security/subscription-limits.test.mjs` (SL-01…).

## 4. İşletim
Bayraklar, etkin aboneliği olmayan organizasyonlar listelendikten sonra platform yöneticisince açılır.

## 5. Ürün kuralları
- **Ödeme gecikmesi:** 7 takvim günü ek süre; site ve panel çalışır.
- **İptal:** ödenmiş dönemin sonuna kadar tam erişim, ardından 14 gün salt okunur erişim, sonra askı.
- **Veri:** otomatik silme yapılmaz.
