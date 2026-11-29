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

---

# Tur 2 (yeniden değerlendirme)

Kanıt: `eval/c/r2/` (r2.mjs, f.mjs, lg.mjs, i1440/i390/i768/i1920.png, p1440(-dark)/p390-dark.png, hdr-*.png, l3-*.png, flow-*.png, form-ok2.png, crop/).
Ölçüm: 320/390/768/1024/1920 (+1440) yatay taşma 0 (index ve panel), JS hatası 0, dış istek 0. JS: motion 7.4 + site 11.3 = 18.6 KB; panel 7.4 + 3.3 = 10.6 KB. CSS'te ham renk yok, dış URL yok.
Kontrast (WCAG, tokens.css çiftleri, hesaplandı): ink/mist 17.1; slate-600/mist 7.2; slate-500/mist 5.6, /mist-2 5.2, /lilac-100 5.1; violet-600/mist 6.5, /lilac-100 5.9; beyaz/violet-600 (düğme) 6.8; lilac-100/night 16.3; lilac-300/night 9.8, /night-3 8.1; violet-400/night 6.9; night/violet-400 (düğme) 6.9; teal-700/mist 5.0; teal-400/night 9.0; red-300/night 9.3; red-700/mist 6.3. Tümü AA (en düşük 4.98).
Odak halkası 3 px #2563EB görünür. Menü: 14 Tab'ın tamamı çekmece içinde (tuzak), Escape kapatır, odak burger'a döner.

## Puan (Tur 2)

| Ölçüt | Index | Panel | Kanıt |
|---|---|---|---|
| Görsel kalite /20 | 17 | 16 | i1440: hero boşluğu kapandı, ürün penceresi kırpması düzgün, sayı bloğu pencerenin yanında; rail gutter'a hizalı; "4+4 ADIM" tek satır. Panel p1440: grafik kartı dolu, ölü alan yok. Kalan: hero sayı bloğu altında ~270 px boş sütun; panelde 94 ve 12 kartlarında alt boşluk; 768'de kadastro SVG'si başlığa biniyor |
| Marka kimliği /15 | 11 | 12 | Panel: Taslak→Canlı zaman çizgisi + "PARSEL 07" kadastro kaplaması KARAYS'a özgü. Index: koyu header'da "karays" yazısı görünmez (aşağıda) |
| Özgünlük /15 | 12 | 12 | Sticky yayın akışı sol sütunu ("ADIM 1/4 · Taslak" büyük başlık), oyun alanı, basamaklı roller; panel artık siteden ayrışıyor (yayın kartı, zaman çizgisi) |
| Kullanıcı deneyimi /15 | 12 | 12 | Form: hata özeti, özel onay kutusu (44 px), kompakt başarı özeti (girilen 4 alan listelenir, form-ok2.png). Panel: aralık seçici kaldırıldı, tutarsızlık yok; `<details>` tablo çalışıyor (6 satır, gerçek değerler) |
| Hareket /10 | 8 | 7 | Seviye 0-3 + localStorage + reduced-motion→0 çalışıyor; ≤4 çekirdekte 3 devre dışı ve "Seviye 3 bu cihazda sınırlı" notu (düzeltme doğrulandı). L3 (8 çekirdek): imleç ışığı + bento kartlarında translateY(26px) giriş/paralaks (matrix(1,0,0,1,0,26)); eğim yok, etki hâlâ ince (l3-bento-a.png, l3-hero-b.png) |
| Mobil /10 | 8 | 8 | 390/320 temiz; 768'de tek/iki sütun düzen iyi; dokunma hedefi sorunları: yalnızca satır içi "Kaydırıcıyla ilerleyin" etiketi (355x16, etiket) ve form etiketleri (22 px yüksek, tıklanabilir değil/label) |
| Performans /10 | 9 | 9 | Bütçe içinde, CLS riski düşük |
| Erişilebilirlik /5 | 4 | 4 | Kontrast AA, odak, tuzak, tablo alternatifi eklendi. Eksi: dark header logo metni |
| **Toplam /100** | **81** | **80** | **Genel: 80** (Tur 1: 77 / 73 / 75) |

