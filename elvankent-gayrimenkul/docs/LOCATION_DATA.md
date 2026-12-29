# Türkiye konum verisi (il / ilçe / mahalle)

## Mevcut durum

- Model: `cities` → `districts` → `neighborhoods` (ad üst öğeye göre benzersiz; slug'lar URL'lerde kullanılır). Kayıt türü (mahalle, köy, semt), semt adları ve "mahallem listede yok" bildirimi bekleyen `location_places` geçişiyle gelir ([runbook](../supabase/ops/location_places/README.md)); uygulama onsuz da çalışır.
- Stage 3 eklemeleri:
  - Resmî kod alanları (`cities.code` = plaka kodu, `districts.code`, `neighborhoods.code`; migration `20260928000003`).
  - Ölçek düzeltmesi: API istek başına en fazla 1000 satır döndürdüğünden referans veriler 1000'erlik sayfalarla okunur. Panel, mahalleleri seçilen ilçeye göre sunucudan ister; ~50 bin mahallenin tamamı tarayıcıya gönderilmez.
- Temel kurulumda yüklü veri: Ankara'nın bir bölümü (1 il, 5 ilçe, 15 mahalle). **Başka veri uydurulmadı.**
- Hazır dosyalar: [il_ilce.csv](../supabase/data/konum/il_ilce.csv) (81 il, 973 ilçe, merkez koordinatlarıyla) ve [mahalle_etimesgut_sincan.csv](../supabase/data/konum/mahalle_etimesgut_sincan.csv) (Ankara Etimesgut 38, Sincan 57 resmî mahalle ve Elvankent semti).
- İkisini birlikte yükleyen, geri alınabilir geçiş: `supabase/pending/20270616000001_location_data.sql`; canlı için [runbook](../supabase/ops/location_data/README.md). İlk kurulumdaki yanlış Etimesgut noktalarını da düzeltir. Ardından bekleyen `20270622000001_neighborhood_points.sql` 12 mahallenin noktasını boşaltır, o noktada duran "Sadece mahalle" ilanlarını ilçe merkezine alır ([runbook](../supabase/ops/neighborhood_points/README.md)); CSV dosyası son durumu taşır. İçe aktarma komutu yanlış noktayı **boşaltamaz**; bu iki ilçe için geçişi kullanın.

## Veri kaynağı (siz seçip indirmelisiniz)

Yalnız ticari kullanıma ve yeniden dağıtıma **açıkça** izin veren, güncel bir kaynak kullanın; lisansı sağlayıcının kendi sayfasından okuyun ve metnini saklayın.

- PTT posta kodu listesi, İçişleri Bakanlığı / NVI ve TÜİK çıktıları için böyle bir izin doğrulanmadı (23.12.2026): yazılı izin almadan kullanmayın.
- OpenStreetMap kökenli veride (ODbL) paylaş-benzer yükümlülüğü vardır.
- GitHub'daki il-ilçe-mahalle listelerinde deponun lisansı, asıl verinin sahibinin izni yerine geçmez.

## CSV biçimi

UTF-8, başlık satırı zorunlu, ayraç `;` veya `,`:

```
il;ilce;mahalle;il_kodu;ilce_kodu;mahalle_kodu;enlem;boylam
Ankara;Etimesgut;Elvankent;06;;;39.9472;32.6231
```

- Zorunlu sütunlar: `il`, `ilce`, `mahalle`. Diğer sütunlar isteğe bağlı.
- Mahallesi boş satır yalnız ili ve ilçeyi, ilçesi de boş satır yalnız ili ekler.
- Kodu ya da koordinatı boş bırakılan satır, kayıtlı kodu ve koordinatı silmez.
- İsteğe bağlı 9. sütun `adres_adi`: mahallenin sitedeki adresi adından farklıysa yazılır (ör. `Ahi Mesut` → `ahimesut`); yinelenen kayıt oluşmaz.
- İsteğe bağlı `tur` (mahalle, köy, semt; `location_places` geçişi gerekir) ve `belediye`: aynı ilçede aynı adlı iki yer bunlarla ayrılır (`Cumhuriyet (Besni)`, köyde adres `ad-koy`). Ayrılamıyorsa satır hata verir, biri ötekinin üstüne yazılmaz.
- Tamamı BÜYÜK HARF adlar düzeltilir ("ANKARA" → "Ankara"); karışık yazılmış ad ("100.Yıl", "P.T.T") değişmez. Sondaki "Mah." / "Mahallesi" atılır.
- Türkiye dışı koordinatlı satırlar reddedilir.
- Kaynak Excel ise CSV (UTF-8) olarak kaydedin ve sütun adlarını yukarıdaki gibi yazın.

## İçe aktarma

```bash
npm run import:locations -- --file=konumlar.csv            # KURU ÇALIŞTIRMA: il/ilçe/mahalle sayıları ve hatalı satırlar
npm run import:locations -- --file=konumlar.csv --apply    # veritabanına yazar
```

