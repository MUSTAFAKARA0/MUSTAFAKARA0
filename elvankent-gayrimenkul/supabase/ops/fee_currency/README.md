# Aidat ve depozitonun para birimi — `supabase/pending/20270623000001_fee_currency.sql`

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova
eder; davranış `tests/security/fee-currency.test.mjs` ile sınanır. **Canlıya uygulanmadı.**

| Konu | Kural |
|---|---|
| Ne ekler | `properties` tablosuna `dues_currency` ve `deposit_currency` (₺, $ ya da €). İlanın fiyat para biriminden ayrı seçilir |
| Var olan ilan | İki tutar da ₺ kalır; panel bugüne kadar bu alanları ₺ işaretiyle aldı. Fiyatı dövizli olup aidatı ya da depozitosu yazılı ilanların sayısı `01`in 5. satırındadır; tutarı döviz olarak yazmış ofis ilanı açıp para birimini seçer |
| Yetki | Değişmez; ilanı düzenleyebilen bu iki alanı da düzenler |
| Bağımlılık | Yok |
| Kod sırası | Serbest. Eski kod sütunları okumaz; yeni kod sütun yokken seçim göstermez ve tutarları ₺ yazar |
| Kesinti | Kısa tablo kilidi; tablo yeniden yazılmaz |
| Geri alma | `05_rollback.sql`, ₺ dışında yazılmış aidat ya da depozito varken **DURUR** |

**Sıra:** Taze yedek → `01` (DUR yok) → `02` (sakla) → `03` → `04` (1 ve 2 TAMAM; ilan sayıları `02` ile aynı).
Sonra panelde kiralık bir ilanda depozitonun para birimini seçin; ilan sayfasında aynı işaret görünür.
