# KARAYS Akıllı Sunum (P4-1, PS)

`supabase/pending/20270301000001_presentations.sql` — güvenli sunum bağlantısı (yalnız anahtar özeti saklanır), ziyaretçi uçları, olaylar, geri bildirim, randevu isteği ve uygulama içi bildirim.

- **Ön koşul:** P3-2 (`match_events`) canlıda.
- **Eski bağlantıların geçişi TEK YÖNLÜDÜR:** düz anahtarlar özetlenir ve silinir; süresiz bağlantılara 90 gün verilir. Bağlantılar çalışmaya devam eder (ad ve imzası aynı kalan `get_public_collection` özetle arar). Geçmişte görülmüş / kopyalanmış anahtar riski geçişle giderilemez: `02` çıktısındaki sayılara göre eski bağlantıların toplu iptali AYRI onayla yapılır.
- **Güvenlik:** ziyaretçi uçlarını yalnız sunucu (`service_role`) çalıştırır; bütün denetimler fonksiyonun içindedir. Üyeler anahtar özetini ve ziyaretçi / kişi özetlerini okuyamaz, olay tablolarına yazamaz. Askıdaki ofiste ve seçki hakkı olmayan pakette bütün bağlantılar kapalıdır; kısıtlı ofiste sunum okunur ve geri bildirim alınır, randevu isteği mevcut kural gereği kapalıdır.
- **Yeni sır:** ziyaretçi özeti için `SUNUM_ZIYARETCI_ANAHTARI` (Vercel, sunucu tarafı) P4-2 ile kullanılır; bu adımda gerekmez.
- **Kilit:** `collections`, `customers` ve `notifications` üzerinde kısa kilit; yeni tabloların yabancı anahtarları `organizations`, `properties` ve `leads` üzerinde de işlem süresince yazmayı bekletir. 3 sn içinde alınamazsa hiçbir şey değişmeden durur. Sakin saatte çalıştırın.
- **Uygulama sürümü:** geçişten sonra `collections.token` her satırda boştur. Bu PR'ın uygulama sürümü bunu bilir (bağlantı yalnız oluşturulurken gösterilir, listede "Yeni bağlantı üret" vardır). ÖNCEKİ uygulama sürümüne dönülürse mevcut seçkilerin kopyalama düğmesi boş bağlantı üretir (paylaşılmış bağlantılar çalışmaya devam eder; güvenlik sorunu değildir).
- **Eski bağlantı ek süresi:** süresiz eski bağlantı 90. günde kapanır; süresini uzatmak bunu değiştirmez. Seçki yeniden paylaşılacaksa "Yeni bağlantı üret" kullanılır (ek süre sınırı kalkar).
- **Telefon parçaları:** fonksiyon → geçiş → tetikleyici → izinler → uyum fonksiyonu aynı parçada, tek işlemdedir; parçalar arasında bağlantılar çalışmaya devam eder. Yine de parçaları arka arkaya bitirin.

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; DUR satırı olmamalı |
| Durum kaydı | `02_save_state.sql` | Yalnız okur; eski bağlantı sayımı buradadır; çıktıyı saklayın |
| Uygulama | `03_apply.sql` (46 KB) ya da telefon için `03_parca_1..5.sql` | Tek işlem / parça başına tek işlem; son parça bütünlüğü denetler |
| Son kontrol | `04_postflight.sql` | 1–6. satır TAMAM; 7 = 0 / 0 / 0; 8 = 02 satır 2 ile aynı |
| Geri alma | `05_rollback.sql` | Olay, geri bildirim, randevu isteği ya da sunum bildirimi VARSA DURUR. Anahtar geçişini GERİ ALMAZ |

**`presentation_request_assign` (SR) uygulandıysa:** `present_request_appointment` artık onun tanımıdır; `04`ün 4. satırı HATA verir (beklenen). `03` ya da
`03_parca_5` yeniden çalıştırılırsa SR geri alınmış olur: ardından `presentation_request_assign/03_apply.sql` yeniden uygulanır.

Testler: `tests/security/presentations.test.mjs` (PS / PD).
