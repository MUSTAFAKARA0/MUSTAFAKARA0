# Konsept D · Ofis paneli (beyaz etiket) · Bağımsız değerlendirme

Kanıt: eval/concept-d-ofis/ (audit.mjs, interact.mjs, audit-out.txt, interact-out.txt, PNG'ler). Gerçek Chromium (Playwright).
Genel: **85/100**. Engelleyici yok. (Referans gunisigi panel 90.)

## Puan tablosu
| Ölçüt | Puan | Kanıt |
|---|---|---|
| Görsel /20 | 17 | 4 renk x açık/koyu tam sayfa temiz, taşma 0. Beyaz/ferah, ofis rengi yan menü, KPI, grafik, odak, parsel çizgilerinde. Düşürenler: sarıda yan menü çamurlu zeytin-kahve (80,64,16), kırmızıda "Talep" amber çubuğu ve bordo-kahve uyarı bandı renk gürültüsü; kart altı boşlukları (Popüler konumlar, Ölçüm cetveli) hâlâ var (sari-light-1440-full.png). |
| Marka /15 | 13 | KARAYS mavisi/logosu yok (tarama aşağıda); EG baş harf işareti + ofis adı; "KARAYS altyapısıyla çalışır" ve "KARAYS ekibi" metinleri düz ve soluk, izinli. Ofis rengi her yerde baskın. Eksik: renk değişince işaret/ofis adı kimliği aynı (EG), mark ofis kimliği zayıf. |
| Özgünlük /15 | 12 | Gün Işığı D'nin pafta/parsel/yayın çizgisi dilini yeniden renklendirmiş; şablon değil ama yapısal olarak D'nin kopyası (yeni imza yok). |
| UX /15 | 13 | Dürüst değerler (12/94/14·14·14/0/74/13/0/0/7-7/62-32) "örnek veri" etiketli, günlük seri yok, 7/90 gün dürüst boş durum. Aktif/tıklanabilir ögeler net. Eksik: devre dışı "Yayınla" sarıda 2,97:1 soluk; `?renk=yesil|kirmizi` desteklenmiyor (bkz. kusur 1). |
| Hareket /10 | 9 | reduce → data-motion=0, çalışan animasyon 0, yükleme çubuğu gizli. no-preference: seviye 2, 6 sn sonra 0 çalışan/0 sonsuz animasyon (sonlu). Seviye 1/2 klavyeyle çalışır, seviye 3 4 çekirdekte devre dışı (title ile açıklıyor). |
| Mobil /10 | 9 | 320/390/768/1024/1440/1920 taşma 0 (yeşil+sarı), 390'da 4 renk x 2 tema taşma 0. 390'da 44 px altı hedef 0. Menü: aria-expanded, Tab sheet içinde kalır (40/40), Esc kapatır ve odak düğmeye döner. 390 sayfa 6768 px uzun, KPI 2x2 ok. |
| Performans /10 | 8 | JS 27 KB toplam (motion 7,9 + ofis-theme 11,7 + panel 7,6) <30 KB sınırının hemen altında; CSS ~59 KB; 4 adet 704 px webp lazy+boyutlu; dış istek 0; JS hatası 0. Tema JS'i çalışma zamanında 100+ değişken hesaplıyor (ağır değil). |
| Erişilebilirlik /5 | 4 | DOM'dan ölçüldü (253-257 metin düğümü/ görünüm, 4 renk x 2 tema): görünür etkin metinde AA altı yok; yalnız devre dışı öğeler (Yayınla 2,6-4,1:1; hareket "1/2/3" 3:1 devre dışı) muaf ama solgun. "Sürüm 12/13" (1,6-4,3) ölçüm artefaktı: metin görsel/çip üstünde, gerçek metin okunuyor (screenshot). Odak: 45 Tab durağının hepsinde 3 px solid halka, 4 renkte; yan menüde açık ton, içerikte ofis tonu (sarıda #a58421, beyazda ≈3,2:1 kenarda). Switcher radiogroup oklarla çalışır. |
| **Toplam** | **85** | |

## Renk notları (1440 / 390, açık + koyu)
- **Zümrüt (yeşil)**: En olgunu. Derin yeşil yan menü hue'yu korur, KPI/çubuk/odak tutarlı, profesyonel. Koyu: ana renk açılıp grileşir (gri-yeşil #8eada8), "Yayınla" düğmesi mat.
- **Lacivert**: Düzgün, lacivert (#1d3a6b) KARAYS mavisi değil. Koyu tema yan menü/zemin lacivert tonlu iyi; ana düğme (Yeni ilan) #a2aec3 grimsi, canlılık yok (kusur).
- **Kiremit/bordo**: Profesyonel ve sıcak; kırmızı bölgede "uyarı" hissi yok, yan menü bordo hue'yu korur. Uyarı bandı (demo ilan) bej-kahve; amber ikinci renk kırmızıyla çatışmıyor ama gürültülü.
- **Sarı**: Neşeli ve parlak (KPI kartı, sekme, "Yeni ilan"); kontrast için üstünde koyu yazı. Ama yan menü sarının koyulaştırılmış hâli = zeytin/hardal-kahve, "iç açıcı" yerine kasvetli/çamurlu; koyu temada yan/üst bant kahverengi. Parsel/çubuk çizgisi hardal (#a58421), parlak sarı değil. En zayıf renk.
- Yan menü koyu tonu dört renkte de ofis hue'sunu koruyor (yeşil, lacivert, bordo, zeytin-sarı).

## Doğrulanan
- KARAYS mavisi/logosu: kaynakta `#004cfa`, logo dosyası, http(s) yok; hesaplanmış renk taraması (hue 195-260) yalnız prototip denetimi içindeki "Lacivert" örnek noktası ve lacivert ofiste çıkar (ofis rengi). Metinde yalnız iki izinli KARAYS ifadesi (panel.html:71, :152) + localStorage anahtarı `karays-motion`.
- Konsol hatası 0, dış istek 0, taşma 0 (tüm bileşimlerde).
- Klavye: switcher oklar, tema düğmesi Enter (aria-pressed), hareket 1/2, yayın çizgisi, sekmeler ArrowRight.

## Engelleyiciler
Yok. (Dürüstlük, dış ağ, JS hatası, taşma, klavye: temiz.)

## Kusurlar
1. `?renk=yesil` / `kirmizi` desteklenmiyor: gerçek anahtarlar `zumrut`/`bordo`; diğerleri sessizce zümrüte düşer (ofis-theme.js:152). README anahtarları açık yazmıyor; takma ad ekleyin.
2. Sarı yan menü/üst bant çamurlu zeytin-kahve (1440/390, sari-light/dark).
3. Koyu lacivert/bordo/yeşilde birincil düğme grimsi ve soluk (lacivert-dark-1440.png).
4. Devre dışı "Yayınla" sarıda 2,97:1; "Önce önizleyin" ipucu küçük mono metin.
5. Kart altı ölü boşluk (Popüler konumlar ~90 px, Talep kaynakları) ve 390'da çok uzun sayfa.
6. JS 27 KB sınırın dibinde; hesaplanan temanın satır içi stil yazması ilk boyamada FOUC riski (JS senkron, gözlenmedi).
7. Amber ikinci renk bordoda kahverengi/hardal olarak çamurlu okunuyor.

## Öncelikli düzeltmeler (puan sırasıyla)
1. (+2 görsel) Sarı için yan menü zeminini doygun koyu hardal/amber yerine sıcak, daha açık tonlu türet (ör. mix(P, siyah, .72) + doygunluk koru) ya da sarıda yan menüyü açık krem + sarı aktif öğe yap.
2. (+1 görsel/UX) Koyu temada birincil düğme doygunluğunu koru (lacivert/yeşil/bordo için en az mix %70 ana renk), gri değil.
3. (+1 özgünlük) Panele ofise özgü bir imza ekle (ör. kendi logo yüklenene kadar baş harf işaretinin yayın çizgisinde tekrarı), D kopyası hissini azalt.
4. (+1 UX) Takma adları destekle (yesil, kirmizi) ve README'ye anahtarları yaz; devre dışı Yayınla için net etiket/kontrast.
5. (+1 görsel) Kart altı boşlukları kapat (align-self:start veya ek satır), 390'da portföy planı/son talepler kısalt.
6. (+1 performans) JS'i küçült (< 24 KB): theme hesaplamasını yalnız seçilen ofis için çalıştır, demo değiştiriciyi ayrı dosyaya al.

---

# Tur 2 (bağımsız yeniden ölçüm)

Kanıt: eval/concept-d-ofis/ (audit.mjs, interact.mjs, alias.mjs, audit-out.txt, interact-out.txt, güncel PNG'ler; Tur 1 çıktıları r1/ altında). Aynı yöntem: 4 renk x açık/koyu 1440+390, yeşil+sarı 6 genişlik, DOM geneli hesaplanmış kontrast taraması, Tab odak, klavye, reduced-motion, mavi/logo taraması.

## Puan tablosu
| Ölçüt | Tur 1 | Tur 2 | Kanıt |
|---|---|---|---|
| Görsel /20 | 17 | 18 | Sarı artık krem yan menü + parlak sarı aktif öğe/KPI/"Yeni ilan": ferah ve neşeli (sari-light-1440-full.png), çamurlu zeytin kalktı. Koyu lacivert/sarı birincil düğmeler doygun (lacivert-dark-1440.png, sari-dark-1440.png). Sayfa başı "Sizin ofisiniz" paftası dengeyi iyi kuruyor. Kalan: kart altı boşlukları azaldı ama Popüler konumlar/Talep kaynakları hâlâ ~60-80 px boş; koyu temada yan menü hâlâ nötr siyaha yakın (hue zayıf); koyu lacivert birincil gök mavisi (#739ddb) genel "mavi SaaS" tonuna kayıyor (KARAYS mavisi değil ama yakın hissi var). |
| Marka /15 | 13 | 14 | EG işareti artık sayfa başında pafta damgası olarak da yer alıyor ve renkle değişiyor; izinli iki KARAYS metni dışında KARAYS yok (panel.html:71, :153), `#004cfa`/logo/http yok; mavi taraması yalnız lacivert ofiste ve demo denetim noktasında. |
| Özgünlük /15 | 12 | 13 | Pafta damgası D'den farklı bir imza ekliyor ama ince; yapı hâlâ Gün Işığı D iskeleti. |
| UX /15 | 13 | 14 | `?renk=yesil` -> zumrut, `kirmizi` -> bordo, `sari`/`lacivert` doğrulandı (alias.mjs). Devre dışı "Yayınla" yanında açık gerekçe metni ("Önce önizleyin: Yayınla, önizlenmiş bir sürüm olduğunda açılır"); düğme kesikli çerçeveli, ölçümde AA dışı listeden çıktı. |
| Hareket /10 | 9 | 9 | reduce: data-motion=0, çalışan animasyon 0; no-preference: 6 sn sonra çalışan/sonsuz animasyon 0. Değişmedi. |
| Mobil /10 | 9 | 9 | 390'da 4 renk x 2 tema taşma 0; 320/390/768/1024/1440/1920 yeşil+sarı taşma 0; 44 px altı hedef 0; menü Esc/odak/Tab tuzağı geçti (40/40). Sarı 390 sayfa 6768 -> 6062 px (-%10); hâlâ uzun. |
| Performans /10 | 8 | 9 | JS 5 dosya = 23,8 KB (motion 6,6 + ofis-theme 7,8 + panel 6,7 + pairs 1,8 + pick 0,9) < 30 KB; iddia edilen 22 KB yaklaşık (23,2 KiB). Dış istek 0, hata 0. Uyarı: tokens.css 143 KB (panel.html'den bağlı değil, ölü; ama teslimatta kalırsa temizlenmeli). |
| Erişilebilirlik /5 | 4 | 4 | Odak: 45/45 durak 3 px halka, 4 renkte (sarıda krem yan menüde koyu hardal #826819, içerikte açık yan menü dışı da görünür). Etkin metinde YENİ AA ihlali: "Demo içeriği yönet" bağlantısı 14 px, 4,1-4,4:1, 8 bileşimin hepsinde (açık sarı 4,39; koyu lacivert 4,10; koyu yeşil 4,20; bordo 4,14). Tur 1'deki devre dışı metin sorunları ölçümden düştü. |
| **Toplam** | 85 | **90** | |

## Engelleyiciler
Yok. Taşma 0, konsol hatası 0, dış istek 0, uydurma sayı yok, KARAYS mavisi/logo yok.

## Gerilemeler
1. "Demo içeriği yönet" bağlantı rengi (amber/ikinci renk, uyarı bandı zemini üstünde) AA altı: 4,10-4,39:1, 14 px. Tur 1'de yoktu. Kökü: sun-ink türetimi bu zemine karşı doğrulanmıyor (ofis-pairs.js'e bu çift eklenmemiş).
2. Koyu temada lacivert birincil gök mavisine kaydı (#739ddb sayaç/düğme); doygunluk geri geldi ama ofis lacivertinden uzaklaştı.

## Kalan düzeltmeler (puan sırasıyla)
1. (+1 erişilebilirlik) Uyarı bandı bağlantısını `--brand-ink`/ink-1 yap veya sun-ink'i bu zemine ≥4,5 doğrula; ofis-pairs'e ekle ve DOM taramasını CI'a koy.
2. (+1 görsel) Koyu temada yan menü ve üst bant ofis hue'sunu tutsun (şu an ~nötr siyah/kahve); lacivert koyu birincili ofis lacivertine daha yakın (açılık değil doygunluk koru).
3. (+1 görsel) Kalan kart altı boşluklarını kapat (Popüler konumlar, Talep kaynakları) ve 390 sayfasını daha da kısalt (son talepler ilk 3 + "tümü").
4. (+1 özgünlük) Pafta damgasından öte bir ofis-özgü detay: yayın çizgisinde/parsel şeridinde ofis baş harfini tekrar et; D'den yapısal ayrışma.
5. (+0,5 performans) Ölü tokens.css (143 KB) sil veya küçült; teslim paketinde bulunmasın.
