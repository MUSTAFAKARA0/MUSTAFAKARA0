# Türkiye konum verisi (il / ilçe / mahalle)

## Mevcut durum

- Model: `cities` → `districts` → `neighborhoods` (ad üst öğeye göre benzersiz; slug'lar URL'lerde kullanılır). Türkiye geneli veri için model değişikliği gerekmez.
- Stage 3 eklemeleri:
  - Resmî kod alanları (`cities.code` = plaka kodu, `districts.code`, `neighborhoods.code`; migration `20260928000003`).
  - Ölçek düzeltmesi: API istek başına en fazla 1000 satır döndürdüğünden referans veriler 1000'erlik sayfalarla okunur. Panel, mahalleleri seçilen ilçeye göre sunucudan ister; ~50 bin mahallenin tamamı tarayıcıya gönderilmez.
- Temel kurulumda yüklü veri: Ankara'nın bir bölümü (1 il, 5 ilçe, 15 mahalle). **Başka veri uydurulmadı.**
- Hazır dosya: [il_ilce.csv](../supabase/data/konum/il_ilce.csv), 81 il ve 973 ilçe (merkez koordinatlarıyla). Kendiliğinden yüklenmez; aşağıdaki komutla içe aktarılır. Mahalle verisi içermez.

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
- BÜYÜK HARF adlar düzeltilir ("ANKARA" → "Ankara"), sondaki "Mah." / "Mahallesi" atılır.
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
- Mahalle merkez koordinatları kaynakta yoksa haritada ilçe/il merkezi kullanılır.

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

**Mahalle:** bu kayıtta mahalle verisi yoktur. Lisansı net ve eksiksiz bir mahalle kaynağı bulunamadı.
