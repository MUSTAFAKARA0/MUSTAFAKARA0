# Değerlendirme · Konsept C "KARAYS Future"

Kanıtlar: `eval/c/` (int.mjs, int2.mjs, ekran görüntüleri, crop/), `concept-c-future/shots/`.
Ölçümler: 320/390/768/1024/1440/1920 yatay taşma 0 (hem index hem panel); JS hatası 0; dış ağ isteği 0; JS: motion 6.3 + site 10.2 = 16.5 KB, panel 6.3+7.8 = 14.1 KB (sıkıştırmasız, <=30 KB); CSS bileşenlerinde ham hex/rgb yok.

## Puan

| Ölçüt | Index | Panel | Kanıt |
|---|---|---|---|
| Görsel kalite /20 | 16 | 15 | index-1440-full: tipografi güçlü, sahne ritmi (açık/koyu/mesh) tutarlı. Panel-1440: grafik kartı altında ~100 px boş alan; tek günlük sıçrama dışında düz çizgi |
| Marka kimliği /15 | 11 | 11 | Kadastro ızgarası + "ADA 214 / PARSEL 07" motifi, yayın akışı çipleri, iki parçalı düğme tutarlı; ama motifler hero dışında az tekrarlanıyor |
| Özgünlük /15 | 11 | 10 | Oyun alanı, kaydırıcılı yayın akışı, basamaklı rol/adım blokları özgün. Bento ve koyu kart + mono etiket dili Linear/Vercel'e yakın; panel görsel dili sitenin kopyası, panele özgü fikir az |
| Kullanıcı deneyimi /15 | 11 | 10 | Form doğrulama, hata özeti, başarı ekranı çalışıyor (form-error2, form-success-b). Panelde 90 gün seçilince KPI hâlâ "30 GÜN 94" |
| Hareket /10 | 7 | 7 | 0-3 seçici çalışıyor, localStorage yazılıyor, reduced-motion → 0 ve seçici devre dışı + açıklama. L3 (8 çekirdek simülasyonu): yalnız yumuşak mor imleç ışığı görülüyor (l3-hero.png), paralaks/sahne farkı sönük |
| Mobil /10 | 8 | 7 | 390 tam sayfa iyi tasarlanmış (alt sayfa, tek sütun, basamaklı roller). Menü: Escape kapatır, odak burger'a döner, 48 px hedef. 22x48 tek küçük hedef. Panel 320'de sorunsuz ama yoğunluk düşük |
| Performans /10 | 9 | 9 | JS bütçesi iyi, görsellerde width/height + lazy. Header backdrop-filter sabit öğede (uygun) |
| Erişilebilirlik /5 | 4 | 4 | Odak halkası 3 px mavi (#2563EB) görünür; sekme/odak tuzağı var; grafik ok tuşu okuması çalışıyor (panel-chart-key.png) ama tablo alternatifi yok |
| **Toplam /100** | **77** | **73** | **Genel: 75** |

90 altı nedenleri: bkz. öncelikli liste (veri dürüstlüğü/çizgi grafik, header/sahne uyumsuzluğu, boş alanlar, panelin özgünlük eksikliği, L3 sönük).

## Engelleyiciler
ENGEL yok (taşma 0, JS hatası 0, dış kaynak 0, menü klavyeyle kullanılabilir).
Sınırda: günlük seri uydurma ("örnek veri" etiketli ama 94 görüntülenmenin 75'i tek güne konmuş; 90 günde sıfırla doldurulmuş) → yanıltıcı olabilir.

## Ekran bazında notlar

### Index
- Hero (index-1440): 7 rem Space Grotesk, iki tonlu başlık, kadastro SVG çizimi sağda; ancak sol alttaki "katalogdaki gerçek sayılar" bloğu ile ürün penceresi arasında büyük boş boşluk (~300 px) ve ürün penceresi kesik, sağ kenardan taşar gibi duruyor (bilinçli kırpma ama "DEMO ORTAMI" metni kesiliyor).
- Header: açık yarı saydam çubuk koyu sahnelerin üzerinde gri-bulanık kalıyor (pg-dergi-civit-playfair.png, form-success-b.png üst bant); koyu form kutusu çubuğun altından bulanık gri leke olarak görünüyor.
- Yayın akışı bölümü: sol sütun kaydırıcıdan sonra ~250 px boş; sağdaki iki kart taşan/üst üste biniyor ve çalışıyor (sekme, ok tuşu, kaydırıcı → doğrulandı: "slider-> Önizleme", ArrowRight fs3'e geçti).
- Bento: 12 özellik 5 boyutta, farklı içerik türleri iyi; "4+4" sayaç karosunda etiket 2 satıra kırılıyor, karo altında boş alan; 02 İlan / 04 Talep kartları hizası dengesiz.
- Tasarımlar rayı: ilk kart gutter dışında (x=0) başlıyor; kartlar dikey kaydırılmış (basamak) ama etiketler hizasız görünüyor.
- Oyun alanı: tema/palet/yazı tipi chip'leri çalışıyor, daire "wipe" geçişi, 3 kombinasyon ekranı (pg-*.png) tutarlı. Palet renkleri yaklaşık; alt notta bildirilmiş (dürüst). Playfair + Dergi başlığı büyük harf → "SİZE UYGUN" i/İ doğru.
- Filtre: Kiralık→2, Kiralık+Arsa→boş durum görünüyor; geçiş akıcı.
- Form: boş gönderimde 5 hata + özet + sarsıntı; geçerli veriyle "Alanlar geçerli." başarı ekranı, "Forma dön". Başarı ekranında çok boş alan.
- Alt bilgi: dev "karays" filigranı iyi imza.

### Panel
- Açık/koyu geçiş çalışıyor (localStorage karays-theme), koyu temada Yayın Durumu kartı diğer kartlardan ayrışmıyor (açıkta koyu vurgu kartı, koyuda kayboluyor).
- Grafik: 26 gün sıfır + son günlerde sıçrama → çizgi büyük ölçüde düz; 1440'ta kart altında boş alan; tablo alternatifi yok; 90 günde KPI etiketleri 30 gün kalıyor.
- İskelet: premium shimmer çalışıyor (panel-skeleton.png), mobilde tek dev kart blok.
- Mobil çekmece: Tab sırası çekmece içinde, Escape kapatır (focus sopen'e döner).

## Öncelikli düzeltme listesi
1. `panel.js` satır ~35-39 ve `panel.html` #chart: uydurma günlük seri yerine yalnızca gerçek toplamları göster (30 günlük toplam çubuğu/ikili karşılaştırma) veya "dağılım örnek, toplamlar gerçek" etiketini grafik başlığına açıkça yaz; 90 günde KPI başlığını ve alt başlığı tutarlı yap ("son 30 gün" sabit, aralık seçici yalnız grafik için) ve sıfır dolgusunu kaldır.
2. `panel.css` grafik kartı: kart yüksekliğini `#csvg` oranına bağla (align-self:start veya sağ sütunla eşit yükseklik için grafiği uzat); alt boşluğu doldur; grafiğin altına görünür veri tablosu (`<details>` "Tabloyu göster") ekle (a11y + dürüstlük).
3. `site.css` header: koyu sahne üzerindeyken `data-scene` ile header'ı koyu varyanta çevir (IntersectionObserver ile), form üstündeki gri bulanık bandı kaldır.
4. `site.css` hero / #yayin-akisi / bento boşlukları: hero sol sayı bloğu ile ürün penceresi arasındaki ~300 px boşluğu kapat (pencereyi yukarı al/sayıları yanına), yayın akışı sol sütunundaki alt boşluk ve bento "4+4" karosunun alt boşluğunu azalt; "4+4" etiketini tek satıra sığdır.
5. `site.css` #rail (tasarımlar): ilk karoyu gutter'a (48 px) hizala (scroll-padding-inline / padding-left), karo ve etiket dikey kaydırmasını sabit etiket hattına çevir.
6. `motion.js` seviye 3: ışık dışında gözle görülür bir sahne etkisi ekle (hero kadastro çiziminde paralaks, ürün penceresinde derinlik, bento'da eğim) ve L3'ü seçici üzerinde ≤4 çekirdekte "bu cihazda sınırlı" notuyla açıkla (şu an sadece soluk disabled).
7. `panel.css` koyu tema: `.card--live` (Yayın durumu) koyuda farklı yüzey/vurgu kenarı kullan; panelde siteye özgü bir imza öğe ekle (kadastro ızgarası arka plan, yayın akışı şeridi yatay zaman çizgisi) ki panel site kopyası gibi durmasın.
8. `site.js` form başarı durumu ve `site.css` .form__ok: başarı kutusunu form yüksekliğine göre küçült veya özet (girilen alanları) göster; 22x48 px tek dokunma hedefini (mobil) ≥44 px yap.