- Tekrar çalıştırılabilir: aynı adlar güncellenir, yinelenmez; mevcut ilanların bağlantıları bozulmaz (yerelde doğrulandı).
- Önce **demo projesinde** deneyin; sonra canlıda (öncesinde yedek).
- Sitedeki listeler en geç 1 saat içinde güncellenir (referans veri önbelleği).
- Mahalle merkez koordinatları kaynakta yoksa haritada ilçe/il merkezi kullanılır (aşağıda).

## Haritada ne görünür

İlan sayfası, sonuç haritası ve paneldeki önizleme aynı kuralı kullanır: `src/modules/properties/location-display.ts` › `listingPlace`.

| Sıra | Yer | Rozet | Çizim |
|---|---|---|---|
| 1 | Yayın noktası (`public_latitude` / `public_longitude`) | Kesin konum · Yaklaşık konum · Yaklaşık: mahalle · Yaklaşık: ilçe merkezi | Kesinse iğne, değilse daire |
| 2 | Yayın noktası yoksa mahallenin noktası | Yaklaşık: mahalle | 700 m daire |
| 3 | O da yoksa ilçe merkezi | Yaklaşık: ilçe merkezi | 3,5 km daire |
| 4 | O da yoksa il merkezi | Yaklaşık: il merkezi | 9 km daire |

- 2–4 yalnız uygulamada seçilir, veritabanına yazılmaz. İli ve ilçesi olan ilanda konum bölümü her zaman vardır; hiç nokta yoksa harita çıkmaz, yazılı bilgi kalır.
- Gerçek nokta (`property_locations`) ziyaretçi sayfalarında hiç okunmaz. Arama motoru verisine (`geo`) yalnız kesin yayın noktası yazılır.
- Dış harita bağlantısı yalnız kesin konumda noktayı taşır; öteki düzeylerde mahalle / ilçe adını arar.
- Çevredeki ilanlar (en çok 12): aynı ofisin aynı ilçede yayındaki ilanları, yalnız yayın noktalarıyla.

## Türkiye geneli mahalle ve köy listesi

Liste depoda yoktur ve kaynağı seçilmemiştir. Lisansı doğrulanınca canlı için geri alınabilir betikler üretilir:

```bash
node scripts/mahalle-paketi.mjs --dosya=liste.csv --cikti=<depo dışında klasör> --kaynak="Kurum, tarih"
```

- CSV: `il;ilce;ad;tur;belediye`. Koordinat alınmaz; harita ilçe merkezini "yaklaşık" yazısıyla gösterir.
- Ankara Etimesgut ve Sincan satırları atlanır; bu iki ilçenin kayıtları değişmez.
- Bilinmeyen ilçe, tür ya da ayrılamayan ad varsa dosya üretilmez.
- Sıra: mahalleleri ilçeye göre okuyan uygulama sürümü → `location_data` → `location_places` → üretilen 01–05. Her adım ayrı onay ister.

## Lisans kaydı: il ve ilçe verisi

| | İlçeler | İl adları ve plaka kodları |
|---|---|---|
| Kaynak | Wikidata | Unicode CLDR 48, `common/subdivisions/tr.xml` |
| Lisans | CC0 1.0 (kamu malı) | Unicode License V3 |
| Lisans sayfası | https://www.wikidata.org/wiki/Wikidata:Licensing | https://raw.githubusercontent.com/unicode-org/cldr/release-48/LICENSE |
| Erişim | 2026-12-23 | 2026-12-23 |
| Zorunlu bildirim | Yok | Telif ve izin metni veriyle veya belgede bulunmalı |
| Sayı | 973 ilçe | 81 il |

**Wikidata'nın ifadesi:** "All structured data (i.e. the main, Property, Lexeme, and EntitySchema namespaces) is released into the public domain under Creative Commons Zero. Text in other namespaces is copyrighted and available under the Creative Commons Attribution-ShareAlike 4.0 License."

**Unicode bildirimi:** İl adları Unicode CLDR 48 verisinden uyarlanmıştır. Copyright © 2004-2025 Unicode, Inc. Tam metin: [UNICODE-LICENSE.txt](../supabase/data/konum/UNICODE-LICENSE.txt).

**Kapsam ve yazım denetimi:** Mülki İdare Amirleri Atama, Değerlendirme ve Yerdeğiştirme Yönetmeliği, EK II ilçe cetveli (17/6/2026 tarihli 33283 sayılı Resmî Gazete değişikliği işlenmiş metin): https://www.mevzuat.gov.tr/MevzuatMetin/21.5.8610782.pdf, erişim 2026-12-23. Cetvelde 922 ilçe var; büyükşehir olmayan 51 ilin merkez ilçesi cetvelde yer almaz. 922 + 51 = 973. İlçe adlarında cetvelin yazımı esas alındı. Ad düzeltmeleri: Kahramankazan (6752 sayılı Kanun m.1), Eyüpsultan (7039 sayılı Kanun m.36); Sultandağı, Doğubayazıt, Bozüyük, İslahiye (cetveldeki yazım, Wikidata'ya göre düzeltildi).

