# İlana isteğe bağlı bilgiler ve satılan / kiralanan ilanın siteden kalkması — `supabase/pending/20270620000001_listing_fields.sql` (IA)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova
eder; davranış `tests/security/listing-fields.test.mjs` (IA-01…) ile sınanır. **Canlıya uygulanmadı.**

| Konu | Kural |
|---|---|
| Yeni bilgiler | Enerji kimlik sınıfı, iskân durumu, ipotek ya da haciz (var / yok), tuvalet sayısı, arazide hisse (tam / hisseli, pay / payda) ve ekili / dikili ürün, durağa yaklaşık mesafe. Hepsi isteğe bağlı; var olan ilanda boştur |
| Satış / kiralama günü | "Satıldı" ya da "Kiralandı" yapılınca o günün Türkiye tarihi yazılır. Yeniden yayına alınınca ya da arşivlenince silinir |
| Siteden kalkma | Satış gününden sonraki **3. günün sonu, 23.59** (Türkiye). Pazartesi satılan perşembe günü boyunca görünür. Kural okuma koşuludur, zamanlanmış iş yoktur |
| Ziyaretçi ne görür | Süre dolunca ilan sayfası 404 olur; ilan, fotoğraf ve özellik satırları anonim API okumasında da yoktur |
| Sunum | Sunum bağlantısı ve paylaşılan koleksiyon aynı kuralı uygular: süre dolunca ilan "yayında değil" sayılır; kimliği, danışman notu ve beğenisi dönmez, görüntüleme ve randevu hedefi olamaz. Hepsi kalkmışsa ziyaretçi "artık yayında değil" ekranını görür |
| Panel | İlan panelde, raporda ve müşteri kaydında kalır; silinmez. Danışman kendi sunumunu tam görür |
| Düzeltme | Yayın yetkisi olan tarihi düzeltebilir. Gelecek bir gün ve ilanın oluşturulduğu günden öncesi yazılamaz. Her düzeltme `property.closed_on_changed` olarak işlem kaydına düşer |
| Bu paketten önce satılmış ilanlar | Gün, durumun değiştiği tarihtir (`status_changed_at`). O da yoksa ilan siteden kalkmış sayılır. **3 günü dolmuş olanlar `03` uygulanır uygulanmaz siteden kalkar**; sayıları `01`'in 6. satırındadır. Daha önce önbelleğe girmiş ilan sayfası bir ziyaret daha açılabilir; paketten hemen sonra siteyi yeniden yayınlayın ya da önbelleği yenileyin. Satırlara yazılmaz |
| Kod sırası | **Önce kod, sonra bu paket.** Kod yayında, paket uygulanmamışken yeni alanlar panelde görünmez, satılmış ilanlar bugünkü gibi sitede kalır |
| Geri alma | `05_rollback.sql` yeni alanlardan biri doluysa ya da elle düzeltilmiş tarih varsa **DURUR**. Geri dönüşten sonra satılmış ilanlar sitede ve sunumda yeniden süresiz görünür |

Paket kuruluyken `presentations/04` sunum fonksiyonlarının özetini farklı bulur; bu beklenir. `presentations/03` ve parçaları bu paket kuruluyken DURUR; çalıştırılacaksa önce bu paket geri alınır.

**Sıra:** Taze yedek → `01` (DUR yok; 6. satırı okuyun) → `02` (sakla) → `03` → `04` (1–5 ve 9 TAMAM; ilan sayısı `02` ile aynı).
