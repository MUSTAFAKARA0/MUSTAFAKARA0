# Elle dönem uzatma runbook'u — `supabase/pending/20270426000001_payment_manual_extension.sql` (P6-2, PX)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor). CI `scripts/rehearse-runbooks.sh` ile prova eder;
davranış `tests/security/payment-extension.test.mjs` (PX-01…06) ile sınanır.

**Ne yapar:** Konsoldaki "Dönem uzat" formunun veritabanı fonksiyonunu ekler: `platform_extend_subscription(org, period_end, note)`.
Havale / EFT ile alınan ödemenin konsoldaki karşılığıdır. **Gerçek tahsilat yoktur**, sağlayıcıya bağlanılmaz, tutar alınmaz.

| Konu | Kural |
|---|---|
| Kim çağırır | Yalnız **aal2 oturumlu süper yönetici** (`is_super_admin()` **ve** `session_aal() = 'aal2'`; MFA zorunluluğu kapalı olsa bile aal1 reddedilir). service_role, SQL Editor ve ofis kullanıcıları çağıramaz |
| Olay | Olay kimliğini sunucu üretir (`manual-ext-<uuid>`); `platform_apply_payment_event('manual', …, 'payment_succeeded', now(), …)` ile uygulanır (PP ile aynı tekillik, kurum kilidi ve durum kuralları) |
| Tarih | Yalnız ileri: şimdiden ve mevcut dönem sonundan sonra, en çok 400 gün ileride. Süresi bitmiş / iptal edilmiş abonelik uzatılmaz (plan atamasıyla yenilenir) |
| Etki | Deneme ve ödeme gecikmesi `active` olur; süresiz aktif abonelik dönem sonu kazanır; dönem sonunda iptal planı, uzatmadan önceyse kalkar (PP kuralı). Uygulama `applied` dönmezse işlem bütünüyle geri alınır |
| Denetim | `audit_logs` `subscription.extended`: olay kimliği, eski / yeni dönem sonu, eski durum, notun **varlığı**. Not metni denetime yazılmaz; varsa yalnız süper yöneticinin gördüğü KARAYS notlarına eklenir. Not en çok 500 karakter; denetim karakteri ve yön denetim karakteri (U+202A–202E, U+2066–2069) reddedilir |

| Konu | Durum |
|---|---|
| Bağımlılık | PP (payment_provider) canlıda olmalı ve olay uygulama gövdesi incelenen sürümle aynı olmalı (gövde özeti `12150da0406bdfc43cae7cd1455cc10f`: süper yönetici dalı aal2 ister; 01 / 03 DUR verir) |
| Değişmeyen | `platform_apply_payment_event`, `platform_record_payment_event`, `platform_set_org_plan`, ödeme olayı okuma kuralı, `accept_online_payments`, `enforce_*` bayrakları |
| Mevcut veri | Güncellenmez (yalnız fonksiyon eklenir) |
| Kod sırası | Serbest: fonksiyon yokken konsol formu "henüz etkin değil" der, hiçbir şey yazılmaz |
| Geri alma | `05_rollback.sql` yalnız fonksiyonu kaldırır; yazılmış olaylar, notlar ve denetim kayıtları kalır (veri durağı gerekmez). **PP geri alınacaksa önce bu betik** |

**Sıra:** Taze yedek → 01 (DUR yok) → 02 (sakla) → 03 → 04 (1–4 TAMAM; 5. satır 02 ile aynı sayılar).