**Sorgu** (https://query.wikidata.org/sparql, 2026-12-23; sınıf `Q1147395` "ilçe / district of Turkey"):

```sparql
SELECT ?x ?ad ?en ?kod ?ust ?ustAd ?bitis ?sinifBitis ?ustBitis ?ardil ?koord ?mad ?trbas WHERE {
  ?x p:P31 ?s . ?s ps:P31 wd:Q1147395 ; wikibase:rank ?r . FILTER(?r != wikibase:DeprecatedRank)
  OPTIONAL { ?s pq:P582 ?sinifBitis }
  OPTIONAL { ?x p:P131 ?us . ?us ps:P131 ?ust ; wikibase:rank ?ur . FILTER(?ur != wikibase:DeprecatedRank)
    OPTIONAL { ?ust wdt:P300 ?kod } OPTIONAL { ?us pq:P582 ?ustBitis }
    OPTIONAL { ?ust rdfs:label ?ustAd FILTER(LANG(?ustAd)="tr") } }
  OPTIONAL { ?x rdfs:label ?ad FILTER(LANG(?ad)="tr") }
  OPTIONAL { ?x rdfs:label ?en FILTER(LANG(?en)="en") }
  OPTIONAL { ?x wdt:P576 ?bitis } OPTIONAL { ?x wdt:P1366 ?ardil } OPTIONAL { ?x wdt:P625 ?koord }
  OPTIONAL { ?trs schema:about ?x ; schema:isPartOf <https://tr.wikipedia.org/> ; schema:name ?trbas }
}
```

Sorgu 1.055 öge döndürdü: 1.027'si 973 ilçeye eşlendi (54 ilçenin birden çok ögesi var), 28'i dışarıda bırakıldı (çoğu bölünmüş eski merkez ilçe). Etiketi olmayan ögeler ve eksik koordinatlar için iki ek sorgu daha yapıldı.

**Mahalle:** bu kayıtta mahalle verisi yoktur. Türkiye geneli için lisansı net ve eksiksiz bir mahalle kaynağı bulunamadı; iki ilçenin kaydı aşağıdadır.

## Lisans kaydı: Etimesgut ve Sincan mahalleleri

| | Adlar | Noktalar |
|---|---|---|
| Kaynak | İlçe kaymakamlıklarının muhtar sayfaları: https://www.etimesgut.gov.tr/muhtarlar (38 mahalle), https://www.sincan.gov.tr/sincan-muhtarlari (57 mahalle) | Wikidata, `P625` (koordinat) |
| Lisans | Mahalle adı olgusal bilgidir; sayfadan yalnız adlar okundu. Kişi bilgisi ve sayfalardaki harita bağlantıları alınmadı | CC0 1.0: https://www.wikidata.org/wiki/Wikidata:Licensing |
| Erişim | 2026-12-24 | 2026-12-23 |

**Nokta kuralı:** nokta yalnız, yakınında aynı adlı ya da o mahalleye bağlı ikinci bir Wikidata ögesi varsa yazıldı: 19 mahalle. Bunların 12'sinin noktası `neighborhood_points` geçişiyle boşaltılır; 7 mahalle ve Elvankent noktalı kalır, 88 mahalle **koordinatsızdır** ve harita ilçe merkezini gösterir. İlk yüklemede noktası yazılmayan 76 mahallenin 70'inde tek ve kaynağı belirtilmemiş bir Wikidata noktası, 5'inde Google Maps'e dayanan bir nokta vardı (kullanılmadı); 1'i komşularıyla tutarsızdı.

**Bilinen sınırlar:**
- Yazılan noktalardan dördü (Bacı, Hisarlıkaya, Malıköy, Türkobası) Wikidata'da GeoNames/GNS'e atıflıdır. GeoNames CC BY 4.0 ile yayımlanır; atıf: https://www.geonames.org
- Wikidata veriyi CC0 ile yayımlar; koordinatı ekleyenlerin değeri ilk nereden aldığı ögelerin çoğunda yazmıyor.
- Noktaların ilçe sınırı içinde olduğu sınır çizgisiyle denetlenmedi (lisansı uygun sınır verisi yok); komşu mahallelerle ve ilçe merkezine uzaklıkla denetlendi.

**Elvankent** resmî mahalle değil, semt adıdır; resmî listede "Elvan" vardır. İlan ve müşteri ölçütleri bağlı olabildiği için kayıt korunur, noktası değişmez. **Eryaman** ve **Göksu** resmî mahalledir. "Ahimesut" kaydının adı resmî yazıma ("Ahi Mesut") çevrildi, adresi aynı kaldı.
