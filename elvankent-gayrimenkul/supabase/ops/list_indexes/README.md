# Liste ve toplam indeksleri runbook'u — `supabase/pending/20270614000009_list_indexes.sql` (LX)

Bekleyen migration'ı canlıda **tek başına** uygulayan betikler. Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır.
CI `scripts/rehearse-runbooks.sh` ile yerel veritabanında prova eder.

**Ne yapar:** Altı indeks ekler. Veri, yetki, politika ve fonksiyon değişmez; ekranlar aynı sonucu daha kısa sürede verir.

| İndeks | Hangi ekran |
|---|---|
| `properties_org_updated_idx` | Panel › İlanlar (varsayılan sıra: son güncellenen), ilan seçicileri, site haritası |
| `properties_org_published_idx` | Ofis sitesi › ilan listesi (varsayılan sıra) ve ana sayfadaki yeni ilanlar |
| `properties_org_price_idx`, `properties_org_price_desc_idx` | Ofis sitesi ve panelde fiyata göre artan / azalan sıra |
| `media_assets_org_bytes_idx` | Depolama toplamı: abonelik kullanımı, KARAYS konsolu ofis listesi, yükleme kotası |
| `audit_logs_created_idx` | KARAYS konsolu › Kayıtlar ve Genel bakış (ofis süzgeci olmadan en yeni kayıtlar) |

**Ölçüm** (yerel yük testi: 100 ofis, 50.000 ilan, 400.000 fotoğraf satırı, 300.000 denetim kaydı; veri API'si üzerinden, gerçek
rolle, 2 tur × 15 istek; ortanca süre, ms; makine başka işlerle ortaktı, oranlar mutlak değerlerden daha güvenilirdir):

| Sorgu | Önce | Sonra |
|---|---|---|
| Ofis sitesi listesi, 8.000 ilanlı ofis | 559–601 | 38–50 |
| Ofis sitesi listesi, 1.000 ilanlı ofis | 107–245 | 50–58 |
| Ofis sitesi, fiyat artan / azalan (8.000) | 364–457 / 339–348 | 54–63 / 40–70 |
| Ana sayfa yeni ilanlar (8.000) | 538–598 | 21–32 |
| Panel ilan listesi (8.000) | 759–959 | 57–65 |
| Panel, fiyat azalan (8.000) | 844–1.079 | 64–75 |
| Abonelik kullanımı (`org_usage`, 64.000 fotoğraf satırı) | 65–82 | 13–21 |
| Konsol ofis listesi (`platform_organizations`) | 467–469 | 73–104 |
| Konsol kayıtları (300.000 kayıt) | 202–292 | 41–63 (kalanı toplam sayım) |

**Yazma maliyeti** (satır başına üretilen günlük / WAL): ilan güncelleme ~2,0 → ~2,4–2,6 KB; fotoğraf ekleme ~0,5–0,7 → 0,7–1,2 KB;
denetim kaydı ~0,52 → 0,60–0,64 KB. Süre farkı ölçüm gürültüsünün içinde kaldı (satır başına 0,3–0,6 ms). Disk: 50.000 ilanda dört
ilan indeksi 11 MB, 400.000 fotoğraf satırında 19 MB, 300.000 denetim kaydında 9 MB. `updated_at` artık indekslendiği ve her ilan
güncellemesinde değiştiği için ilan güncellemeleri HOT (indekslere dokunmayan güncelleme) olmaz; her biri indekslere de yazar.

## Yazma kilidi

Betik tek işlemdir ve kendi kontrolü tutmazsa her şeyi geri alır. Bu yüzden `CREATE INDEX CONCURRENTLY` **kullanılamaz** (Postgres onu
işlem içinde reddeder). Sıradan `CREATE INDEX` kurulum bitene kadar:

- **Okumayı durdurmaz:** ofis siteleri ve listeler açılmaya devam eder.
- **Yazmayı bekletir:** fotoğraf, ilan ve denetim kaydı tablolarının yazma kilidi baştan, bu sırayla alınır ve betik bitene kadar
  tutulur. Denetim kaydı da beklediği için panelde kayıt yazan hemen her işlem (ilan, talep, müşteri, üye) bekler. Bekleyen istek
  genellikle betik bitince sürer, ama hata alabilir: veri API'sinde oturum süresi sınırı 8 saniyedir, onu aşan istek düşer; aşağıdaki
  `40P01` durumunda da istek geri alınabilir.
- **Kilit sırası** fotoğraf silmenin sırasıdır (önce fotoğraf, sonra ilan); bu yüzden fotoğraf silmeyle karşılıklı kilitlenmez.

| Hata kodu | Anlamı | Ne yapılır |
|---|---|---|
| `55P03` | 3 sn içinde kilit alınamadı (uzun süren bir yazma var) | Betik geri alınır, hiçbir şey değişmez; sakin bir saatte yeniden çalıştırılır |
| `40P01` | Karşılıklı kilitlenme: kilitleri ters sırada alan bir işlemle (ör. ilanı kalıcı silme) çakışma. Postgres ikisinden birini keser | Kesilen işlem bütünüyle geri alınır, yarım kayıt kalmaz. Betikse yeniden çalıştırılır; paneldeki istekse kullanıcı yeniden dener |

| Büyüklük | Betiğin toplam süresi |
|---|---|
| Yerel ölçüm: 50.000 ilan, 400.000 fotoğraf, 300.000 kayıt | 1,0–2,2 sn (üç tabloda da yazma en çok bu kadar bekler) |
| Birkaç yüz ilan, birkaç bin fotoğraf / kayıt | Ölçülmedi; tablo boyuyla orantılıdır, saniyenin altında beklenir |

`01` 5. satır canlıdaki satır sayılarını yazar; bu tabloyla karşılaştırın.

**Tablolar büyükse** (`01` 5. satır `DUR`): bu betiği kullanmayın. Aynı altı tanım, işlem dışında ve tek tek
`create index concurrently if not exists …` ile kurulur (yazmayı bekletmez, daha uzun sürer; yarıda kalan indeks `geçersiz` olur ve
silinip yeniden kurulmalıdır). Ardından `04` çalıştırılır; tanımlar aynı olduğu için 1. satır yine `TAMAM` olmalıdır.

| Konu | Durum |
|---|---|
| Bağımlılık | Yok (temel şema 20261018000001) |
| Kod sırası | Serbest: kod değişmez |
| Mevcut veri | Değişmez |
| Geri alma | `05_rollback.sql` — altı indeks kaldırılır (çok kısa tam kilit); veri silinmez, listeler eski hızına döner |

**Bilinen sınırlar**
- Listelerin toplam sayısı (`count: exact`) yine ofisin bütün ilanlarını sayar; m² sırası ve metin araması indekslenmez.
- Konsol kayıtlarında toplam sayım ve ad araması bütün kayıtları tarar.

**Sıra:** taze yedek → 01 (DUR yok) → 02 (sakla) → 03 → 04 (1. satır TAMAM) → kabul testi: ofis sitesinde ilan listesi ve panelde İlanlar
aynı sırayla açılır.

Test: `tests/unit/launch-readiness.test.mjs` (LR-14, `list_indexes`); `scripts/rehearse-runbooks.sh` betiği fotoğraf silmenin kilit
sırasıyla aynı anda çalıştırır.
