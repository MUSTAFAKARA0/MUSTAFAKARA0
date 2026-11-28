# KARAYS Signature (Konsept B)

Basılı bir monograf gibi kurgulanmış editoryal gayrimenkul evi: koyu orman yeşili, şampanya altını, krem ve doğal taş.

## Dosyalar
`index.html` (karays.com), `panel.html` (ofis paneli, açık + koyu orman), `tokens.css` (tüm belirteçler; ham renk yalnız burada), `base.css`, `site.css`, `panel.css` (yalnız `var(--…)`), `motion.js` (tek motor, ~20 KB), `shots/`.

## Kararlar
- Tipografi: Cormorant Garamond (başlık, italik vurgu tek ifade) + Manrope (arayüz). Sahneler `.scene-cream/stone/forest/moss` ile yüzey belirteçlerini değiştirir; panel temaları aynı belirteçleri kullanır.
- Altın: metinde koyulaştırılmış (`--gold-700`, AA); `--gold-500/600` yalnız çizgi ve büyük rakam/başlık.
- Dil: köşesiz, 1 px altın çizgi, numaralı bölüm kapakları (I–VIII), dergi sütunları, "Pl. 01" baskı etiketleri. Ekran görüntüleri paspartulu sanat baskısı; üzerinde "Gerçek ekran görüntüsü · örnek ofis verisi".
- Mimari his: SVG cephe çizimi (kolon akslı), ofislerin ayrı parsellerde gösterildiği yalıtım planı, cetvel biçiminde kurulum adımları.
- Düğmeler: "oyma plaka" (çift iç çizgi + dolgu süpürmesi) ve yeniden çizilen alt çizgi kuralı.
- Yayın akışı: kaydırmayla Taslak → Önizleme → Canlı → Önceki sürüm; aynı baskı gri/taramalı, renkli, katmanlı hale geçer.
- Panel: ilk ekranda tek odak (yayın durumu), KPI'lar kutu değil defter satırı, markalı yükleme iskeleti (plan çizimi + 3 turluk parıltı), çizimli boş durum, daire perdeli tema geçişi (View Transitions, yoksa anında).

## Hareket seviyeleri (`<html data-motion>`)
0 Kapalı: her şey görünür, geçiş yok. 1 Minimal: yalnız opaklık. 2 Dengeli (varsayılan): kelime maskeleri, clip-path baskı açılışı, çizgi çizimi, sayaçlar, sayfa perdesi. 3 Sinematik: paralaks, bölüm perdesi (clip-path), imleç ışığı, manyetik CTA. Seçici sol/sağ altta; `localStorage` (try/catch). `prefers-reduced-motion` veya <768 px / ≤4 çekirdek sınırlar ve seçici bunu söyler.

## Bilinçli sınırlar
Form gönderimi kapalı (doğrulama + başarı/hata gösterilir). Panel toplamları örnek veridir; grafik tarihsiz, taramalı bir "örnek eğri"dir ve gerçek günlük veri değildir (ipucu/tarih yok). Hareket seçici başlıkta (panelde üst çubuk, dar ekranda çekmece) durur; içeriği kapatmaz. Seviye 3: bölümler çerçeveli levha gibi yükselir (clip-path perdesi), bulanıktan netleşen başlıklar, imleç ışığı. Hero ekran görüntüsü üstteki "demo ortamı" şeridi kırpılarak gösterilir. Mimari fotoğraf yoktur; çizim ve gerçek ekranlar kullanıldı. Yan menü bağlantıları prototipte çalışmaz.
