# Mahalle noktaları runbook'u — `supabase/pending/20270622000001_neighborhood_points.sql` (MN)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır. CI `scripts/rehearse-runbooks.sh` ile yerel veritabanında prova eder;
davranış `tests/security/neighborhood-points.test.mjs` ile sınanır. **Canlıya uygulanmadı.**

| Konu | Durum |
|---|---|
| Değişen | Etimesgut'ta 8, Sincan'da 4 mahallenin noktası (enlem ve boylam) boşaltılır. Sitede "Sadece mahalle" gösterilen ve yayın noktası o mahallenin eski noktasıyla birebir aynı olan ilan ilçe merkezine alınır. Harita ikisinde de ilçe merkezini "Yaklaşık: ilçe merkezi" yazısıyla gösterir |
| Hangi ilan | Koşul her ofiste ve her durumda (yayında, taslak, çöp kutusunda) aynıdır; sayı sabit değildir, 01'in 9. satırından okunur |
| Değişmeyen | "Tam konum" ve "Yaklaşık" ilanlar (aynı noktada olsa bile; 01, 11. satır). Taşınan ilanın yayın noktası dışındaki her alanı: kendi konumu, güncellenme tarihi, fiyatı, "Fiyat düştü" bilgisi. İşlem ve fiyat geçmişi, eşleşmeler, müşteri ölçütleri, bölge sayfaları; mahalle adı, adresi, türü ve kimliği. 03 işlem içinde karşılaştırır, fark varsa hepsini geri alır |
| Kapı | Her mahalle il, ilçe, adres ve bugünkü noktanın md5 özetiyle bulunur. Biri tutmazsa ya da ilçe merkezi boşsa 03 durur, hiçbir şey değişmez |
| Bağımlılık | `location_data` (canlıda uygulanmış). `extension_type`, `payment_refund`, `listing_fields`, `site_only` ve `site_closed_guard` gerekmez; onlardan önce de sonra da uygulanabilir |
| Sıra | Bekleyen paketlerin **sonuncusu** |
| Kod sırası | Yok; uygulama noktası olmayan mahalleyi bugün de destekler |
| Kesinti | Site okuması beklemez. İlan ve mahalle kaydı işlem bitene kadar (yerelde 0,1 sn'den kısa) bekler. Açık bir ilan kaydı varsa 03 en çok 3 sn bekler, sonra hiçbir şey değiştirmeden durur (`lock timeout`): yeniden çalıştırın |
| Geri alma | `05_rollback.sql` mahalle ve ilan noktalarını iki kapalı kayıt tablosundan (`neighborhood_points_log`, `neighborhood_points_listing_log`) birlikte yazar, sonra tabloları kaldırır. Bu arada noktası, gösterimi ya da mahallesi değişen ilanın üstüne yazmaz, silineni atlar; son satırda `atlanan_ilan` olarak sayar |

Betiklerde koordinat yoktur. `02` çıktısı 12 mahallenin ve taşınacak ilanların bugünkü noktasını taşır: **depo dışında** saklayın.

**Sıra:** taze yedek → 01 (DUR yok; 9. satırdaki sayıyı not edin) → 02 (sakla) → 03 → 04 (1–7, 02 ile aynı; 9, 10 ve 12 TAMAM; 13'ün ilk iki sayısı 02'nin 10. satırındaki ilan toplamı, üçüncüsü 0).

## İlan noktası nasıl yazılır

Yayın noktası tek güncellemeyle, tetikleyiciler çalıştırılmadan yazılır (`session_replication_role`, yalnız bu işlemde). Olağan güncelleme ilanın
güncellenme tarihini bugüne çekerdi (panel sırası ve site haritası oynardı) ve çöp kutusundaki ilanda hata verirdi. Yazılan iki sütun hiçbir
anahtarda, kısıtta ya da türetilen alanda kullanılmaz. Ayar güncellemeden hemen sonra eski hâline döner, işlem yarıda kalırsa kendiliğinden kalkar.

## Sitede ne zaman görünür

Veritabanı güncellemesi site önbelleğini kendiliğinden boşaltmaz. İlan sayfası ve ilan haritası 5 dakikada eskir; süre dolduktan sonraki ilk ziyaret
eski sayfayı görür ve yenilemeyi başlatır, sonraki ziyaret yeni noktayı görür. Nokta ile altındaki yazı aynı okumadan gelir. Hemen yenilemek için ofisin panelinde
herhangi bir ilan kaydedilir (o ilanın güncellenme tarihi değişir). Mahalle listeleri en geç 1 saat içinde yenilenir.

## Bilinen sınır

- Taşınan ilanlar ilçe merkezinde üst üste durur: aynı ilçede noktası olmayan mahallelerdeki "Sadece mahalle" ilanları haritada aynı noktadadır.
  Noktası olan mahallenin ilanı kendi mahallesinin noktasında kalır.
- Paket uygulanmışken bu mahallelerde kaydedilen yeni "Sadece mahalle" ilanı da ilçe merkezindedir. Geri alma onu taşımaz; 05'in son satırında
  `ilce_merkezinde_kalan_ilan` içinde sayılır ve konumu yeniden kaydedilince mahalle noktasına geçer.
- `location_data` paketinin 03 ya da 05'i ya da `location_privacy` paketinin 05'i gerekiyorsa önce bu paket geri alınır.
