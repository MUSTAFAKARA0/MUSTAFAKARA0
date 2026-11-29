# KARAYS Gün Işığı (konsept D)

Sahip geri bildirimi: koyu değil, açık, profesyonel, ayrıntılı, iç açıcı. Koyu sahne yok; yalnız panelde isteğe bağlı koyu tema.

## Dosyalar
`index.html` (karays.com), `panel.html` (ofis dashboard), `tokens.css` (tüm ham renkler/ölçüler), `base.css` (ortak), `site.css`, `panel.css`, `motion.js` (motor), `site.js`, `panel.js`. Dış kaynak yok. JS: index ≈ 17 KB, panel ≈ 13 KB.

## Kararlar
- **Palet:** saf beyaz + gökyüzü tonları (#f3f8ff…), logo mavisi (#004cfa), lacivert mürekkep metin, nane (Canlı), güneş amberi (yalnız çentik, rozet, vurgu çizgisi). Mor-mavi gradyan yok.
- **Tipografi:** Plus Jakarta Sans (başlık, −3,5 %), DM Sans (gövde), Geist Mono (pafta etiketleri). İki tonlu başlık: ilk yarı mürekkep, ikinci yarı mavi.
- **Şekil dili:** kesik köşeli "parsel" (`.pc`, clip-path + 1 px çizgi), 12 px düğme, pencere 12 px. Cam yalnız yapışkan header'da.
- **Mavi plan çizimleri:** cephe şeridi (hero, footer), kat planı (pafta B-02 künyesiyle), parsel ayak izleri; `--p` ile kaydırdıkça tamamlanır, bir kez tamamlanan geri silinmez.
- **İmza anları:** hero'da beyaz etiket yeniden giydirme (5 gerçek tema, duraklat/oynat/ileri/geri, seviye < 2'de durağan), Taslak→Önizleme→Canlı→Önceki sürüm kaydırıcısı (ziyaretçi/siz görünümü), oyun alanı (6 palet × 3 düzen × ofis adı), 12 parsel bento, 18 aile galerisi, kadastro haritası (klavye + dokunma, "Erişim yok").
- **Panel imzası:** Dashboard başlığında cetvel çizgisi; yayın çizgisi (4 durak, tıklanır) + sürüm parselleri (örnek sürüm numaraları, etiketli); tek ölçekli "ölçüm cetveli" (günlük seri uydurulmaz); 12 hücrelik portföy ölçerleri; 7/90 gün seçilince dürüst boş durum; markalı yükleme iskeleti (plan ızgarası + amblem, 4,2 sn sınırlı); açık/koyu tema (dairesel geçiş).
- **Dürüstlük:** yalnız 18/15/12/5/4/4 sayıları; panelde gerçek örnek değerler ("örnek veri" etiketleri), test verisi ("E2E", "Kabul testi") yerine "Örnek ziyaretçi".

## Hareket
`data-motion` 0–3, seçici hem sitede hem panelde (localStorage, try/catch). reduce → 0; < 768 px veya ≤ 4 çekirdek → en fazla 2. Seviye 3: imleç ışığı/derinlik, manyetik CTA, panelde dairesel tema geçişi. Seviye 0/JS yok → tüm metin görünür.

## Bilinçli sınırlar
Form gönderimi kapalı (prototip). Oyun alanı paletleri gerçek temaların sadeleştirilmiş örneğidir. Tema ekran görüntüleri 704 px olduğundan büyük ekranda yumuşak görünür. Panelde yan menü kısa ekranlarda kendi içinde kayar.
