# Abonelik ve paket hakları runbook'u — `supabase/pending/20261207000001_subscription_entitlements.sql` (P1-C, L)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor). CI `scripts/rehearse-runbooks.sh` ile prova eder;
davranış `tests/security/subscription-entitlements.test.mjs` (SE-01…08), `tests/unit/entitlement.test.mjs`.

**Ne yapar:** Onaylı abonelik politikasını veritabanında uygular (06.12.2026 onayı, P1-C). Aşama her sorguda hesaplanır,
saklanmaz; yenilemede haklar hemen döner. Otomatik veri silme yoktur.

| Durum | Aşama | Panel | Ziyaretçi sitesi |
|---|---|---|---|
| Aktif (dönem içinde ya da süresiz, ör. Elvankent) | tam | tam | açık |
| Ücretli dönem bitti, 1–7. gün | ek süre | tam + yenileme uyarısı | açık |
| Ücretli dönem bitti, 8–30. gün | kısıtlı | yeni ilan / kullanıcı / medya / müşteri / talep / randevu / seçki yok; ilan yayına alınamaz | açık, formlar kapalı |
| Ücretli dönem bitti, 31. gün+ | askı | kısıtlı | **askıda** (bakım sayfası; ilanlar herkese açık okumadan düşer) |
| Deneme bitti, 1–30. gün (ek süre yok) | kısıtlı | kısıtlı | açık, formlar kapalı |
| Deneme bitti, 31. gün+ | askı | kısıtlı | askıda |
| Ödeme gecikmesi (past_due) | dönem sonuna kadar tam; sonra yukarıdaki ücretli tolerans | | |
| Bilinmeyen / aboneliksiz / tarihsiz deneme | kısıtlı (sınırsız hak yok) | | açık |

Kısıtlıda **açık kalan:** görüntüleme, dışa aktarma, düzenleme, ilanı yayından kaldırma (arşiv), kayıt/kişisel veri silme.
CRM'siz planda (Başlangıç) randevu ve seçki kaydı açılmaz; herkese açık talep formu her planda çalışır.
Süreler `platform_settings.paid_grace_days` (7) ve `site_suspend_after_days` (30) ile değişir. Ödeme olayları
`subscription_payment_events`'e yazılır (bekleyen / başarısız / iptal / başarılı); aynı olay ikinci kez gelirse abonelik uzamaz.

| Konu | Durum |
|---|---|
| Bağımlılık | J (tenant_hardening) ve C (media_storage_slots) canlıda olmalı (01 DUR verir). C olmadan kısıtlı ofis Storage'a dosya yükleyebilirdi |
| Kod sırası | Serbest: uygulama fonksiyon yoksa eski davranışı sürdürür |
| Mevcut veri | Değişmez; bayrak **kapalı** gelir (davranış aynı) |
| Geri alma | `05_rollback.sql` (ödeme olayı kaydı varsa DURUR; dışa aktarıp `set karay.se_rollback_force = 'evet';` ile geçilir; iş verisi değişmez) |

**Bilinen sınırlar:** Herkese açık medya kovası adresle okunur (askıdaki ofisin daha önce paylaşılmış görsel adresleri açık kalır).
Blog yazısı, sayfa, bölge sayfası ve yönlendirme kısıtlanmaz (onay listesinde yok). Ziyaretçi sitesi 5 dakikaya kadar önbellekten
gelir: askı ve yenileme sitede en geç 5 dk içinde görünür (veritabanı her an doğru). L sonrası `tenant_hardening/04`'ün 4. satırı
HATA gösterir (seçki fonksiyonu L ile güncellendi; doğrulama L/04 8. satırda).

**Sıra:**
1. Taze yedek → 01 (DUR yok) → 02 (sakla) → 03 → 04 (1–6 TAMAM; 1. satır "kapalı").
2. `06_asama_raporu.sql` → her aktif kurumun aşaması. "KISITLANACAK" satırları beklediğin kurumlar mı? (Örn. aboneliği
   girilmemiş bir pilot ofis kısıtlı görünürse önce Platform › Organizasyon › Plan ve abonelik'ten düzelt.)
3. Elvankent "tam hak" olmalı (süresiz aktif). Değilse **açma**, bana bildir.
4. **Açma (sahip onayı):** SQL Editor: `update public.platform_settings set enforce_subscription_policy = true where id;`
   → 04 tekrar: 1. satır "açık". Kabul testi: kısıtlı bir test ofisinde panelde kırmızı uyarı; "Yeni ilan" reddedilir; sitede
   talep formu "çevrimiçi talep kabul etmiyor" der. Tam haklı ofiste hiçbir şey değişmez.
5. **Kapatma (acil durum):** aynı satır `false`. Etki anında; veri değişmez.