## Düzeltme doğrulamaları
- Uydurma günlük seri: **kaldırıldı**, panelde yalnız toplamlar (94, 14, 12, 7, 7, 0) ve "Günlük dağılım gösterilmez." Talep kaynakları 7/7 gerçek örnek veridir (koordinatörün belirttiği ekran görüntüsü kaynaklı) → dürüstlük sorunu kapandı. KPI "sparkline"ları artık kadastro çizgisi dekoru.
- Hero boşluğu, DEMO ORTAMI kırpma, rail hizası, 4+4, panel dead space, kompakt form başarısı, 44 px onay kutusu: doğrulandı.
- Scene-following header: çalışıyor (`data-scene` light/dark), mesh şeritleri üzerinde okunaklı. **Ama** (a) koyu header'da logo yazısı görünmez, (b) açık sahnede koyu form kartı header'ın altından geçerken gri bulanık leke kalıyor (form-ok2.png üst bant) → kısmi.

## Engelleyiciler
ENGEL yok (taşma 0, JS hatası 0, dış kaynak 0, uydurma veri yok, menü klavyeyle çalışıyor). README hâlâ eski grafiği anlatıyor (doküman bayatlığı, düzeltilmeli).

## Kalan öncelikli düzeltmeler (<90 nedeni: yeni regresyon + ince detaylar + L3 sönüklüğü)
1. `site.css` header `[data-scene="dark"]`: logo wordmark rengi (`.logo` metni/`svg` `color`) koyu sahnede `var(--ink)` kalıyor (#0F172A on #111023, oran ~1.1:1) → dark varyantta açık ink ata; i1440 bu yüzden marka kaybı.
2. `site.js` scene gözlemcisi + `site.css`: header'ı sahne sınırında koyu kart (form/rol) altından geçerken de eşle veya header arka planını opak yap; gri bulanık bant kalmasın.
3. `site.css` hero (`.hero__stats`): sayı bloğu altındaki ~270 px boşluğu kaldır (blok yüksekliğini içerikle sınırla veya pencereyle üst hizala) ve 768'de kadastro SVG'sini başlıktan uzaklaştır (opaklık/konum).
4. `panel.css` KPI kartları: 94 / 12 kartlarındaki alt boşluğu kapat; KPI içindeki kadastro polylines sparkline gibi okunuyor → belirgin "dekor" yap (daha soluk, etiketsiz) veya kaldır; "PARSEL 07" yazısı "Bekleyen değişiklik yok" satırıyla çakışıyor (konumunu kaydır).
5. `panel.html` Talep kaynakları çubukları: 7/7 çubukları 14'e göre ölçekli, üstteki 94/14 çubukları 94'e göre; ortak ölçek ya da ayrı ölçek notu koy.
6. `motion.js` L3: bento eğimi (rotateX/Y), hero çiziminde imleç paralaksı, ürün penceresinde derinlik; şu an yalnız ışık + 26 px kayma.
7. `README.md`: grafik, günlük seri, "sentetik seri", 7/30/90 seçici bölümlerini güncelle (totals-only karşılaştırma çubukları, `<details>` tablo, kaydırıcı notu).
8. Form etiketlerini (`.form label`, 22 px) ve "Kaydırıcıyla ilerleyin" satırını tıklanabilir alan ≥44 px yap veya etiket olarak işaretle; 768'de menü çubuğuyla hizayı kontrol et.

---

# Tur 3

Kanıt: `eval/c/r3/` (r3.mjs, x.mjs, i1440/i390/i768/i1920.png, p1440/p1440-dark/p390-dark.png, hdr-*.png + crop/hdrs.png, l3-*.png, l3-bento-tilt-a.png, l3-hero-win.png, crop/m390-*.png, crop/m768.png).
Ölçüm: 320/390/768/1024/1440/1920 yatay taşma 0 (index+panel), JS hatası 0, dış istek 0, ham renk/URL yok. JS: motion 8.2 + site 11.6 = 19.8 KB; panel 8.2 + 3.3 = 11.4 KB. Kontrast hesapları Tur 2'deki gibi (tokens değişmedi; en düşük 4.98:1). Menü: 14 Tab içeride, Escape kapatır, odak burger'a döner; küçük dokunma hedefi listesi boş (Tur 2'deki 22 px etiketler giderildi). Odak halkası 3 px mavi.

## Puan (Tur 3)

| Ölçüt | Index | Panel | Kanıt |
|---|---|---|---|
| Görsel kalite /20 | 18 | 17 | i1440-00: hero sol sütunu doldu (sayılar + "Dokunun · markanız seçilsin" mini site + 6 palet noktası), ürün penceresi kırpması temiz; 390'da (m390-0/1) ve 768'de (m768) düzen sağlam, "Plan 01…08" bölüm sistemi tutarlı; 1920 içerik 1440'a sabit, geniş kenar boşlukları kabul edilebilir. Panel: KPI kartlarında kadastro parsel blokları dekor olarak temiz; sparkline benzerliği gitti. 94 kartında üst yarı hâlâ boş |
| Marka kimliği /15 | 13 | 13 | Logo artık koyu header'da okunur (hdrs.png satır 2); Plan numaraları, parsel blokları, zaman çizgisi, "ADA 214/PARSEL 07" tutarlı kadastro dili |
| Özgünlük /15 | 12 | 12 | Hero mini-site ve sticky "ADIM n/4" gerçekten ayırt edici; bento/mono-etiket dili hâlâ Linear/Vercel çizgisine yakın |
| Kullanıcı deneyimi /15 | 13 | 13 | Hero'da canlı palet seçimi, form hata/başarı özeti, panel çubukları tek ölçekte ("94 = tam genişlik", 7/7 çubukları kısa) ve tablo alternatifi; panelde sayaçlar 8→12, 10→14 ile başlayıp 94/12/14'e oturuyor (final değerler doğru) |
| Hareket /10 | 9 | 8 | L3 (8 çekirdek) doğrulandı: bento kartında gerçek 3D eğim (matrix3d ≈3°, l3-bento-tilt-a.png), hero çizimi imleç/scroll ile kayıyor (l3-hero-win.png), imleç ışığı; ≤4 çekirdekte 3 devre dışı + not; reduced-motion → 0. Kusur: eğimli karoda metin hafif yumuşak render, komşu karoya taşan gölge |
| Mobil /10 | 9 | 9 | 390 index ve panel (açık/koyu) bakıldı: tek sütun, alt sayfa, hedefler ≥44 px, taşma 0; panel koyu mobilde KPI blokları ve çubuklar okunaklı. 320 yalnız kısa kontrol (taşma 0) |
| Performans /10 | 9 | 9 | Bütçe içi, mobilde ağır efekt yok |
| Erişilebilirlik /5 | 5 | 4 | Logo kontrastı giderildi, kontrast AA, odak/tuzak/tablo mevcut. Panel: zaman çizgisi ve parsel dekorları aria-hidden doğrulanmadı (koddan bakmadım) |
| **Toplam /100** | **88** | **85** | **Genel: 86** (Tur 2: 81 / 80 / 80) |

## Doğrulanan düzeltmeler
- Koyu header'da wordmark: düzeldi. Header opak ve sahneyi izliyor; mesh şeritlerinde bir önceki sahnenin rengini taşıması (açık header koyu→mesh geçişinde, hdrs.png satır 1, 4, 5) bilinçli kabul edildi ama şerit altında kontrast sıçraması görünür kalıyor; açık sahnedeki koyu form kartı altında gri bulanık leke artık yok.
- Hero boş sütun, PARSEL 07 çakışması, bar ölçeği, dokunma hedefleri, README (kod incelenmedi, panel sayfasındaki metinlerle uyumlu), L3 etkileri: doğrulandı.
- Cadastral çizim <900 px'te gizli (768 ve 390'da yok); 1440'ta var.

## Engelleyiciler
ENGEL yok. Dürüstlük notu (engel değil): panel Talepler kartı alt satırı "14 yeni · 14 açık" ve "12 ilan içinde · 8 yeni" gerçek ekran görüntüsündeki "Talepler 14" rozetiyle uyumlu ama "14 açık" ifadesi kaynak ekranda yok; "açık" türevi doğrulanamıyor, kaldırın ya da kaynağa dayandırın.

## <90 nedeni ve kalan düzeltmeler
1. `panel.html`/`panel.js` Talepler KPI alt satırı: "14 yeni · 14 açık" → yalnız kaynakta olan "14 talep · 30 gün" gibi bir ifade; "açık" iddiasını kaldır.
2. `site.css` header: mesh şeritlerinde header rengini şeridin üst kenarına göre değiştir (şu an önceki sahne rengi) ya da şerit bölgesinde yarı saydam/nötr arka plan kullan.
3. `motion.js`/`site.css` L3 bento eğimi: eğimli karoda `backface-visibility:hidden; will-change:transform` ve z-index yükselt ki metin keskin kalsın, komşu karoya kesilme/gölge taşması olmasın.
4. `panel.css` 94 KPI kartı: sayı ile parsel bloğu arasındaki üst boşluk; sayıyı karta dikeyde ortala ya da kartı küçült (şu an kart komşularından yüksek ve yarısı boş).
5. `site.css` hero: sol sütun artık sayılar + mini site + etiketler ile çok yoğun, ürün penceresi sağda tek başına; mini siteyi pencerenin yanına sabitleyip sayı bloğunu bir satıra indir (hiyerarşi dengesi).
6. Özgünlük: bento/ mono-etiket + koyu kart dili referans sitelere yakın; bir bölümde (örn. Plan 04 özellikler) tek bir imza düzen kırılması ekle (örn. kadastro parseli şeklinde asimetrik karo sınırları).
7. 320 px'te index ve panel tam sayfa göz kontrolü yapılmadı (yalnız taşma 0 ölçümü); builder da görmedi, bir tur daha bakın.

---

# Tur 4

Kanıt: `eval/c/r4/` (r4.mjs, x.mjs, i1440/i390/i768/i1920.png, p1440/p390-dark.png, tilt-rest/a/b.png, hs-*.png, crop/hs.png, crop/m390-*.png, crop/m768.png, crop/m320.png).

**Düzeltme (Tur 3 dürüstlük notu geri çekildi):** "14 yeni · 14 açık", Favoriler 74, Tekil ziyaretçi 13, WhatsApp 0, Telefon 0 gerçek ekran görüntüsünde (`before/after-admin-dashboard-d.png`: "İletişim talepleri 14 / 14 yeni · 14 açık", "Etkileşim · son 30 gün") doğrulandı. Tur 3'te işaretlediğim "kaynakta yok" notu yanlıştı; dürüstlük sorunu yok. Ayrıca gerçek panelin günlük grafiği de sonda sıçrama gösteriyor (kaynakta var); yine de günlük seriyi göstermemek güvenli tercih.

Ölçüm: 320/390/768/1024/1440/1920 yatay taşma 0 (index+panel), JS hatası 0, dış istek 0, ham renk yok. JS: motion 8.2 + site 12.1 = 20.3 KB; panel 8.2 + 3.3 = 11.5 KB. Kontrast değişmedi (en düşük 4.98:1). Menü tuzağı 14/14, Escape+odak geri dönüşü çalışıyor, küçük dokunma hedefi yok. Panel `<details>` tablosu 74/13/0/0 dahil.

## Puan (Tur 4)

| Ölçüt | Index | Panel | Kanıt |
|---|---|---|---|
| Görsel kalite /20 | 18 | 17 | i1440-00: hero artık dengeli (başlık, tek satır sayılar, mini site ürün penceresine biniyor); 390, 768, 1920 ve 320 sağlam. Kusur: 390/320'de sayı satırında "5 rol" yetim satıra düşüyor, mini site mobilde yok; 1920'de hero çizimi köşede kalıyor. Panel: 94 kartı gerçek rakamlarla dolu (74/13/0/0), 12 ve 14 kartlarında parsel blokları rakamlara çok yaklaşıyor |
| Marka kimliği /15 | 14 | 13 | "Parsel 01…12" pah kırılmış kadastro karoları (i1440-03/04), Plan 01…08, ADA/PARSEL çizimi, yayın akışı: tutarlı ve KARAYS'a özgü |
| Özgünlük /15 | 14 | 12 | Pahlı bento kesimi, hero mini site, sticky ADIM n/4 gerçekten ayırt edici; panel hâlâ sitenin kart diline dayanıyor |
| Kullanıcı deneyimi /15 | 13 | 13 | Form hata/başarı, mini site, filtre, yayın akışı, panel tablo alternatifi ve tek ölçek çubukları sorunsuz |
| Hareket /10 | 9 | 8 | Header sahne değişimi kaydırırken doğrulandı (hs-*.png): mesh şeritlerinde light→dark ve dark→light geçişi şerit ortasında tetikleniyor, içerikle uyumlu. L3 (8 çekirdek): bento eğimi ≈3° matrix3d, will-change yalnız eğilirken (`transform`), z=3, bırakınca `none`/`auto`'ya dönüyor; eğimli piksellerde metin okunaklı, hafif yumuşama (tilt-a.png), komşuya taşma yok |
| Mobil /10 | 9 | 9 | 320, 390, 768 sağlam; menü sayfası animasyonlu; tek eksik: mobil hero'da mini site yok ve sayılar sarıyor |
| Performans /10 | 9 | 9 | Bütçe içi, mobilde ağır efekt yok |
| Erişilebilirlik /5 | 5 | 4 | Kontrast AA, 3 px odak, tuzak, tablo alternatifi. Panel dekorlarının aria-hidden durumu koddan doğrulanmadı |
| **Toplam /100** | **91** | **85** | **Genel: 88** (Tur 3: 88 / 85 / 86) |

## Doğrulanan düzeltmeler
- Header: mesh şeritlerinde ve koyu form kartı üzerinde rAF ile sahne rengini değiştiriyor; Tur 3'teki "önceki sahne rengi" sorunu giderildi. Kalan: şerit alt yarısında kısa süreli kontrast uyuşmazlığı (koyu header açık lilac şerit üzerinde, hs-*.png satır 5).
- L3 eğim: ~2-3° perspektif, backface-visibility, will-change yalnız eğilirken; metin yumuşaması kabul edilebilir.
- Panel 94 kartı dengelendi; tek ölçek çubukları; "Parsel" karoları ve pah kırık köşeler tamam.

## Engelleyiciler
ENGEL yok.

## Kalan düzeltmeler (<90 yalnız panelde)
1. `panel.css` 12 ve 14 KPI kartları: parsel blokları rakamların sağ kenarına değiyor (p1440: "12" ve "14"); blokları kartın sağ-alt köşesine daha küçük ve rakamdan ayrık yerleştir, "94" kartındaki alt boşluğu (~60 px) daralt.
2. `panel.css`/`panel.html` özgünlük: panele siteden bağımsız bir imza öğe ekle (ör. Taslak→Canlı zaman çizgisini sürüm geçmişi şeridine genişlet; tablo satırlarında pahlı parsel işaretçisi), sitedeki beyaz kart + mono etiket dilini tekrar etme.
3. `site.css` mobil hero: sayı satırını 2x2 ızgaraya al (390/320'de "5 rol" yetim kalıyor) ve mini siteyi mobilde ürün penceresinin altına küçük karo olarak göster.
4. `site.js` header: şerit alt yarısında tema geçişini şerit rengine göre (başlangıç noktasını şerit ortasından alt kenara yakın) yap; kısa süreli kontrast uyuşmazlığını gider.
5. `site.css` 1920: hero kadastro çizimini içerik sütununun sağ hizasına (1440 kapsayıcı) sabitle; şu an geniş kenar boşluğunda yüzüyor görünüyor.
6. Panel dekorlarının (zaman çizgisi, parsel blokları) `aria-hidden` ve tablo ilişkisini kodda doğrula.
7. L3 eğim: eğimli karoda `transform-style:preserve-3d` veya `translateZ(0)` ile metin yumuşamasını azalt.

---

# Tur 5 (son)

Kanıt: `eval/c/r5/` (r5.mjs, x.mjs, ov.mjs, i1440/i390/i768/i1920.png, p1024.png, p1440/p390-dark.png, tilt-*.png, hs-*.png, crop/mob.png, crop/tp.png).

## ENGEL: panelde yatay taşma 900-1100 px arasında
`shoot.mjs` 3/3 çalıştırmada `panel @1024: yatay taşma=83px` (tekrarlanıyor, "yansımayan" değil). `ov.mjs` ile: 1100→45 px, 1024→83, 1000→95, 900→145 px; 1280, 1440, 768 ve altı 0. Neden: `.hd2`, `.sub`, `.vh__row`, `.vt` (Sürüm geçmişi şeridi, `panel.css`) sağ kenarı 1107 px'e uzuyor (viewport 1024). Şerit dört sabit karoyla daralmıyor; 1024'te son iki karo ("Sürüm 11/10") kartların dışına taşıyor (crop/p1024-b.png), ilan tablosunda "Yayında" rozeti kırpılıyor. Düzeltme: `.vh__row` için `grid-template-columns: repeat(auto-fit,minmax(...))` / `min-width:0`, <1100 px'te 2x2.

Diğer ölçümler: index 320/390/768/1024/1440/1920 taşma 0; panel 320/390/768/1440/1920 taşma 0; JS hatası 0, dış istek 0, ham renk yok; JS 20.3 KB (index), 11.5 KB (panel); kontrast AA (en düşük 4.98); menü tuzağı 14/14 ve Escape çalışıyor; 44 px altı hedef yalnız satır içi "Tüm oyun alanı" bağlantısı (329x16, metin bağlantısı).

## Puan

| Ölçüt | Index | Panel |
|---|---|---|
| Görsel kalite /20 | 18 | 15 (1024 taşması, kırpılan rozetler) |
| Marka kimliği /15 | 14 | 14 |
| Özgünlük /15 | 14 | 13 |
| UX /15 | 13 | 12 |
| Hareket /10 | 9 | 8 |
| Mobil /10 | 9 | 9 |
| Performans /10 | 9 | 9 |
| Erişilebilirlik /5 | 5 | 4 |
| **Toplam /100** | **91** | **84** |

**Genel: 88** (panel taşması giderilirse panel ~88-89).

## Doğrulananlar
- Mobil index 390/320: 2x2 sayı ızgarası, mini site karosu görünür ve temiz; "5 rol" yetim sorunu bitti. Mobil panel 390 koyu/320 açık: sürüm geçmişi 2x2 pahlı karo olarak düzgün, KPI parsel blokları rakamlardan ayrık, 94 kartı gerçek rakamlarla (74/13/0/0) tam dolu.
- Panel 1440: durum kartı köşe kesik, "Sürüm geçmişi" şeridi (Taslak 13, Canlı 12, Önceki 11, 10) panele özgü imza olarak işe yarıyor; "örnek sürüm numaraları" etiketli → dürüstlük OK (gerçek ekranda sürüm numarası yok, etiket doğru).
- 1920: hero çizimi 1440 kapsayıcıya sabit, düzen dengeli.
- L3 eğimi: matrix3d ≈3°, will-change yalnız eğilirken, bırakınca sıfırlanıyor; kare okunaklı.
- Header: mesh şeritlerinde 80%/20% eşikleriyle geçiyor; şeritlerde okunaklı, önceki sahne rengi sorunu yok.

## Kalan sorunlar
1. (ENGEL) Panel 900-1100 px taşma (yukarıda).
2. 1024'te sürüm geçmişi alt başlığı (`.sub`) satır sonunda taşıyor/kırpılıyor.
3. Panel sitenin beyaz kart + mono etiket dilini hâlâ büyük ölçüde sürdürüyor (imza yalnız şerit + pahlı köşeler).
4. "Tüm oyun alanı" satır içi bağlantı ≥44 px hedef değil (WCAG 2.2 AA 24 px'i geçiyor, brif 44 px istiyor).
5. README bu turda tekrar doğrulanmadı.
