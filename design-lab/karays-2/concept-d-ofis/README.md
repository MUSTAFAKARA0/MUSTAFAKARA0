# Konsept D · Ofis paneli (beyaz etiket, ofis rengi)

`panel.html` açın. Renk anahtarları: `zumrut` (takma ad `yesil`), `lacivert`, `bordo` (takma ad `kirmizi`), `sari`; tema `?tema=dark|light`. Sağ üstteki "Prototip · ofis rengi" denetimi (ok tuşlarıyla gezilir) 4 ofis rengini canlı değiştirir; `?renk=sari&tema=dark` da çalışır.

## Concept D'den farklar
- KARAYS mavisi ve logosu panelden kalktı (yükleme çubuğu, "Siteyi gör" bağlantısı). Sahip kararıyla yan menü altında yalnız düz metin "KARAYS altyapısıyla çalışır" (ink-3, yan menü zeminine AA) ve kurulum kartında "KARAYS ekibi yardımcı olur" satırı (ink-3) var; logo/mavi yok. Yerine ofis adı + baş harf işareti (EG).
- Tüm renkler `ofis-theme.js` ile ofis renginden türetilir (satır içi `:root` değişkenleri); `tokens.css` yalnız JS'siz geri dönüş taşır. Bileşen CSS'i hâlâ `var(--…)` kullanır.
- Yan menü ofis renginin derin tonu; aktif menü, sayaç, hareket seçici, odak halkası bu tondan türer. Yayın durumu çizgisi, KPI vurgu kartı, grafik çubukları, parsel çizgileri ofis renginde ("Canlı" artık yeşil değil ofis rengi).
- Yeni belirteçler: `--brand-text` (bağlantı metni), `--line-ui` (kontrol kenarı ≥3:1), `--side-*`. `--draw` hem çubuk hem çizgi için ≥3:1.
- Demo çubuğu yapışkan; değiştirici içinde. Koyu tema da ofis tonlu.

## Türetme tablosu (gerçek `theme.ts` matematiği: parse/toHex/luminance/contrastRatio/mix/foregroundFor/ensureContrast)
| Token | Açık | Koyu |
|---|---|---|
| bg / surf | beyaz | P'den hedef parlaklığa (0.007 / 0.019) |
| bg-2, bg-3, brand-soft | mix(P, beyaz, .035 / .08 / .10) | P'den parlaklık 0.012 / 0.036 / 0.045 |
| ink, ink-2, ink-3 | tonlu koyu; tüm açık zeminlere ≥14 / 7 / 4.5 | tonlu açık; aynı eşikler |
| brand (dolgu) | P; üstündeki yazı beyaz/koyu ≥4.5 olacak kadar ayarlanır | P'nin açılmış hâli ≥4.5 |
| on-brand | foregroundFor(brand) | aynı |
| brand-hover | beyaz yazıda mix(brand, siyah, .86); koyu yazıda açılır | açılır |
| brand-text / brand-ink | ensureContrast(P, tüm zeminler, 4.5 / 7) | aynı |
| draw (çubuk, çizim, düğüm) | ensureContrast(P, surf/bg-2/bg-3, 3) | brand-text |
| focus | ensureContrast(P, tüm zeminler, 3) | 4.5 |
| live | brand-text (ofis rengi) | aynı |
| sun / sun-soft / sun-ink | ofisin ikinci rengi (accentColor): 3:1 / mix .14 / 4.5:1 | 4.5:1 |
| line-ui | ensureContrast(mix(P, beyaz, .5), zeminler, 3) | aynı |
| side-bg | mix(P, siyah, .55), açık metne ≥9 olana dek koyulaşır | P'den parlaklık 0.004 |
| side-ink/2/3, side-act, side-hi, side-focus | yan menü zeminlerine ≥7 / 4.5 / 3-4.5 hesaplı | aynı |

`theme.ts`'ten iki küçük genişletme: (1) `foregroundFor` boşluğu (parlaklık ≈0.18–0.22'de hem beyaz hem koyu yazı <4.5) için `fill()` dolgu rengini kaydırır; (2) `ensure()` birden çok zemine karşı en kötüsünü sağlar.

## Doğrulama
`node check-contrast.cjs` → `contrast.md` (4 renk × açık/koyu × 72 çift + 3022 rastgele/uç renk stres testi, 0 hata). Ekran görüntüleri `shots/` (yeşil, sarı, lacivert, bordo; sarı ve yeşil açık+koyu; 6 genişlik).

## Bilinen sınırlar
- Devre dışı "Yayınla" düğmesi WCAG gereği kontrast dışı; sarıda solgun görünür.
- Dekoratif çizgiler (`--line`, kart kenarı, ızgara) kontrast hedefi dışı bırakıldı.
- Koyu temada ana renk koyu ofislerde (yeşil, lacivert) açılırken grileşir; saf doygunluk korunmaz.
- Aksan rengi ofis başına prototipte sabit atanmış (gerçek uygulamada accentColor ayarı).
- Hesaplanan tokenlar test edildi; DOM'daki her gerçek metin/zemin çifti otomatik taranmadı.
- Ekran görüntüleri için aracın `file://` yüklemesi nedeniyle renk `html[data-ofis]` ile seçildi (geçici kopyalar).

## Düzeltme turu (değerlendirme 85 → hedef ≥90)
- **Parlak ofis renkleri** (parlaklık > 0.3, ör. sarı): açık temada yan menü krem tonlu açık + doygun ofis rengi aktif öğe + koyu yazı; koyu temada yüzey doygunluğu düşürülür (çamurlaşma yok). Kural parlaklığa bağlı, renk adı yok. Çubuklar `ensure` ile 3:1'e en yakın (adım %6) parlaklıkta.
- **Koyu tema**: ana renk/odak/çubuk HSL açıklığıyla açılır (ton + doygunluk korunur); düğme gri değil doygun.
- **İmza**: "Sizin ofisiniz" pafta damgası (ofis baş harfleri + tarama + kesik köşe), ofis renginde; veri uydurulmaz.
- Devre dışı Yayınla: kesik kenarlı açık görünüm (ink-3/bg-3 ≥4.5) + gerekçe metni (ink-2, ≥4.5). Demo/uyarı bantları ofis renginde. Kart altı boşlukları kapatıldı; 390 px sayfa 6768 → ~6060 px (sürüm geçmişi yatay kaydırma, kurulum listesi 2 sütun, parseller 6 sütun; değerler korunur).
- **JS**: toplam 22.0 KB (motion 6.6 + panel 6.7 + ofis-theme 7.8 + ofis-pick 0.9). Okunur kaynak `src/`, `node build-js.cjs` yorum/girinti temizleyip kök dosyaları üretir. Token çiftleri testi `ofis-pairs.js` (üretimde yüklenmez). Yalnız seçili ofis hesaplanır; demo değiştirici `ofis-pick.js`.
