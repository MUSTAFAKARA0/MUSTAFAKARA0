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
1. **Oyun alanı:** 5 tema (15'ten), 6 palet (gerçek adlar), 4 yazı tipi; seçimde dairesel "wipe" + renk geçişi. Mobilde alt sayfa (bottom sheet).
2. **Yayın akışı:** Taslak → Önizleme → Canlı → Önceki sürüm; sekmeler, ok tuşları ve kaydırıcı; ziyaretçi ve ofis görünümü ayrı gösterilir.
3. **İlan filtresi:** FLIP ile yumuşak yeniden dizilim, boş durum.
4. **Form:** doğrulama, hata sarsıntısı, başarı animasyonu; gönderim kapalı.
5. **Panel:** tema geçişi (View Transitions + dairesel açılış), sparkline'lar, grafik (7/30/90, imleç/ok tuşu okuması), marka iskeleti ("Yükleme durumunu göster"), boş durum (randevu).

## Hareket seviyeleri (`<html data-motion>`)
0 kapalı · 1 yalnız opaklık/kısa geçiş · 2 dengeli (varsayılan: giriş, kademeli metin, sayaç, mikro etkileşim) · 3 sinematik (paralaks, imleç ışığı, manyetik CTA). Seçici başlıkta/alt bilgide/panel kenar çubuğunda; `localStorage` (try/catch). `prefers-reduced-motion` → 0'a zorlanır; < 768 px veya ≤ 4 çekirdek → en fazla 2. JS yoksa/seviye 0'da gizleme yok.

## Dürüstlük ve bilinçli sınırlar
- Sayılar yalnız 18/15/12/5/4+4. Fiyat, ilan, sürüm numaraları ve panel değerleri "örnek veri" etiketli (12 ilan, 94 görüntülenme, 14 talep, 0 randevu).
- Oyun alanı palet renkleri gerçek paletlerin yaklaşık önizlemesidir. Günlük seri (94/14 toplamına uyan) uydurma dağılımdır, örnek etiketlidir.
- SSS, adımlar, güvenlik, roller sunucu tarafında HTML'dir; JS yok ise de okunur.
- Grafikte klavye okuması var, ama tam tablo alternatifi yok. Kaydırıcı ve sekmeler ekran okuyucuyla yalnız temel düzeyde sınandı.
