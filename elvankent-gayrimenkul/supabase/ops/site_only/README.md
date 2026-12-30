# "Yalnız site ve ilan" kipi runbook'u — `supabase/pending/20270617000001_site_only.sql` (SO)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova
eder; davranış `tests/security/site-only.test.mjs` (SO-01…) ile sınanır.

**Ön koşul:** `feature_matrix`, `customer_management`, `search_criteria`, `tasks_today` canlıda olmalı (01'in 3. satırı).

**Ne yapar:** Ofis bazında açılan bir işaret (`org.site_only`) ekler. İşaretli ofiste müşteri, talep, randevu, seçki (sunum), arama
kriteri, görev ve müşteri etiketi **eklenemez**; ilanın gizli açık adres notu yazılamaz. Görüntülenme olayı ve ziyaretçinin IP özeti de
yazılmaz, sayaç artmaz. Site, ilan, fotoğraf ve ekip işleri değişmez.

| Konu | Kural |
|---|---|
| Varsayılan | Kapalı. Uygulamak hiçbir ofisi işaretlemez; kaydı olmayan ofiste davranış aynıdır |
| Nerede uygulanır | Tabloda tetikleyici: panel, doğrudan API, veritabanı fonksiyonları ve sunucu anahtarı aynı kurala takılır (`site_only_mode`) |
| Açma / kapama | Yalnız süper yönetici: konsol › Organizasyonlar › ofis › "Yalnız site ve ilan". İşlem kaydına yazılır |
| Ofiste kayıt varsa | Açılmaz (`site_only_has_records`); ekranda sayılar gösterilir. Çöp kutusundaki kayıt da sayılır. Hiçbir kayıt silinmez |
| Güncelleme ve silme | Var olan satırda engellenmez (kişisel veri silme yolu kapanmasın) |
| Kod sırası | Serbest. Fonksiyon yokken konsol kipi açtırmaz, uygulama bugünkü gibi çalışır. **31.12.2026'dan sonraki kod bu paketi kurulu varsayar**: paket geri alınırsa ilgili konsol işlemi hata verir ve hiçbir şey yazmaz; önce eski uygulama sürümüne dönülür. |
| Geri alma | `05_rollback.sql`; işaretli ofis varken DURUR |

**Eski sayaç kayıtları:** kip açılmadan önce yazılmış görüntülenme olayları silinmez, kipin açılmasını da engellemez.

**Sınır:** ilan başlığına, açıklamasına ya da görsele yazılan kişi adı teknik olarak engellenemez.

**Sıra:** Taze yedek → `01` (DUR yok) → `02` (sakla) → `03` → `04` (1–4 TAMAM; 5. satır `02` ile aynı).
