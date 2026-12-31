# İlanın videosu ve sanal turu — `supabase/pending/20270624000001_listing_embeds.sql`

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova
eder; davranış `tests/security/listing-embeds.test.mjs` ile sınanır. **Canlıya uygulanmadı.**

| Konu | Kural |
|---|---|
| Ne ekler | `properties` tablosuna `video_ref` (YouTube, Vimeo) ve `tour_ref` (Matterport). Adres değil, site adı ve kimlik saklanır |
| Var olan ilan | İkisi de boştur; ilan sayfası değişmez |
| Biçim | İki sütunda CHECK kısıtı: başka site, ham adres ya da kod yazılamaz. İzinli site listesi değişirse kısıt, `src/modules/properties/embeds.ts` ve `src/lib/csp.ts` birlikte değişir |
| Yetki | Değişmez; ilanı düzenleyebilen ikisini de düzenler, ziyaretçi yalnız yayındaki ilanınkini okur |
| Bağımlılık | Yok |
| Kod sırası | Serbest. Eski kod sütunları okumaz; yeni kod sütun yokken alanı ve bölümü göstermez |
| Kesinti | Kısa tablo kilidi; tablo yeniden yazılmaz |
| Geri alma | `05_rollback.sql`, video ya da sanal tur yazılmış ilan varken **DURUR** |

**Sıra:** Taze yedek → `01` (DUR yok) → `02` (sakla) → `03` → `04` (1 ve 2 TAMAM; toplam ilan sayısı `02` ile aynı).
Sonra panelde bir ilanın Fotoğraflar adımına bir YouTube bağlantısı ekleyin; ilan sayfasında **Video** bölümü görünür.
