# KARAYS Future (Konsept C)

Dosyalar: `index.html` (karays.com), `panel.html` (ofis paneli, açık + koyu), `tokens.css`, `base.css`, `site.css`, `panel.css`, `motion.js` (motor), `site.js`, `panel.js`, `shots/`.
Ağ, paket veya dış kaynak yok; fontlar `../shared/fonts/fonts.css`. Sayfa başına JS: motion.js + site.js ≈ 20 KB, motion.js + panel.js ≈ 17 KB (sıkıştırmasız).

## Tasarım kararları
- **Sahne ritmi:** açık (hero) → koyu (oyun alanı + filtre) → açık (yayın akışı) → açık-2 (bento) → koyu (18 aile, güvenlik, roller) → açık (4 adım, SSS + form) → koyu (alt bilgi). Sahne sınırlarında tek, statik gradyan-mesh şeridi (radyal gradyanlar; yalnız `transform` ile kayar, seviye 2-3 ve `animation-timeline: view()` destekliyse).
- **Tipografi:** Space Grotesk, 7 rem'e kadar, izlenim -4,5%, satır 0,96; Plus Jakarta Sans gövde; Geist Mono mikro etiketler ("ADIM", "AİLE 07/18"). İki tonlu başlıklar.
- **Düğme dili:** iki parçalı (etiket + ok karosu, 3 px aralık); hover'da köşeler yaylanır, ok ↗ → → döner ve gövdesi uzar. İkincil: pill + "+" → "×" morph.
- **Bento:** 12 özellik, 5 farklı boyut (2x2, 1x2, geniş, kare, tam genişlik) ve farklı içerik türleri (gerçek ekran, kod, sparkline, telefon çerçevesi, alan adı çubuğu, rakam karosu).
- **Renk:** %60 yüzey, mor vurgu, turkuaz yalnız "Canlı". Koyu yüzeyde vurgu #A58BFF, açıkta #5B3FD1 (metin ≥ 4,5:1).
- Ham renk yalnız `tokens.css`'te; oyun alanı paletleri de orada (`[data-pal]`, `[data-th]`, `[data-font]`), JS yalnız öznitelik değiştirir.

## Etkileşimli bileşenler
1. **Hero oyun alanı + oyun alanı:** hero'da 6 paletle renklenen küçük ofis sitesi; ana oyun alanında 5 tema (15'ten), 6 palet (gerçek adlar), 4 yazı tipi, seçimde dairesel "wipe". Mobilde alt sayfa (bottom sheet).
2. **Yayın akışı:** Taslak → Önizleme → Canlı → Önceki sürüm; sekmeler, ok tuşları, kaydırıcı; ziyaretçi ve ofis görünümü ayrı, sticky sol sütunda "Adım n/4" göstergesi.
3. **İlan filtresi:** FLIP ile yumuşak yeniden dizilim, boş durum.
4. **Form:** doğrulama, sarsıntı, kompakt başarı özeti (girilen alanlar listelenir); gönderim kapalı.
5. **Panel:** dairesel tema geçişi (View Transitions), tıklanabilir yayın akışı çizgisi (gerçek adım metinleriyle), yalnızca **gerçek örnek toplamları** gösteren karşılaştırma çubukları (94 görüntülenme, 14 talep, 7 + 7 kaynak; hepsi aynı ölçekte, 94 = tam genişlik), `<details>` içinde veri tablosu, marka iskeleti ("Yükleme durumunu göster"), randevu boş durumu.

## Marka imzası
"Plan" dili: kadastro ızgarası, ada/parsel çizimi, bölümlerde "Plan 01…08" mono etiketleri, panelde yayın kartı üzerinde parsel kaplaması ve KPI kartlarında soluk parsel blokları (dekor, veri değil).

## Hareket seviyeleri (`<html data-motion>`)
0 kapalı · 1 yalnız opaklık/kısa geçiş · 2 dengeli (varsayılan: giriş, kademeli metin, sayaç, mikro etkileşim) · 3 sinematik (bento ve ürün penceresinde eğim, hero çiziminde imleç derinliği + kaydırma paralaksı, imleç ışığı, manyetik CTA). Seviye 3 dar ekranda veya ≤4 çekirdekte kapalıdır; seçici bunu notla belirtir. Seçici başlıkta/alt bilgide/panel kenar çubuğunda; `localStorage` (try/catch). `prefers-reduced-motion` → 0'a zorlanır; < 768 px veya ≤ 4 çekirdek → en fazla 2. JS yoksa/seviye 0'da gizleme yok.

## Dürüstlük ve bilinçli sınırlar
- Sayılar yalnız 18/15/12/5/4+4. Fiyat, ilan, sürüm numaraları ve panel değerleri "örnek veri" etiketli (12 ilan, 94 görüntülenme, 14 talep, 0 randevu, kaynaklar 7 + 7).
- **Günlük seri yok:** panelde tarihli/uydurma günlük grafik kaldırıldı; yalnız toplamlar ve tablo alternatifi var. KPI'lardaki parsel çizimleri dekordur.
- Oyun alanı palet renkleri gerçek paletlerin yaklaşık önizlemesidir.
- SSS, adımlar, güvenlik, roller sunucu tarafında HTML'dir; filtre ve yayın akışı bileşenleri JS ister.
- Başlık koyu/açık sahneyi izler; sahne sınırındaki mesh şeritlerinde bir önceki sahnenin rengini korur.
