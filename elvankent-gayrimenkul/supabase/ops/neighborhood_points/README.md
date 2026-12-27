# Mahalle noktaları runbook'u — `supabase/pending/20270622000001_neighborhood_points.sql` (MN)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır. CI `scripts/rehearse-runbooks.sh` ile yerel veritabanında prova eder;
davranış `tests/security/neighborhood-points.test.mjs` ile sınanır. **Canlıya uygulanmadı.**

| Konu | Durum |
|---|---|
| Değişen | Etimesgut'ta 8, Sincan'da 4 mahallenin noktası (enlem ve boylam) boşaltılır. Harita bu mahallelerde, noktası olmayan öteki mahallelerdeki gibi, ilçe merkezini "Yaklaşık: ilçe merkezi" yazısıyla gösterir. "Sadece mahalle" gösterilen kayıtlı ilanlar bunun dışındadır (Bilinen sınır) |
| Değişmeyen | Mahalle adı, adresi, türü ve kimliği; ilanlar ve kendi konumları, müşteri ölçütleri, bölge sayfaları. 03 işlem içinde karşılaştırır, fark varsa hepsini geri alır |
| Kapı | Her satır il, ilçe, adres ve bugünkü noktanın md5 özetiyle bulunur. Biri tutmazsa 03 durur, hiçbir şey değişmez |
| Bağımlılık | `location_data` (canlıda uygulanmış). `extension_type`, `payment_refund`, `listing_fields`, `site_only` ve `site_closed_guard` gerekmez; onlardan önce de sonra da uygulanabilir |
| Sıra | Bekleyen paketlerin **sonuncusu** |
| Kod sırası | Yok; uygulama noktası olmayan mahalleyi bugün de destekler |
| Kesinti | Yok. İlan kaydetme beklemez; yalnız mahalle listesine yazan bekler. `lock_timeout` 3 sn, aşılırsa hiçbir şey değişmez |
| Geri alma | `05_rollback.sql` eski noktaları `neighborhood_points_log` tablosundan yazar, sonra tabloyu kaldırır. Tablo istemciye ve sunucu anahtarına kapalıdır. Paket uygulanmışken konumu yeniden kaydedilen "Sadece mahalle" ilanının yayın noktası ilçe merkezinde kalır; konum yeniden kaydedilince mahalle noktasına döner |

Betiklerde koordinat yoktur. `02` çıktısı 12 mahallenin bugünkü noktasını taşır: **depo dışında** saklayın.

**Sıra:** taze yedek → 01 (DUR yok; 9. satır 0 değilse önce Bilinen sınır için karar) → 02 (sakla) → 03 → 04 (1–7, 02 ile aynı; 9 ve 10 TAMAM). Listeler en geç 1 saat içinde yenilenir (önbellek).

## Bilinen sınır

Sitede "Sadece mahalle" gösterilen ilanın yayın noktası ilan kaydında tutulur ve bu paket onu değiştirmez: ilanın konum bölümü
(adres dahil), mahallesi ya da gösterimi kaydedilene kadar harita eski mahalle noktasını gösterir. Daire ise genişler ve "Yaklaşık: ilçe merkezi"
yazısı çıkar; nokta ilçe merkezi olmadığı için **yazı bu ilanlarda yanlıştır**. Kayıttan sonra nokta ilçe merkezine geçer, yazı doğru olur. Başlık
ya da fiyat gibi öteki alanların kaydı noktayı değiştirmez. Sayısı 01'in 9. satırındadır; 0 değilse bu ilanların yayın noktasının taşınıp
taşınmayacağına sahip ayrıca karar verir. Tam ya da yaklaşık konumu gösterilen ilanlar etkilenmez.

`location_data` paketinin 03 ya da 05'i ya da `location_privacy` paketinin 05'i gerekiyorsa önce bu paket geri alınır. `location_privacy`
paketinin 03'ü yeniden çalıştırılırsa bu ilanların yayın noktası ilçe merkezine geçer.
