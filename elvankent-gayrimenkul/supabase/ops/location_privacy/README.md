# Konum gizliliği (KG) runbook'u — `supabase/pending/20270615000001_location_privacy.sql`

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova eder;
davranış `tests/security/location-privacy.test.mjs` (KG-01…13), `tests/security/location-privacy-sinir.test.mjs` (KG-14…20) ve `tests/e2e/location-privacy.spec.ts` ile sınanır.

**Ön koşul:** yok. Yalnız temel şemaya (20260926000003, 20260926000006) ve pgcrypto'ya dayanır; diğer bekleyen paketlerden bağımsız uygulanır.

## Kural

| Konu | Davranış |
|---|---|
| Yaklaşık konum | Yayın noktası gerçek noktanın 50–300 m uzağındadır (`04` 7. satır denetler); haritadaki 300 m daire gerçek noktayı kapsar |
| Kararlılık | İstekte, kayıtta, küçük düzeltmede, kopyada ve aynı ofisin aynı yerdeki ilanlarında nokta değişmez |
| Kim okur | Yayın noktasının kaynağını (`location_anchors`, `location_anchor_links`) hiçbir API rolü okuyamaz |
| "Sitede gösterim" değişimi | Yayın noktası **aynı güncellemede** yeniden hesaplanır (panel, API, sunucu). Mahalle / ilçe değişince merkez de izler |
| Noktası girilmemiş ya da yarım (tek koordinatlı) kayıt | Mahalle (yoksa ilçe) merkezi yayımlanır. `03` ve gösterim değişimi ofisin seçimini korur; koordinatsız konum kaydı yazılırsa gösterim "Sadece mahalle" olur. Konum kaydı ve yayın noktası hiç yoksa nokta üretilmez |
| Ada / parsel | `property_parcels` tablosunda, yalnız ilanın ofisinin üyesi okur. `properties.block_no` / `parcel_no` yalnız giriş kapısıdır: `null` dokunmaz, `''` siler, dolu değer taşınır; sütun boş kalır. Uygulama, yayındaki ilanın dolu değerini yalnız ilan sayfasında (sunucu çizimi) gösterir |
| Kilit sırası | Konum kaydı → ilan. İlanı yazan işlem konum kaydını beklemez; iki yönden eşzamanlı yazma karşılıklı kilitlenmez (KG-18) |

**Sınır:** ilan başlığına, açıklamasına ya da fotoğrafın içine yazılan adres bu paketin konusu değildir.

## Var olan kayıtlar

`03` aynı işlemde bütün ilanların yayın noktasını ofisin **ilandaki seçimine göre** yeniden üretir, konum kaydını eşitler ve ada / parseli taşır.
`updated_at`, denetim kaydı ve eşleştirme etkilenmez; çöp kutusundaki ilan da güncellenir. Etkilenecek kayıt sayıları `01`'dedir (yalnız sayı, koordinat
yazmaz). 7. satırda sayılan tek koordinatlı kayıtlarda nokta panelde yeniden seçilmelidir. **11. satır 0 değilse** `03`'ten önce sahibe sorulur.

## Adımlar

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; `DUR` satırı olmamalı |
| Durum kaydı | `02_save_state.sql` | Yalnız okur; çıktıyı saklayın |
| Uygulama | `03_apply.sql` | Tek işlem. İlan ve konum tablosuna **yazma** işlem boyunca bekler (yerelde 12 ilanda saniyenin altında, 20.000 ilanda 10–12 sn; deyim sınırı 30 sn); site okuması sürer. 3 sn içinde kilit alınamazsa hiçbir şey değişmez |
| Son kontrol | `04_postflight.sql` | Yalnız okur; 1–10. satır `TAMAM`. `05`'ten sonra çalıştırılırsa `HATA` gösterir (paket uygulanmış değildir) |
| Geri alma | `05_rollback.sql` | Aşağıda |

**Uygulama sürümü:** eski sürüm bu paketle çalışır; tek fark, arsa ilanının ada / parsel alanının panelde yeni sürüme kadar **boş görünmesidir** (kayıtlı değer
silinmez). Yeni sürüm, paketten önceki şemayla da çalışır.

**Önbellek:** site ilan verisini 5 dakikaya kadar önbellekten sunar. `03`'ten sonra 10 dakika bekleyip bir ilan sayfasını iki kez yenileyerek denetleyin.

**Geri alma:** `05` bütün yaklaşık ilanları mahalle merkezine alır. Ada / parsel kapalı kalır, gösterim değişimi işlemeyi sürdürür, ofisin seçimi ve konum
kaydı değişmez. Bu durumda haritadaki daire gerçek yeri kapsamayabilir. `03` yeniden çalıştırılınca **aynı** yayın noktaları geri gelir.

**Demo ve yeni kurulum:** `supabase/demo/*` dosyaları `supabase/migrations`'tan üretilir (`npm run demo:sql`). Yeni kurulumun ve demo projesinin kurulum adımlarına
bu runbook da dahildir. Demo ilanlarının adresleri kurmacadır.

**Beklenen fark:** sonrasında `canli_sema_denetimi.sql` ve `canli_fonksiyon_teshis.sql` bu paketin fonksiyonlarını, tablolarını ve tetikleyicilerini FARKLI / fazla
gösterir; bu paketin amacıdır.
