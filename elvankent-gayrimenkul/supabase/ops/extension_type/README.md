# Elle dönem uzatmanın türü runbook'u — `supabase/pending/20270618000001_extension_type.sql` (UT)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova
eder; davranış `tests/security/extension-type.test.mjs` (UT-01…) ile sınanır. **Canlıya uygulanmadı.**

**Sorun:** Elle uzatma "başarılı ödeme" satırını tutarsız yazar. Aynı satır ücretsiz uzatma da olabilir, havale de; ofis silinirken
hangisinin ödeme sayılacağı bilinemez.

**Ne yapar:** Ödeme satırına tür sütunu ekler ve türü zorunlu isteyen `platform_extend_subscription_typed` fonksiyonunu kurar.

| Konu | Kural |
|---|---|
| Tür | `free` (ücretsiz, ödeme sayılmaz) ya da `bank_transfer` (havaleyle ödendi). Boş ya da başka değer: `extension_type_required`, hiçbir satır yazılmaz |
| Kim çağırır | Yalnız iki adımlı doğrulanmış (aal2) süper yönetici. Türsüz eski `platform_extend_subscription` oturuma **kapanır**; yalnız yeni fonksiyon içeriden çağırır |
| Uzatma kuralları | PX ile aynı (tarih, not, askıdaki ofis, kilit); PX gövdesi değişmez |
| Tek işlem | Uzatma, tür ve işlem kaydı (`subscription.extension_type`) birlikte yazılır ya da hiçbiri yazılmaz |
| Tutar | **Alınmaz.** Havaleyle ödenen satır da tutarsız kalır |
| Eski satırlar | Türü boş kalır, tahmin edilmez. Yalnız işlem kaydında türü yazılı olanlar satıra taşınır |
| Kod sırası | **Önce kod, sonra bu paket.** Eski konsol sürümü türsüz fonksiyonu çağırır; paket önce uygulanırsa uzatma hata verir (veri bozulmaz) |
| Uygulanmadan önce | Konsol seçimi yine zorunlu tutar ve türü yalnız işlem kaydına yazar; ekran bunu söyler. İşlem kaydı 2 yıl sonra temizlenir |
| PX yeniden kurulursa | PX'in `03`'ü eski fonksiyonu oturuma yeniden açar; ardından bu paketin `03`'ü de çalıştırılır (`04`'ün 2. satırı gösterir). Bu paketten sonra PX'in kendi `04`'ünün yetki satırı bilerek HATA verir |
| Geri alma | `05_rollback.sql` sütunu ve fonksiyonu kaldırır, eski fonksiyonu açar. Tür işlem kaydında durur. İşlem kaydı temizlenmiş tür varsa **DURUR**. PX geri alınacaksa önce bu paket geri alınır |

**Sıra:** Taze yedek → `01` (DUR yok) → `02` (sakla) → `03` → `04` (1–4 TAMAM; 5. satır `02` ile aynı).
