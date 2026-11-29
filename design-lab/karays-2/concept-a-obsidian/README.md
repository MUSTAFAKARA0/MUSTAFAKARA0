# KARAYS Obsidian (Konsept A)

Dosyalar: `index.html` (karays.com), `panel.html` (ofis paneli, açık + koyu), `tokens.css`, `site.css`, `panel.css`, `motion.js` (motor, ~11 KB), `site.js`, `panel.js`. Dış kaynak yok; fontlar `../shared/fonts`.

## Yön
Gece mavisi + grafit, plan/kadastro ızgarası (32 px ince, 160 px ana çizgi) ve iki ışık katmanı (mavi, elektrik moru). Başlıklar çok sıkı (-5,5% iz, satır yüksekliği .94), mono mikro etiketler, kart yerine ince çizgi ve defter satırları. Her bölüm farklı düzen: z-ekseni hero, rakam şeridi, çizgili sorun/çözüm listesi, yapışkan sahne, kayan defter (özellikler), görüntüleyici + küçük resim kataloğu, izometrik güvenlik levhaları, merdiven (4 adım), SSS, form, dev anahat logolu footer.

## Belirteçler
Palet: #090C14 #0D1220 #131B2B #25324A, mavi #637BFF / #B6C5FF, mor #9B6BFF / #C6ADFF, canlı #5EE6A8 (yalnız "Canlı"), uyarı #FFC46B. Metin #EEF2FF (>15:1), ikincil #B4C0DC (~10:1), üçüncül #8B99BA (~6:1 ink-900 üstünde). Birincil düğme: koyu metin #090C14 / #B6C5FF (~11:1). Açık tema belirteçleri `[data-theme="light"]`. Tipografi: Geist (başlık 560) + Geist Mono. Ölçek: h1 44-96 px, h2 36-80 px, gövde 17 px.

## Düğmeler
Çentikli (iki köşe kesik) + bölünmüş ok hücresi; ghost çeşidi 1 px çizgili. Hover: ok 4 px kayar. Seviye 3: manyetik.

## Hareket seviyeleri (`<html data-motion>`, sol alttaki seçici)
0 hepsi statik, her şey görünür. 1 yalnız opaklık. 2 kelime maskeli başlık açılışı, kaydırma ile belirme, hero penceresi kaydırınca düzleşir, sayaç, sahne geçişleri. 3 ek: imleç ışığı + parlayan ızgara, hero paralaksı, hikâye sahnesinde imleç eğimi, manyetik düğme. `prefers-reduced-motion` → 0; < 768 px veya ≤ 4 çekirdek → en çok 2 (bu makine 4 çekirdek, seviye 3 test için çekirdek sayısı taklit edildi).

## Etkileşimler
Yapışkan yayın hikâyesi (Taslak → Önizleme → Canlı → Önceki sürüm; kaydırma ya da adım düğmeleri), tasarım ailesi görüntüleyici (ok tuşları), SSS, form doğrulama + başarı/hata (gönderim kapalı), animasyonlu mobil menü (odak tuzağı, Esc), panelde tema geçişi (View Transition), marka iskeleti ve boş durum, kenar çubuğu çekmecesi.

## Bilinçli sınırlar
- Hikâye katmanları gerçek ekran görüntüleridir, düzenleri şematiktir; sürüm numarası uydurulmadı.
- Panel grafikleri yalnızca ekran görüntüsündeki değerleri kullanır; görüntülenme eğrisi şematiktir ("örnek veri").
- Hukuki sayfalar, gerçek iletişim kanalı ve logo dosyası yok (logo işareti çizimdir).
- Fotoğraf yok; mimari his ızgara, levha ve gerçek tema ekranlarıyla verilir.
