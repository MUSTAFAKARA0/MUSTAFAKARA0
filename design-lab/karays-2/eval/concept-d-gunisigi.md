# Konsept D "Gün Işığı" · Tur 1

Kanıt: eval/d/ (t.mjs, t2.mjs, t3.mjs, t4.mjs + PNG'ler). Taşma 0 (320/390/768/900/1024/1100/1440/1920, her iki sayfa), JS hatası 0, dış ağ isteği 0, JS: index 16,8 KB, panel 13 KB. Logo her yerde gerçek webp (header, sheet, footer, panel amblem, yükleme).

| Ölçüt | Index | Panel |
|---|---|---|
| Görsel /20 | 18 | 18 |
| Marka /15 | 14 | 13 |
| Özgünlük /15 | 12 | 12 |
| UX /15 | 14 | 14 |
| Motion /10 | 9 | 8 |
| Mobil /10 | 8 | 8 |
| Performans /10 | 9 | 9 |
| Erişilebilirlik /5 | 4 | 4 |
| **Toplam** | **88** | **86** |
Genel: 87. Engelleyici yok.

"Hafif, iç açıcı, profesyonel, yeterince ayrıntılı mı?" Evet: koyu sahne yok, beyaz/gökyüzü zemin, mavi plan çizgileri + tek amber güneş çentiği, kesik köşeli parseller; A/B/C'den belirgin biçimde daha ferah. Ayrıntı yoğunluğu (pafta notları, ölçek, cetvel, 12 parsel, oyun alanı, kadastro haritası) yeterli.

## Doğrulananlar
- Mobil menü: 44x44 düğme, aria-expanded, Tab sheet içinde döner (tuzak), Esc kapatır ve odağı düğmeye verir. Panel çekmecesi aynı (30 Tab sheet dışına çıkmadı).
- Hareket 0/1/2 + localStorage çalışır; 4 çekirdekte 3 devre dışı (title ile söylüyor); hardwareConcurrency=8 ile seviye 3 açılır, hata yok. Reduced-motion -> 0, 1920 başlıkta "Hareket (sistem: azaltılmış)".
- Hero re-skin: duraklat aria-pressed/etiket değişir, duraklayınca 8 sn sabit; ileri/geri çalışır.
- Yayın kaydırıcısı klavyeyle (Taslak/Önizleme/Canlı/Önceki), ziyaretçi/siz görünümü ve "Yeni tasarım" rozeti çalışır.
- Oyun alanı: Türkçe karakter, `<b>` metin olarak kalır (XSS yok), uzun ad kısalır (maxlength 22), boş ad geri düşüyor; palet/düzen değişir.
- Kadastro haritası: Tab+Enter/Space aria-pressed, "Erişim yok" kırmızı taramalı; hover çalışır.
- Form: boş -> 4 alan aria-invalid + odak ilk alanda; kısmi hata; geçerli -> başarı paneli (map: form-ok2.png), "gönderim kapalı" notu.
- Panel: tema geçişi (koyu seviye 2'de ok, kontrast >= 6:1), iskelet 4,2 sn sonra biter, 7/90 gün dürüst boş durum, sekmeler oklarla. Panel değerleri: 12/94/14·14·14/0/74/13/0/0/7-7/62-32 doğru; "örnek veri" etiketli; seri uydurulmamış.
- Kontrast (sayısal): en düşük metin 4,92:1 (yeşil "Canlı" rozeti), diğerleri >= 5,3; panel koyu >= 6,07. Odak halkası 3 px #004cfa. Tek h1, alt metinler tam, 28/32 img lazy, hepsinde width/height.

## Kusurlar
1. 390 ve 1100 hero eyebrow'u kötü kırılıyor: "KARAYS / 2.0" iki satıra bölünüyor, ardından "· EMLAK OFİSLERİ…" yetim kalıyor (index-390.png, index-1100.png). Ayrıca "KARAYS 2.0" yazısı logo yanında olmasa da marka kuralındaki "2.0 ek yok" ruhuna yakın; kaldırın/yeniden yazın.
2. Panel 1440'ta kartlarda ölü boşluk: Yayın durumu altı ~60 px, "12 ilanlık plan" altı ~90 px, "Talepler nereden geliyor" altı ~70 px boş; satır hizası eşitlemesi için içerik uzatılmamış (panel-1440-full.png).
3. Sürüm küçük resimleri gerçek tema görüntüleri ama "Sürüm 10-13" ile eşleşmesi uydurma; etiket "örnek sürüm numaraları" yeterince dürüst ama küçük/amber; thumbnail alt yazısı yok.
4. Tema ekran görüntüleri 1920'de yumuşak (704 px kaynak); hero penceresinde okunaksız küçük metin, mobil telefon kutusu da bulanık.
5. Koyu temaya geçince ölçüm çubukları ~1 sn boş kalıp yeniden çiziliyor (panel-dark-1440.png): tema değişiminde veri çıkıp gelmesi tekinsiz.
6. Sekme paneli: Home/End tuşu yok (ArrowRight çalışıyor). Form onay kutusu 24x24 (dokunma hedefi < 44; etiket tıklanabilirse sorun hafif).
7. Seviye 3'te kaydırırken bölümler 350 ms sonra hâlâ boş/yarı çizili (l3-2700.png: üstte büyük boş bant); reveal gecikmesi uzun.
8. Panel imzası (yayın çizgisi + sürüm parselleri) iyi ama özgünlük index'e göre ince; KPI kartları dört ayrı stil, "Randevu" boş kart büyük.
9. 1440 hero: yüksek ışık ve plan çizgileri iyi; skyline ilk ekranın altında kesik, hero alt boşluğu geniş.

## Öncelikli düzeltmeler
1. Hero eyebrow'u tek satır/iki düzgün satıra kır (nowrap parça + 390/1100); "2.0" kaldır.
2. Panelde kart altı boşlukları kapat (align-self:start veya içerik/ölçek): yayın kartına son yayın zamanı/not satırı, portföy planına ek satır.
3. Koyu tema geçişinde çubukların yeniden animasyonunu kapat.
4. Sekme Home/End, onay kutusunu 44 px hedef yap (etiket tamamını tıklanabilir/padding).
5. Seviye 3 reveal gecikmesini kısalt, boş bant olmasın.
6. Hero tema pencerelerinde >= 1408 px kaynak ya da CSS ile görüntüyü daha küçük kırp; 1920 yumuşaklığı azalt.
7. Mobil hero eyebrow + telefon kutusu bulanıklığı: telefon kutusunu mobilde gizle ya da büyüt.
8. Panele ikinci imza: kadastro "ilan parseli" şeridi ya da sürüm karşılaştırma; paneli indexle eşit özgünlüğe çek.

90 altı çünkü: panel imzası ince, ölü boşluklar, eyebrow kırılması, soft ekran görüntüleri.

---

# Tur 2

Kanıt: eval/d/r2/ (shoot 320-1920 + 1100, l3-*, dark-*, parcel-6, t5.mjs). Taşma 0 (her genişlik), JS hatası 0, dış istek 0, JS index 16,8 KB / panel 14,1 KB. Seviye 3, hardwareConcurrency=8: açılır, hata yok.

## İddia doğrulaması
| İddia | Sonuç |
|---|---|
| Eyebrow tek satır | DOĞRU: 390/420/1100'de 19/19 px (tek satır); 320'de 2 satıra iniyor (kabul). "2.0" kalktı. |
| Panel kart altları, Randevu kompakt | KISMEN: Randevu ve portföy/talep kartları düzeldi. Yayın durumu kartında Yayınla satırı ile "Sürüm geçmişi" arasında hâlâ ~70-100 px boşluk (dark-1440.png). |
| Koyu geçişte çubuklar yeniden çizilmiyor | DOĞRU: 300 ms ve 1,5 sn çekimlerinde çubuklar yerinde. |
| Home/End | DOĞRU (Home->ilk, End->son sekme). |
| 44x44 onay kutusu | DOĞRU: 390'da 44 px altı hedef 0 (index ve panel), odak/işaret görünür, Space çalışır. |
| Seviye 3 erken tetik | Büyük ölçüde DOĞRU; y=9100'de 450 ms sonra 6 metin hâlâ <0.5 opaklıkta (tek bölümde kalan gecikme). |
| Hero pencere sınırı, telefon yalnız >=1080 | DOĞRU: 1079 -> display:none, 1080/1100 -> block. 1100 hero temiz (telefon sığıyor, pencereler dengeli). |
| İlan parselleri dürüstlüğü | DOĞRU: 12 parsel EKG-2026-0001...0012, 5 eşleşen (0001 satılık 4.250.000; 0005 9.750.000; 0006 kiralık 16.500/ay; 0009 18.500.000; 0010 kiralık 42.000/ay) gerçek ekran görüntüsündeki liste ve fiyatlarla birebir; 7'si "Örnek ilan (ayrıntısı bu prototipte gösterilmiyor)", fiyat yok. "Örnek veri" etiketi var, "12/12 yayında" gerçek 12 aktif ile uyumlu. Tıklama/Enter ve aria-live çalışır. Parsel 81x67 px. |
| Sürüm küçük resimleri "ÖRNEK" etiketli | DOĞRU, etiket artık görünür; üstte "örnek sürüm numaraları ve önizlemeler". |
| 390 panel (açık/koyu) | Temiz, taşma 0, parsel ızgarası mobilde düzenli (dark-390-full.png). |

## Kalan kusurlar
1. Yayın durumu kartında Yayınla ile Sürüm geçmişi arası ~70-100 px ölü boşluk (1440).
2. Seviye 3: bir bölümde (y≈9100) reveal 450 ms'de bitmiyor.
3. 320'de eyebrow iki satır; tema ekran görüntüleri 1920'de hâlâ yumuşak (kaynak 704 px).
4. Panel imzası güçlendi (parsel şeridi) ama hâlâ yayın çizgisi + parsel ağırlıklı; ikinci hareketli imza yok.
5. Koyu panelde KPI ve kart yüzeyleri iyi ama açık panel kadar ayırt edici değil (düz lacivert).

## Tur 2 puanları
| Ölçüt | Index | Panel |
|---|---|---|
| Görsel /20 | 19 | 18 |
| Marka /15 | 14 | 14 |
| Özgünlük /15 | 12 | 13 |
| UX /15 | 14 | 14 |
| Motion /10 | 9 | 8 |
| Mobil /10 | 9 | 8 |
| Performans /10 | 9 | 9 |
| Erişilebilirlik /5 | 5 | 4 |
| **Toplam** | **91** | **88** |
**Genel: 90/100.** Engelleyici yok.

---

# Tur 3

Kanıt: eval/d/r3/ (shoot 320-1920 + 1100, panel-320/390-full, dark-320/390/1440-full, link-click, l3-y4000/y6500; scripts t6.mjs, t7.mjs). Taşma 0 (tüm genişlikler, panel 320 dahil), JS hatası 0, dış istek 0, JS toplamı 24,3 KB (3 dosya; sayfa başına <= 17 KB).

## İddia doğrulaması
| İddia | Sonuç |
|---|---|
| 4 hücreli özet satırı | DOĞRU ve dürüst: Canlı Sürüm 12 / Taslak Sürüm 13 / Önizleme "Henüz açılmadı" / Not "örnek veri"; altındaki "YAYINLA: ÖNCE ÖNİZLEYİN" ile tutarlı, sürüm numaraları "örnek sürüm numaraları ve önizlemeler" etiketli. Boşluk kapandı (panel-1440-full.png). "Not" hücresi zayıf (değer yerine etiket gibi). |
| Seviye 3 reveal | DOĞRU: y 1500/3000/4000/5200/6500/8000/10500/12000'de 450 ms ve 950 ms'de 0 düşük opaklık (builder'ın 4000/6500'deki 7'si tekrarlanmadı). y=9100'deki 6 "P" kapalı SSS yanıtları (SSS bölümü), hata değil. |
| Hero sahnesi 720 px | 1440/1100'de dengeli (index-1440.png, index-1100.png); telefon 1080+ görünür. |
| Eyebrow 320'de tek satır | DOĞRU: 16/16 px (320), 19/19 (390-1100). |
| Parsel <-> "Son eklenen ilanlar" bağı | DOĞRU: 0006 tıklanınca ilgili satır `hl` alır, satır bağlantısı (`a.rowlnk`, href #ilanp, data-k) çalışır; parsel hover/odak aynı bağı yapar. 7 örnek parsel eşleşmez, doğru. |
| Koyu panel dokusu + amber çentik | DOĞRU: plan ızgarası ve sol amber çentik kartlara işlenmiş, açık temadan ayrışıyor (dark-1440-full.png); koyu yüzeyler artık düz lacivert değil. |
| 44 px hedef | Panel 320/390/768/1440 ve index 390'da 44 px altı hedef 0 (yeni satır bağlantıları dahil). |
| Panel 320 / koyu 390 ve 320 | Taşma 0, kartlar tek sütun, parsel ızgarası 6x2; okunabilir (panel-320-full.png, dark-390-full.png). |

## Kalan küçük kusurlar
1. "Not: örnek veri" hücresi bilgi taşımıyor; "Son yayın: örnek" gibi değer ya da kaldırıp 3 hücreye düşür.
2. Portföy planı ve Talep kaynakları kartlarında alt ~50-70 px boşluk hâlâ var.
3. Tema ekran görüntüleri 1920'de yumuşak (kaynak 704 px).
4. Panel hâlâ index kadar "yüksek özgünlük"te değil: parsel şeridi iyi, ancak bar/KPI bileşenleri tanıdık SaaS dili.
5. Parsel satır vurgusu görünür olması için satır ekranda olmalı; parsele tıklayınca satıra kaydırma/uyarı yok.

## Tur 3 puanları
| Ölçüt | Index | Panel |
|---|---|---|
| Görsel /20 | 19 | 19 |
| Marka /15 | 14 | 14 |
| Özgünlük /15 | 12 | 13 |
| UX /15 | 14 | 14 |
| Motion /10 | 9 | 8 |
| Mobil /10 | 9 | 9 |
| Performans /10 | 9 | 9 |
| Erişilebilirlik /5 | 5 | 4 |
| **Toplam** | **91** | **90** |
**Genel: 90,5/100.** Engelleyici yok.
