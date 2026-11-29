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

## Güncel durum (tur 4)
- Gezinme: 1180 px ve üstünde satır içi menü (1180'de tek satıra sığar), altında hamburger + tam ekran perde menü. Başlığın altında sayfa geneli altın ilerleme çizgisi (2 px, kaydırmayla dolar, tüm seviyelerde görünür).
- Bölüm kapakları: her bölümde numara + ince çizgi çizimi (plan, galeri duvarı, merdiven, kolon ızgarası, pusula/ölçek, kademeli kat cephesi, kapı detayı, parsel planı) ve baskılarda kırpma işaretleri.
- Panel istatistikleri iki ayrı ölçekte: "Ziyaret ve ilgi" (ölçek 94) ve "Talep ve iletişim" (ölçek 14); gruplar birbiriyle karşılaştırılmaz. Yalnız ekran görüntüsündeki örnek toplamlar; günlük döküm, tarih veya trend yok.
- Panel üst çubuğu 1000 px altında yalnız simge gösterir; 1560 px üstünde içerik ortalanır.
- Mobil (390) sayfa uzunluğu ~15.300 px'ten ~12.000 px'e indirildi (sıkı dikey ritim, küçük numaralar, satır içi adım başlıkları).
- Galeri: son aileye gelince ileri düğmesi `aria-disabled`, sayaç "18 / 18 · son aile" olarak duyurulur.

## Tur 6 notları
- Büyük çizim dizisi: sokak cephesi (rakamlar şeridi), dört basamaklı kesit (yayın akışı), kademeli kat cephesi (kurulum). Üçü de kaydırmayla tamamlanır (seviye 2-3; bir kez tamamlanınca kalır; seviye 0-1'de ve JS yoksa tam görünür). Bölüm kapaklarındaki çizimler seriyi tamamlar.
- Seviye 3 ek etkisi: kapak çizimleri yavaş çizilir, kahraman çizimi imleçle ters yönde kayar (≥768 px).
- Mobil yayın aşamaları: her adım ayrı ölçek, ton ve kırpımla (taslak: gri + tarama, önizleme: sepya, canlı: renkli, önceki sürüm: yakın kırpım + katmanlı).
- Panel istatistikleri doğal birimleriyle (adet · 30 gün) ve birer cümlelik özetle.
- Not: `clip-path` ile gizlenen öğeler IntersectionObserver'ı tetiklemediği için maskeli öğeler üst öğeleri üzerinden açılır.
