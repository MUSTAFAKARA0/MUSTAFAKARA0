# Formlar ve hız sınırları (FS) runbook'u — `supabase/pending/20270615000002_form_safety.sql`

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova eder;
davranış `tests/security/form-safety.test.mjs` ile sınanır.

**Ön koşul:** `search_criteria` (20261222000001). `privacy_minimize` ve `presentation_request_assign` ile sırası serbesttir.

## Kural

- **Var olan müşteri kartı herkese açık formla değişmez.** Telefon ya da e-posta eşleşen talep yine o müşteriye bağlanır; ama kartın telefonu,
  e-postası ve KVKK onay tarihi formdan yazılmaz. Formda yazılan ve karttan farklı olan ad / telefon / e-posta ile bu gönderimin onay zamanı talebin
  `details` alanında durur (`submitted_name`, `submitted_phone`, `submitted_email`, `submitted_consent_at`). Anonimleştirme bunları da siler.
- Yeni müşteri eskisi gibi, onay tarihiyle açılır.
- **Hız sınırları eşzamanlı isteklerde de geçerlidir** (ofis formu, arama formu, KARAYS formu, şifre sıfırlama). Sınır değerleri değişmez.

**Etkisi:** kartında e-posta olmayan müşteri formda e-posta yazarsa adres karta kendiliğinden eklenmez; danışman talepte görür ve doğrulayıp ekler.

## Adımlar

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; `DUR` satırı olmamalı |
| Durum kaydı | `02_save_state.sql` | Yalnız okur; çıktıyı saklayın |
| Uygulama | `03_apply.sql` | Tek işlem; yalnız dört fonksiyonun tanımı değişir, tablo kilidi ve kayıt değişikliği yok |
| Son kontrol | `04_postflight.sql` | Yalnız okur; 1. satır `TAMAM`, hiçbir satırda `HATA` yok |
| Geri alma | `05_rollback.sql` | Dört fonksiyon önceki tanımına birebir döner; kayıt silinmez |

**Kod sırası serbest.** Yeni uygulama talep sayfasında `submitted_*` alanlarını "doğrulanmadı" etiketiyle gösterir; eski uygulama bu alanları göstermez
ama saklar. Bu yüzden uygulamanın hemen ardından yayımlanması önerilir.

**Geri alma:** `05` önceki davranışları geri açar; yalnız gerçek bir sorun varsa çalıştırılır.

**Beklenen fark:** `canli_fonksiyon_teshis.sql` dört gövdeyi FARKLI gösterir.
