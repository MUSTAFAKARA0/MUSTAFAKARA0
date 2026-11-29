# KARAYS 2.0 · Referans analizi ve yaratıcı yön

Kaynak: 28.11.2026 tarihli gerçek tarayıcı yakalamaları (`ui2/refs/`) ve `refs.json` ölçümleri. Aşağıdaki gözlemler yalnız bu yakalamalara dayanır. "(tahmin)" etiketi, ekran görüntüsünden çıkarılan ama doğrulanmamış yorumları gösterir. Statik yakalamada hareket görülemez; hareket bilgisi sayaçlardan ve ardışık karelerden çıkarılmıştır.

## 1. Erişim tablosu

| Site | Durum | Kanıt |
|---|---|---|
| linear.app | Açıldı | HTTP 200, 9990 px sayfa, 7 masaüstü + 4 mobil kare |
| stripe.com | Açıldı | HTTP 200, 15077 px |
| framer.com | Açıldı | HTTP 200, 12411 px |
| vercel.com | Açıldı (kısmen) | HTTP 200, 5930 px. Bölüm görselleri yakalamada yüklenmemiş, yalnız alt metin görünüyor (yakalama sınırı) |
| apple.com | Açıldı | HTTP 200, 5958 px |
| awwwards.com | Açılamadı | HTTP 502, içerik yok (`height` 900, boş) |
| godly.website | Açılamadı | HTTP 405, `recent.design`'a yönlendi, içerik yok |
| lapa.ninja | Açılamadı | HTTP 403, Cloudflare "Just a moment..." doğrulama sayfası |

Bu üç galeri sitesi hakkında hiçbir görsel iddia yoktur. Aşağıdaki analiz yalnızca beş ürün/marka sitesine dayanır.

## 2. Site bazında gözlemler

