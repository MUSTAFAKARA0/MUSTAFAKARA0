# KVKK veri azaltma (PM)

`supabase/pending/20270614000005_privacy_minimize.sql` — KV-IP ve KV-MASK bulguları.

**KV-IP.** `submit_lead`, iletişim formu ve randevu isteği olayını `property_events.session_hash` sütununa talebin IP özetiyle
yazıyordu. Özet günlük değişmez ve `leads.ip_hash` ile aynıdır; müşteri anonimleştirilse de olayda kalıyordu. Artık bu iki olay
türünde sütun boş yazılır; mevcut değerler bir kez silinir.

**KV-MASK.** Denetim kaydının `actor_label` (adı olmayan üye) ve `target_label` (davetler) alanları tam e-posta içeriyordu. Yeni
kayıtlarda adres `a***@ornek.com` biçiminde yazılır.

| Konu | Durum |
|---|---|
| Hız sınırı | Değişmez: form sınırı `leads.ip_hash`'e, olay sınırı `track_event`'in günlük özetine, davet / şifre sınırları denetim kaydının `action`, `target_id` ve `ip_hash` alanlarına bakar |
| Analitik | Değişmez: tekil ziyaretçi yalnız `view` olaylarından sayılır; form sayısı `property_stats`'tadır |
| Denetim ekranı | Yeni davet kaydı tam adresle aranamaz (alan adı ya da `a***@…` ile aranır); kişi `actor_id` / `target_id` ile izlenir |
| Mevcut denetim kayıtları | Değişmez; 730 gün temizliğiyle düşer. Geçmişin maskelenmesi ayrı bir sahip kararıdır |
| Kapsam dışı | `leads.ip_hash` ve `audit_logs.ip_hash` sabit özet olarak kalır (hız sınırı kullanır); saklama süresi ayrı iştir |
| Bağımlılık | Yalnız ana migration'lar; başka bekleyen dosyaya bağlı değil. Uygulama kodu değişmez |
| Geri alma | `05_rollback.sql`; silinen özetler ve maskeli etiketler geri gelmez |

Sıra: taze yedek → `01` (DUR yok) → `02` (sakla) → `03` → `04` (1–3 TAMAM).

Testler: `tests/security/privacy-minimize.test.mjs` (PM-01…05).
