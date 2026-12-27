# Konum verisi runbook'u — `supabase/pending/20270616000001_location_data.sql` (KV)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova
eder; davranış `tests/security/location-data.test.mjs`, dosya ile SQL'in aynılığı `tests/unit/location-data.test.mjs` ile sınanır.

**Sorun:** Sincan'da mahalle yoktu; ilk kurulumdaki 15 Etimesgut noktasının çoğu yanlıştı (en büyük sapma 7,6 km). Konum listesinde yalnız
1 il ve 5 ilçe vardı.

## Ne değişir

| Kayıt | Değişiklik |
|---|---|
| İl, ilçe | 80 il ve 968 ilçe eklenir (toplam 81 / 973). Var olanlardan yalnız Etimesgut ve Sincan'ın merkez noktası güncellenir |
| Etimesgut | 24 mahalle eklenir (38 resmî mahalle + Elvankent semti) |
| Sincan | 57 mahalle eklenir |
| Var olan 15 Etimesgut kaydı | Kimlik ve adres (slug) aynı. 4 nokta düzelir, 10 nokta **boşaltılır**, Elvankent aynı kalır; "Ahimesut" adı "Ahi Mesut" olur |
| İlanlar | Konum bağı değişmez. Yalnız "mahalle bölgesi" gösterilen ve merkezi değişen ilanların sitedeki noktası taşınır; bu ilanların güncellenme tarihi yenilenir |
| Müşteri ölçütü, bölge sayfası | Değişmez |

Noktası boş mahallede harita ilçe merkezini gösterir. Kaynak, lisans ve nokta kuralı: [LOCATION_DATA.md](../../../docs/LOCATION_DATA.md).

**Elvankent ve Elvan** ayrı kayıtlardır: Elvankent'e bağlı müşteri ölçütü, "Elvan" seçilmiş ilanla mahalle düzeyinde eşleşmez. Ofis,
Elvankent semtindeki ilanlarda hangisini kullanacağına karar vermeli ve hep aynısını seçmelidir.

## Adımlar

| Adım | Dosya | Not |
|---|---|---|
| Ön koşul | Uygulama sürümü | Panel haritasının başlangıç ilini düzelten sürüm **önce** yayında olmalı; yoksa il seçilmeden açılan harita Adana'yı gösterir |
| Ön kontrol | `01_preflight.sql` | Yalnız okur; `DUR` olmamalı. 10. satır noktası taşınabilecek ilan sayısıdır |
| Durum kaydı | `02_save_state.sql` | Yalnız okur; çıktıyı saklayın |
| Uygulama | `03_apply.sql` | Tek işlem; yerelde yarım saniye. Beklenen sayılar tutmazsa kendini geri alır; yeniden çalışırsa bir şey eklemez |
| Son kontrol | `04_postflight.sql` | 2–4 numaralı satırlar 02 ile aynı, 5–10 `TAMAM` |
| Geri alma | `05_rollback.sql` | Eski ad ve noktalar geri gelir; eklenen ve **kullanılmayan** satırlar silinir. Bu arada bir ilan, ölçüt ya da bölge sayfasında kullanılan satır yerinde kalır |

## Bilinen sınırlar

- **`neighborhood_points` uygulandıktan sonra** 12 mahallenin noktası boştur: buradaki `04`ün 6. ve 9. satırı `HATA` yazabilir, `03` ve `05` ise
  hiçbir şey değiştirmeden durur. Bu paketin 03 ya da 05'i gerekiyorsa önce `neighborhood_points/05` çalıştırılır.
- **Çöp kutusundaki ilan** güncellenmez (veritabanı silinmiş ilanı değiştirtmez). Geri yüklenirse sitedeki noktası eski merkezde kalabilir;
  ilanın konum adımında adres ya da harita noktası değiştirilip kaydedilince yenilenir.
- **Geri alıp yeniden uygulama:** geri alırken kullanıldığı için bırakılan satırın kaydı tutulmaz; ikinci geri alma o satırı silmez. Zararsızdır.
- **Aynı adlı ilçeler** (25 ad birden çok ilde; 51 ilde "Merkez"): bölge seçicisi il ve ilçeyi birlikte tutar. Adreste yalnız ilçe varsa ve ofisin
  birden çok ilde ilanı varsa ziyaretçiye il sorulur.

Listeler sitede ve panelde en geç 1 saat içinde yenilenir (önbellek).