### Linear (karanlık, mühendislik soğukluğu)
- **Kompozisyon ve ritim:** Hero sola yaslı. Başlık, tek satır alt metin, ardından ürün penceresi ilk ekranın altında kesilerek giriyor (linear-d-0). Sonra büyük iki tonlu bir manifesto cümlesi (d-1), üç sütunlu "FIG 0.1/0.2/0.3" çizimleri ve her bölümde sol başlık / sağ metin ikili ızgara (d-3: "AI and automations" solda, açıklama x≈752'de). Bölümler 1 px ince çizgiyle ayrılıyor, kart kutusu yok.
- **Renk:** Gövde `rgb(8,9,10)`, metin `rgb(247,248,248)`, ikincil gri `rgb(138,143,152)`. Tek vurgu `rgb(94,106,210)` (yalnız bir "skip" bağlantısında ve gönder düğmesinde görüldü). Renk neredeyse yok, derinlik gri tonlardan geliyor.
- **Tipografi:** Inter Variable + Berkeley Mono. h1 64/64 px, ağırlık 510, tracking -1.408 px (≈ -2.2%). h2 48/48 px, 510, -1.056 px. Satır yüksekliği = punto (1.0). İkincil ton: aynı cümlede ilk yarı beyaz, ikinci yarı gri (d-1).
- **Hareket:** 545 çalışan animasyon, CSS scroll-timeline kullanılıyor, video 0, canvas 0, 239 SVG. Yani hareketin çoğu CSS/SVG. d-2 ve d-3'te ürün panelleri kaydırmayla solup kararıyor (tahmin: scroll-driven opaklık/maske). Yazı kutusunda imleç yanıp sönüyor (d-2), ürün içi canlı demo.
- **Butonlar:** Sign up: `rgb(229,229,230)` dolgu, yarıçap 9999 px, 13 px/510, dolgu 0×12 px, çok katmanlı yumuşak gölge. İkincil buton aynı pill, koyu zemin (d-6).
- **Arka plan:** Düz siyah + hero altında çok hafif dikey gri geçiş. Izgara/gren yok.
- **Kartlar/ürün:** Ürün gerçek arayüz parçaları (issue paneli, kanban, yazı kutusu). İzometrik tel çizimler (d-1) yalnız çizgi, dolgu yok, mono "FIG 0.x" etiketli.
- **Navigasyon:** 72 px, sabit, alt çizgi 1 px, 6 bağlantı + Log in + pill Sign up. Mobilde logo + Log in + Sign up + hamburger (m-0).
- **Mobil:** Başlık 4 satıra iniyor, ürün penceresi taşıyor ve kırpılıyor (m-0). Bölüm başlığı + paragraf + "Learn more →" alt alta (m-1).
- **Hiyerarşi:** Tek büyük başlık, tek gri alt metin. Özellik listeleri "+ " ile açılan düz metin satırları (d-2, d-3).
- **Mikro etkileşim (tahmin):** "+" satırları açılır liste, düğme gölgesi hover'da değişir.

### Stripe (açık, gradyan imza)
- **Kompozisyon ve ritim:** 1 280 px'lik dikey çizgilerle çerçevelenmiş orta sütun (stripe-d-0). Sol hizalı hero, logo şeridi, sonra sol başlık / sağ paragraf ikili düzen (d-2). Tam genişlikte fotoğraf kartı, koyu tam sütun kartı, iki yan yana küçük tanıtım şeridi (d-3). Bölümler çok uzun (15 077 px).
- **Renk:** Lacivert metin `rgb(6,27,49)`, vurgu `rgb(83,58,253)` (mor-indigo), çok açık mavi-gri zemin. Gradyan yalnız hero dalgasında ve tanıtım karolarında.
- **Tipografi:** sohne-var. h1 48/55.2 px, **ağırlık 300**, tracking -0.96 px (-2%). h2 32/35.2 px, 300, -0.64 px. İlk cümle koyu, devamı mavi-gri (d-0). Kod için SourceCodePro.
- **Hareket:** 38 animasyon, canvas 11 (gradyan dalgaları ve harita noktaları canvas), scroll-timeline yok. Hero'da canlı sayaç "Global GDP running on Stripe: 1.757…%" (d-0, m-0 farklı değer: canlı güncelleniyor).
- **Butonlar:** Yarıçap **4 px**, dolgu 11.5×20 / 15.5×24 px, ağırlık 400, birincil `rgb(83,58,253)`, ikincil şeffaf beyaz + 1 px lila kenar, ">" oku.
- **Arka plan/kartlar:** Çizgili çerçeve, kenarları ince, gölgesiz kartlar. Karoların içinde diyagonal çizgi desenleri (d-1).
- **Ürün sunumu:** Çalışan görünümlü gerçek sahne: ödeme formu + "Connected Accounts" tablosu (d-1), tarayıcı çerçevesi içinde. En ikna edici kısım.
- **Navigasyon:** Üstte lacivert duyuru şeridi, beyaz yuvarlak üst kenarlı gezinme çubuğu, açılır menüler. Çok yoğun alt bilgi (d-6).
- **Mobil:** Dalga mobilde de var, başlık 2 satır, iki tam genişlik düğme (m-0). Müşteri hikâyeleri dikey (m-1).
- **Mikro etkileşim (tahmin):** Karoda "genişlet" simgesi (d-1 sağ üst) tam ekran ürün önizlemesi açıyor.

### Framer (karanlık, ürün-içi-ürün)
- **Kompozisyon ve ritim:** Solda hizalı hero, hemen altında 1 200 px'lik dev ürün penceresi (framer-d-0). Ardından üç sütunlu kısa değer şeridi (d-1), sonra bölümler "ürün penceresi + sağda sohbet paneli" (d-2). "Not just vibes, a full platform" bölümünde büyük boşluk, sonra kart (d-3). Boşluk ritmi geniş.
- **Renk:** Saf siyah `rgb(0,0,0)`, beyaz metin, gri ikincil. Vurgu elektrik mavisi (parlayan kenarlıklar d-0, Core Web Vitals değerleri d-3). Yeşil "GOOD" rozeti.
- **Tipografi:** GT Walsheim Medium. h1 54/54 px, 500, tracking **-2.16 px (-4%)**. h2 44/48.4 px, 500, -1.76 px. Mono: Input Mono, JetBrains Mono, Azeret Mono (9 font yüklü).
- **Hareket:** Yalnız 3 CSS animasyonu, 1 video (hero demosu, mobilde 0:36 süre etiketi m-0), canvas 0. Hareketi video ve "yazılıyor" tipi ürün içi animasyon taşıyor. d-0'daki mavi parlayan çerçeve ve sohbet kutusu ürünün canlı hali (tahmin: video karesi).
- **Butonlar:** Beyaz dolgu, yarıçap 8 px, siyah metin; hero'da "Get started for free". Ölçüm tablosundaki ilk "button"lar tarayıcı varsayılanı (12 px sans-serif), bunlar tasarım butonu değil, güvenilir değil.
- **Arka plan/kartlar:** 1 px koyu gri kenarlı, geniş yarıçaplı panel kutuları, üç sütun arasında dikey ince çizgi (d-1). Pencere alt kenarı gradyanla siyaha eriyor (d-2).
- **Ürün sunumu:** Gerçek editör: sayfa ağacı, CMS tablosu, ajan sohbeti, "Changes / Undo" kartı. Ürünün kendi sitesi ürünle yapılmış izlenimi.
- **Navigasyon:** Koyu, sade, 7 öğe, beyaz pill "Sign up". Mobilde logo + giriş + hamburger.
- **Mobil:** Başlık 4 satır, hero'da video kutusu ve kayan logo şeridi (m-0), tek sütun kartlar (m-1).
- **Mikro etkileşim (tahmin):** Sohbet kutusunun parlayan kenarlığı ve sahte imleç (d-1 sağ üstte imleç) hikâyeyi canlı gösteriyor.

### Vercel (açık, tipografik minimalizm)
- **Kompozisyon ve ritim:** Hero üç kolonlu ve asimetrik: solda başlık+butonlar, ortada siyah üçgen, sağda üç kısa satır (vercel-d-0). Altta logo şeridi. Bölümler çok geniş boşlukla ayrılıyor, başlık bazen solda bazen ortada (d-2: x≈495'te). Sağ kenarda "Features" listesi. Kapanış: ortalanmış tek satır (d-6).
- **Renk:** Zemin `rgb(250,250,250)`, metin `rgb(23,23,23)`, ikincil gri. Renk yok; tek ağırlık siyah üçgen ve siyah pill.
- **Tipografi:** GeistSans + Geist Mono. h1 64/64 px, 400, tracking **-3.84 px (-6%)**. h2 56/56 px, 450, -3.36 px (-6%). Mobilde alt metin mono ("To ship apps and agents", m-0).
- **Hareket:** 0 çalışan animasyon, scroll-timeline CSS var, canvas 2. Üçgenin gölgesi/parıltısı canvas olabilir (tahmin).
- **Butonlar:** Siyah dolgu pill + beyaz pill kenarlı. Kapanışta pill içinde kopyalanabilir "Onboard your agent" (d-6).
- **Arka plan/kartlar:** Kart yok. Hizalama ve boşluk her şeyi taşıyor.
- **Ürün sunumu:** Bu yakalamada ürün görseli yok (görseller yüklenmedi, d-1, d-2, d-3'te kırık alt metin). Dolayısıyla ürün sunumu hakkında bir şey söylenmiyor.
- **Navigasyon:** Sol logo + 4 öğe, sağ 3 buton (Get a Demo, Log In, Sign Up). Mobilde yalnız logo + iki çizgi.
- **Mobil:** Düzen ortalanıyor, tam genişlik pill butonlar (m-0). İkili iki tonlu cümleler ("Notion powers millions" siyah, devamı gri, m-1).
- **Hiyerarşi:** Büyük başlık + küçük "Features" listesi. Bilgi katmanı yok, atlama yok.

### Apple (açık, ürün fotoğrafı)
- **Kompozisyon ve ritim:** Tam genişlik koyu kampanya sahnesi (apple-d-0), ardından #f5f5f7 tonunda ortalanmış ürün sahneleri (iPhone, MacBook: d-1, d-2), sonra iki sütunlu 12 px aralıklı döşeme ızgarası (d-3, d-4). Her sahne: ad, tek cümle, iki buton, ürün görseli.
- **Renk:** Beyaz sayfa, açık gri sahne zemini, siyah ve koyu bordo döşemeler. Vurgu tek: `rgb(0,113,227)`.
- **Tipografi:** SF Pro Display/Text. Gövde 17 px, metin `rgb(29,29,31)`, ikincil `rgb(134,134,139)`. h1 ölçümü (34/50 px) görünmeyen erişilebilirlik başlığı; görsel başlıkları ölçemedik (tahmin: 56 px civarı, ağır, hafif negatif tracking).
- **Hareket:** 7 animasyon, 2 video, scroll-timeline yok. Statik karelerde sadece konfeti (d-0, animasyonlu olabilir, tahmin).
- **Butonlar:** Pill, yarıçap 980 px, 11×21 px, 17 px. Dolu mavi + kenarlı mavi çift (d-1).
- **Kartlar:** Gölgesiz, kenarlıksız, yalnız renk bloğu. Köşe yarıçapı yok denecek kadar az görünüyor.
- **Ürün sunumu:** Ürün tek başına, düz zeminde, büyük (iPad, AirPods d-4). Çevresinde süs yok.
- **Navigasyon:** 44 px, koyu yarı saydam, 12 öğe, ortalı. Mobilde logo + arama + sepet + hamburger.
- **Mobil:** Aynı sahne mantığı dikey, ürün görseli kırpılarak büyük kalıyor (m-0, m-1).

## 3. Ortak ilkeler

1. **Başlık sıkı, satır yüksekliği ≈ 1.0, tracking -2% ile -6%.** Premium his çoğunlukla bundan geliyor. Linear -2.2%, Stripe -2%, Framer -4%, Vercel -6%. (Linear, Stripe, Framer, Vercel)
2. **Tek vurgu rengi, tek ikincil gri.** Linear mor-mavi yalnız etkileşimde, Apple tek mavi, Stripe tek indigo. (hepsi)
3. **İki tonlu cümle:** İlk yarı tam kontrast, ikinci yarı gri. (Linear d-1, Stripe d-0, Vercel m-1)
4. **Sol başlık / sağ metin ikili ızgara**, kart yerine boşluk ve ince çizgi ile bölme. (Linear, Stripe d-2, Vercel)
5. **Ürün gerçek arayüzdür,** süslü illüstrasyon değil. Veri ve imleçle canlı gösterilir. (Linear, Stripe d-1, Framer)
6. **Ürün penceresi ilk ekranda kesilir,** kaydırmaya davet eder. (Linear d-0, Framer d-0)
7. **Hareket tek bir işi anlatır:** yazı kutusunda imleç, "yazılıyor" ajan, canlı sayaç. Sürekli dekoratif hareket yok. (Linear, Framer, Stripe)
8. **Hareketin çoğu CSS/SVG,** ağır video/canvas az: Linear 545 animasyon, 0 video, 0 canvas. (Linear, Vercel)
9. **Düğme dili tek ve tutarlı:** pill (Linear, Vercel, Apple) veya 4–8 px (Stripe, Framer). Ortası yok. Birincil + ikincil çift her yerde aynı. (hepsi)
10. **Kart sayısı az, kart türü azdır;** kart yerine tek tür döşeme ya da çizgi. Apple gölgesiz renk blokları, Vercel kartsız. (Apple, Vercel, Linear)
11. **Cömert boşluk:** bölümler arası 160–240 px (Vercel d-2, Framer d-3). Yoğun yalnız alt bilgide. (Vercel, Framer, Apple)
12. **Mikro tipografi katmanı:** mono etiketler ("FIG 0.1", mono alt metin, `https://…` kutusu). Teknik, "yapılmış" duygusu verir. (Linear, Vercel, Framer)
13. **Çizgi diline bağlılık:** 1 px kenar, çizgili kolon, tel çizim, diyagonal desen. (Linear, Stripe, Framer)
14. **Mobil ayrı tasarlanır:** başlık 4 satıra iner, tam genişlik düğmeler, ürün görseli kırpılarak büyük kalır. (Vercel, Apple, Stripe)

## 4. KARAYS'a çeviri

| İlke | KARAYS uygulaması |
|---|---|
| 1 Sıkı başlık | Hero başlığı 64–72 px, tracking -3% ile -5%, lh 1.0. Türkçe ç/ğ/ş/İ aksanları için ilk üst satır boşluğuna dikkat. |
| 2 Tek vurgu | Her konseptte tek vurgu ve tek gri ailesi (A mavi, B şampanya, C mor-turkuaz çifti sınırlı). |
| 3 İki ton | "Siteniz, ilanlarınız, talepleriniz. **Hepsi kendi markanızla.**" gibi yarı gri cümle. |
| 4 İkili ızgara | Sol: bölüm adı + rakam (4 yayın adımı), sağ: açıklama. Sahte mimari plan çizgileri ayırıcı olur. |
| 5 Gerçek ürün | `shared/shots/` gerçek ekranlar. Stripe tarzı "çalışan sahne" yerine ofis sitesinin Taslak→Önizleme→Canlı akışı. |
| 6 Kesilen pencere | Panel ekranı hero altında kesilir, kaydırmayla açılır. |
| 7 Anlatan hareket | Yayın akışı: Taslak → Önizleme → Canlı → Önceki sürüm adımları tek tek yanar. Hepsi gerçek 4 adım. |
| 8 CSS/SVG | Kat planı çizgileri SVG, `animation-timeline: view()`. |
| 9 Düğme dili | A: pill. B: köşesiz/2 px + altın çizgi. C: 10–12 px karışık. |
| 12 Mikro tipografi | Mono etiket: "PLAN 01", "ADIM 3/4", "AİLE 07/18", parsel/ada tarzı numaralar. |
| 13 Çizgi | Kadastro ızgarası, kat planı çizgileri. Beyaz etiket vurgusu: ofis logosu ve renkleri sahnede canlı değişir. |

**Kopyalanmayacaklar:** Stripe gradyan dalgası ve canlı GDP sayacı; Stripe çerçeve kolonları ve logo şeridi; Linear'ın birebir siyah arayüzü ve izometrik "FIG" küpleri (yalnız "FIG" fikri, plan çizimi olarak); Linear'ın `rgb(94,106,210)` rengi; Framer'ın parlayan mavi kenarlı ajan sohbeti ve "agent" anlatısı; Vercel üçgeni ve üç kolonlu hero; Apple ürün-fotoğraf hero'su, konfeti kampanyası, gri `#f5f5f7` döşeme ızgarasının birebir kopyası; hepsinin başlık metinleri; **logo duvarı** (zaten dürüstlük kuralıyla yasak).

## 5. Mevcut KARAYS'ın zayıflıkları

Not: Tam sayfa karesi 227 px genişliğe küçüldüğü için bölüm yapısı okunabildi, ayrıntı okunamadı.
- **Hero çok yük taşıyor (karay-d):** Ggerçek ekran görüntüleri üst üste, yazılar okunamayacak kadar küçük, sağdaki robot maskot, yüzen "Taslak/Önizleme/Canlı" ve "Sürüm geçmişi" hapları dağınık. Odak noktası yok.
- **3B çizgi film robot maskotu** stok hissi veriyor, mimari/ciddi emlak diliyle çelişiyor.
- **Çerez kutusu ilk ekranda içeriğin üstünü kapatıyor** (karay-d, karay-m, ofis-ana-d, ofis-ilan-d); mobilde ekranın dörtte birini kaplıyor.
- **Pazarlama sayfası (karay-d-full):** koyu lacivert / beyaz bantlar dalgalı ayırıcılarla tekrarlıyor, aralarda aynı yuvarlak beyaz kart ızgarası. Bölümler birbirine benziyor, ritim yok.
- **Poppins benzeri geometrik sans (tahmin)** tek başına kullanılmış, hiyerarşi tek kalınlıkta, tracking gevşek, başlık ile gövde arasında karakter farkı yok.
- **Panel dashboard (after-admin-dashboard):** her şey aynı beyaz, aynı yarıçaplı kart, aynı gölge. KPI dörtlüsü, ardından iki istatistik şeridi, üç eşit kart, iki eşit tablo. Hangisi önemli belli değil.
- **Kurulum kontrol listesi** sekiz küçük eşit kutu, ilerleme halkası %13; kutular ürünün en önemli akışını (yayınlama) vurgulamıyor.
- **Grafik neredeyse düz sıfır çizgisi** sonda tek sıçrama; boş durum tasarımı yok. Tabloda "E2E test", "Kabul testi" gibi test verisi görünüyor.
- **Kenar çubuğu alt öğesi ("Ayarlar") profil bloğunun altında kesiliyor** (dashboard, sol alt).
- **Platform paneli (after-platform-home):** koyu lacivert üst şerit + yedi sekme, sonra aynı kart tipinde sıfırlarla dolu sayaçlar; "Son işlemler" sütununun solunda büyük boş alan; aynı "giriş yaptı" satırı altı kez tekrarlıyor.
- **Ofis sitesi (ofis-ana-d, ofis-ilan-d):** düz vektör bina ve oda illüstrasyonları clip-art gibi; yuvarlak köşeli hero kutusu ve standart arama çubuğu şablon emlak sitesi görünümünde. Giriş ekranı (giris-ofis-d) ortalanmış tek beyaz kart, markaya özgü hiçbir şey yok.
- **Marka kimliği ayrışmıyor:** KARAYS (lacivert/mavi) ile ofis sitesi (yeşil/krem) arasında ortak tasarım dili yok.

## 6. Konsept hamleleri

### A · Obsidian (karanlık, katmanlı, teknoloji)
Kaynak: Linear, Framer, Vercel (tipografi).
1. **Hero:** Sol hizalı başlık 64/64 px, ağırlık 500, tracking -2.5% (Geist). Gövde #090C14, metin #E8ECF8, ikincil #8791A8. Başlığın ikinci yarısı ikincil gri.
2. **Renk oranı:** %92 grafit/gece mavisi, %6 gri-mavi çizgi/metin, %2 vurgu (#637BFF yalnız birincil buton, odak, canlı durum noktası). Elektrik moru yalnız tek bir sahnede (kontrol merkezi) görünür.
3. **Ürün sunumu:** Gerçek panel ekran görüntüsü hero altında kesilir (Linear/Framer deseni), kaydırmayla 3 katmana ayrılır (kenar çubuğu, KPI, tablo), katmanlar z ekseninde 24 px aralıkla. Etiket Geist Mono 12 px: "KATMAN 01 / KENAR ÇUBUĞU".
4. **Bölüm düzeni:** Sol 5/12 sütun başlık, sağ 7/12 sütun açıklama (Linear d-3), bölümler 1 px #25324A çizgiyle ayrılır, kart yok.
5. **Mimari ızgara:** 64 px kadastro ızgarası, %4 opaklık, hero'da imleçle 120 px yarıçaplı spotlight (seviye 3).
6. **Yayın akışı:** Dört adım yatay hat, "+" ile açılan satırlar (Linear d-2 listesi), adımlar kaydırmayla sırayla yanar.
7. **Butonlar:** Pill, 40 px yükseklik, birincil açık gri dolgu (#E5E7EE, koyu metin), ikincil şeffaf + 1 px kenar.
8. **Mobil:** Hero başlığı 40/40 px, ürün görseli taşırıp %20 kırpılır, tek hamburger.

### B · Signature (editoryal, sıcak, lüks)
Kaynak: Apple (sahne ritmi), Stripe (çizgili çerçeve, hafif ağırlık), Vercel (boşluk).
1. **Tipografi:** Cormorant Garamond, başlık 80/76 px, ağırlık 400 (Stripe'ın 300'ünün karşılığı), tracking -2%; gövde Manrope 17 px/28 px. Italik vurgu yalnız bir kelimede.
2. **Renk oranı:** %55 krem #F8F6F0, %30 koyu orman #101311/#22352B sahneleri, %12 doğal taş #E9E1D1, %3 şampanya altın #B69A65 (yalnız ince çizgi, numara, bağlantı).
3. **Sahne ritmi:** Apple gibi tam genişlik sahneler: krem → koyu yeşil → taş → krem. Her sahnede tek fikir, tek görsel, en fazla iki buton.
4. **Numaralı bölüm kapakları:** "I. Yayın akışı" büyük rakam + ince altın çizgi; dergi iki sütunu (7/5) sol metin sağ ekran.
5. **Ürün sunumu:** Tema ekran görüntüleri sanat baskısı çerçevesinde (paspartu 24 px, 1 px altın kenar, gölgesiz). 18 aile yatay galeride, kaydırma yönünde yan kayar; altında aile adı serif 20 px.
6. **Hareket:** Kırpma maskesiyle açılan görseller (clip-path, 700 ms, ease-out), sahne geçişlerinde 240 ms opaklık. Paralaks yalnız seviye 3.
7. **Düğmeler:** Köşesiz (0–2 px), birincil koyu yeşil, ikincil yalnız altın alt çizgi + ok.
8. **Mobil:** Başlık 44/44 px, yatay galeri parmakla kaydırma, sahneler tek sütun, tam genişlik düğme.

### C · Future (asimetrik, oyun alanı, açık/koyu dönüşümü)
Kaynak: Stripe (canlı ürün sahnesi), Apple (döşeme ızgarası), Framer (ürün-içi demo), Linear (iki tonlu başlık).
1. **Tipografi:** Space Grotesk başlık 72/68 px, 500, tracking -4% (Framer); gövde Plus Jakarta Sans 16 px.
2. **Bento ızgarası:** 12 sütun, 5 farklı blok boyutu (2×2, 2×1, 1×1, 3×1, 1×2), aralık 12 px (Apple), yarıçap 20 px, gölge yok, kenar yok, blok rengi yüzeyi belirler.
3. **Sahne dönüşümü:** Açık (#F8FAFC) hero → koyu (#111023) "oyun alanı" → açık. Geçiş 160 px yüksekliğinde tek mesh gradyan şeridi (yalnız burada gradyan).
4. **Renk oranı:** %60 yüzey (açık/koyu), %30 ikincil yüzey, %8 mor #7959EA, %2 turkuaz #49C6B8 (yalnız "Canlı" durum).
5. **Oyun alanı:** Mini ofis sitesi çerçevesinde 15 temadan palet seçicisi, tıklayınca site canlı değişir. Taslak→Canlı kaydırıcısı 4 adımlı. Bu, Stripe'ın canlı sahnesinin KARAYS karşılığı.
6. **Rakam bloğu:** 18 aile, 15 tema, 12 özellik, 5 rol, 4+4 adım tek bir geniş döşemede, mono rakamlar 96 px; yalnız gerçek sayılar.
7. **Düğmeler:** Karışık: birincil 12 px yarıçaplı dolgu, ikincil pill; ok simgesi hover'da 4 px kayar.
8. **Mobil:** Bento tek sütuna iner ama blok yükseklikleri farklı kalır; oyun alanı alt sayfa (bottom sheet) olarak açılır.

Tüm konseptler için ortak hatırlatma: çerez kutusu ilk ekrana oturmasın (alt çubuk, en çok 56 px), panelde ilk ekran tek bir odak (yayın durumu), test verisi gösterilmesin, boş durum ve yükleme iskeleti markaya özgü çizilsin.
