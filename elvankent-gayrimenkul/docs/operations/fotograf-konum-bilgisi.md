# Fotoğraflardaki konum bilgisi

Telefonla çekilen fotoğrafın içinde çekildiği yer, tarih, telefon modeli ve bazen kişinin adı yazılı olabilir.

## Yeni yüklenen fotoğraflar

- Sitede gösterilen kopyalarda bu bilgi yoktur.
- Kapalı depodaki özgün dosyadan da silinir: önce tarayıcıda, sonra sunucuda yeniden bakılarak. Kod: `src/modules/media/metadata.ts`.
- Kalan: görüntü (bayt bayt aynı), renk profili ve fotoğrafın yönü.
- Dosyanın sonuna eklenmiş ikinci görsel ya da kısa video (hareketli fotoğraf, HDR eki) da silinir; ana fotoğraf değişmez.
- HEIC fotoğraf tarayıcıda JPEG'e çevrilir; bu bilgi çevirmede zaten taşınmaz.

## Daha önce yüklenmiş fotoğraflar

Bu değişiklik eski dosyalara **dokunmaz**. Eski özgün dosyada konum bilgisi durabilir; dosya yalnız ofisin kendi üyelerine açıktır,
yedekte ve ofis teslim paketinde de bulunur. Döndürme ve yeniden işleme eski özgün dosyayı değiştirmez.

Seçenekler:

1. **Tek fotoğraf:** panelde **Fotoğrafı değiştir** deyip aynı fotoğrafı yeniden seçin. Yeni dosya temizlenerek yüklenir, eskisi silinir.
2. **Hepsi birden:** ayrı bir iş olarak yapılır, bugün hazır bir betiği yoktur. Canlı dosyaları değiştireceği için sahibin yazılı kararı gerekir. Sıra:
   1. Önce yalnız sayan bir çalışma: kaç dosyada konum bilgisi var.
   2. Yeni ve denenmiş dosya yedeği.
   3. Her dosya için: indir, `stripPrivateMetadata` ile temizle, eskisini sil, aynı yola yeniden yaz, `media_assets.byte_size` değerini yeni boyutla güncelle. Depoda dosyanın üzerine yazılamaz; sil ve yaz ayrı adımlardır, yarıda kalan dosya yedekten tamamlanır.
   4. Önce yerelde ve kopya bir projede deneme.
3. **Dokunmamak:** eski dosyalar olduğu gibi kalır; ilan silinince onlar da silinir.

Yedekteki eski kopyalar her durumda yedek süresi dolunca gider ([BACKUP_RESTORE.md](../BACKUP_RESTORE.md)).

Testler: `tests/unit/media-metadata.test.mjs`, `tests/security/media-storage-slots.test.mjs` (SL-14), `tests/e2e/early-input.spec.ts` (ERK-18).
