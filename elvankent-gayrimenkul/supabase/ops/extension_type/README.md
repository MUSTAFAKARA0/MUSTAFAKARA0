# Elle dönem uzatmanın türü ve ödeme bilgisi runbook'u — `supabase/pending/20270618000001_extension_type.sql` (UT)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova
eder; davranış `tests/security/extension-type.test.mjs` (UT-01…) ile sınanır. **Canlıya uygulanmadı.**

**Sorun:** Elle uzatma "başarılı ödeme" satırını tutarsız yazar. Aynı satır ücretsiz uzatma da olabilir, havale de.

| Konu | Kural |
|---|---|
| Tür | `free` (ücretsiz, ödeme sayılmaz) ya da `bank_transfer` (havaleyle ödendi). Boş ya da başka değer reddedilir |
| Havale | KDV dahil toplam tutar (TL, 0,01–1.000.000,00, en çok iki kuruş hanesi) ve ödeme tarihi (2020 – bugün, Türkiye günü) **zorunlu**; dekont / fatura numarası isteğe bağlı |
| Ücretsiz | Tutar, tarih ya da numara gönderilirse **reddedilir** (`free_with_payment`); hiçbir şey yazılmaz |
| Kişisel bilgi | Numara, not ve düzeltme nedeni IBAN'a ya da kart numarasına benziyorsa reddedilir. Kart denetimi 13–19 haneli bitişik sayılara Luhn uygular: yalnız rakamdan oluşan bu uzunluktaki gerçek dekont numaralarının yaklaşık onda biri de reddedilir; alan isteğe bağlıdır, boş bırakılabilir. Gönderenin adı için alan yoktur; serbest metindeki adı betik tanıyamaz, ekran uyarır |
| Düzeltme | Özgün satır değişmez. `platform_correct_extension` sıra numaralı ayrı satır ekler: yeni değerler, neden, kim, ne zaman. Dönemi uzatmaz. Son düzeltme geçerlidir. Ekrandaki sıra eskiyse `correction_conflict` |
| Değişmezlik | Türü yazılı satır ve düzeltmeler sunucu anahtarıyla da güncellenemez, silinemez; bu kayıtları olan ofis satırı da silinemez. Yalnız `ofis:sil` ve `ofis:saklanan`, silinen ofisin kimliğini işlem içinde `karays.ofis_silme` ayarına yazar. Veritabanının sahibi (`postgres`) bu ayarı elle de yazabilir |
| Kim yazar | Yalnız iki adımlı doğrulanmış (aal2) süper yönetici. Türsüz eski `platform_extend_subscription` oturuma **kapanır** |
| Ofis ne görür | Sahip, abonelik sayfasında (ve `extension_payments()` ile) yalnız geçerli türü, tutarı, ödeme tarihini ve dönem sonunu görür. Kaydın düzeltildiğini, eski değeri, belge numarasını, nedeni ve yazanı ne ekranda ne doğrudan API'de görür: türü yazılı satır ve aşağıdaki iki işlem kaydı ofis üyesine iki sınırlayıcı okuma kuralıyla kapalıdır. Uzatmanın kendisi (`subscription.extended`: yeni dönem sonu) ofisin işlem kaydında görünür; uzatanın adı yerine "KARAYS" yazılması `payment_refund` paketiyle gelir |
| İşlem kaydı | `subscription.extension_type` ve `subscription.extension_corrected`: olay ve tür; tutar, tarih ve numara yazılmaz. Yalnız iki adımlı doğrulanmış süper yönetici okur |
| Eski satırlar | Türü boş kalır, tahmin edilmez, güncellenmez |
| Kod sırası | **Önce kod, sonra bu paket.** Kod yayında, paket uygulanmamışken **elle dönem uzatma kapalıdır** ve ekran nedenini söyler. **31.12.2026'dan sonraki kod bu paketi kurulu varsayar**: paket geri alınırsa ilgili konsol işlemi hata verir ve hiçbir şey yazmaz; önce eski uygulama sürümüne dönülür. |
| PX yeniden kurulursa | PX'in `03`'ü eski fonksiyonu oturuma yeniden açar; ardından bu paketin `03`'ü de çalıştırılır (`04`'ün 2. satırı gösterir). Bu paketten sonra PX'in kendi `04`'ünün yetki satırı bilerek HATA verir |
| Geri alma | `05_rollback.sql` türü yazılı tek uzatma varsa **DURUR**. PX geri alınacaksa önce bu paket geri alınır. `payment_refund` kuruluysa bu paketin `05`'i durur: önce o geri alınır |

**Sıra:** Taze yedek → `01` (DUR yok) → `02` (sakla) → `03` → `04` (1–6 TAMAM; 7–9. satırlar `02` ile aynı).
