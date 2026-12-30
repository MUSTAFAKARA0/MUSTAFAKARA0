# Havale iadesi, dönemi ileri alan yollar ve platform yöneticisinin kimliği — `supabase/pending/20270619000001_payment_refund.sql` (IK)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova
eder; davranış `tests/security/payment-refund.test.mjs` (IK-01…) ile sınanır. **Canlıya uygulanmadı.**

| Konu | Kural |
|---|---|
| İade | Yalnız geçerli türü "havaleyle ödendi" olan elle uzatmaya. Tutar (KDV dahil, TL) ve tarih zorunlu, belge numarası isteğe bağlı; doğrulama ödemeyle aynıdır (IBAN ve kart numarası reddedilir) |
| Sınır | Geçerli iadelerin toplamı ödemenin geçerli tutarını aşamaz; eşzamanlı iki iade sırayla denetlenir. Tarih ödeme gününden önce ve gelecekte olamaz |
| Ödeme düzeltmesi | Tutar iade toplamının altına inemez, ödeme tarihi ilk iadeden sonraya alınamaz, iadesi olan ödeme ücretsize çevrilemez |
| İade düzeltmesi | Ayrı satırdır (yeni değerler, neden, kim, ne zaman). Yanlış ödemeye girilen iade "geçersiz" sayılabilir; o zaman toplama girmez ve ofise görünmez |
| Dönem | İade abonelik dönemini **değiştirmez** |
| Değişmezlik | İade satırı sunucu anahtarıyla da güncellenemez, silinemez. Yalnız `ofis:sil` ve `ofis:saklanan` işlem içinde izin yazarak siler |
| Dönemi ileri alan yollar | "Plan ve abonelik" ve "Deneme / pilot bitişi" dönem sonunu Türkiye günü olarak ileri alıyorsa tür zorunludur; ödeme satırı aynı işlemde yazılır. İleri almıyorsa sorulmaz. Türsüz eski `platform_set_org_plan` ve `platform_set_trial_end` oturuma **kapanır**. `platform_apply_payment_event` de kapanır (seçimsiz dönem yazardı); yalnız sunucu anahtarı ve "Dönemi uzat" fonksiyonunun içi çağırır |
| "Ödeme gecikmiş" ataması | Tür sorulmaz. Ek süre aynı dönem için bir kez verilir: işlemeye başlamışsa ilk başlangıcı korunur (yeni satırın dönem sonuna yazılır), yoksa atama anında başlar |
| Yönetici adı | Platform işleminde `audit_logs` satırında "KARAYS" yazar, kimlik boştur. Gerçek kişi `audit_platform_actors` tablosundadır; konsol oradan okur. Var olan satırlar da taşınır |
| Yazanı olan ödeme satırı | Ofise kapanır; ofis aynı satırları `office_payments()` ile yazansız ve geçerli iadeleriyle okur |
| Ofis ne görür | İadenin geçerli tutarı ve tarihi. Belge numarası, neden, düzeltme ve yazan görünmez |
| Kod sırası | **Önce kod, sonra bu paket.** Kod yayında, paket uygulanmamışken dönemi ileri alan plan ve deneme işlemi ile iade **kapalıdır**, ekran nedenini söyler; ileri almayan plan değişikliği çalışır. **31.12.2026'dan sonraki kod bu paketi kurulu varsayar**: paket geri alınırsa ilgili konsol işlemi hata verir ve hiçbir şey yazmaz; önce eski uygulama sürümüne dönülür. |
| Başka paket yeniden kurulursa | UT, ST, H ya da `payment_provider`'ın `03`'ü yeniden çalıştırılırsa bu paketin `03`'ü de çalıştırılır (`04`'ün 2. satırı gösterir). Bu paketten sonra ST ve H'nin kendi `04`'lerinin yetki satırı bilerek HATA verir; aynı nedenle `payment_extension/04`'ün 2. satırı da `extension_type`'tan sonra HATA verir |
| Geri alma | `05_rollback.sql` tek iade varsa **DURUR**. Yoksa yönetici adlarını işlem kaydına geri yazar ve ofise yeniden açar. UT, ST ya da H geri alınacaksa önce bu paket geri alınır |

**Sıra:** Taze yedek → `01` (DUR yok) → `02` (sakla) → `03` → `04` (1–6 TAMAM; ödeme ve işlem kaydı sayısı `02` ile aynı).
