# Konsolda "gerçek ofis" işareti runbook'u — `supabase/pending/20270627000001_real_office_console.sql` (GO)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova
eder; davranış `tests/security/real-office-console.test.mjs` (GO-01…) ile sınanır.

**Ön koşul:** `feature_matrix`, `platform_admin_mfa` canlıda olmalı (01'in 2. ve 3. satırı).

**Ne yapar:** Konsoldaki "Gerçek ofis" düğmesinin veritabanı işlemini ekler. İşaretin kendisi ve etkisi değişmez: demo ortamında o ofisin
sitesinde ve panelinde "DEMO ORTAMI" şeridi kapanır. İlan üstündeki DEMO etiketi ve arama motoru ayarı (noindex) işaretten etkilenmez.

| Konu | Kural |
|---|---|
| Varsayılan | Değişmez. Uygulamak hiçbir ofisi işaretlemez |
| Kim | Yalnız süper yönetici, iki adımlı doğrulanmış (aal2) oturumda; denetim fonksiyonun içindedir |
| Onay | Ofisin kısa adı yazılır; veritabanı da karşılaştırır (`confirmation_required`) |
| Kurgusal ofis | `org.demo` açık olan ofis değiştirilemez (`fictional_office`) |
| İşlem kaydı | `organization.real_office_marked`, `organization.real_office_unmarked`; kişisel veri yazılmaz |
| Kod sırası | Serbest. Fonksiyon yokken konsolda düğme görünmez, işaret eskisi gibi okunur |
| Geri alma | `05_rollback.sql` yalnız fonksiyonu kaldırır; konulmuş işaretler kalır |

**Sıra:** Taze yedek → `01` (DUR yok) → `02` (sakla) → `03` → `04` (1–2 TAMAM; 3–4 `02` ile aynı).
