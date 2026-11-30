# KARAYS 2.0 · Performans raporu (UI-05 / UI-12, karays.com)

> Yalnız laboratuvar ölçümü (Lighthouse mobil, simüle 4G + 4× CPU yavaşlatma, yerel üretim derlemesi, sayfa tek başına ölçüldü).
> Saha (gerçek kullanıcı) verisi bu dal canlıya çıkmadığı için yoktur; canlıya alınırsa Vercel Speed Insights ile ayrıca raporlanır.

## Sonuç (/karay, 29.11.2026)

| Ölçüm | Önceki canlı tasarım (taban) | D ilk uygulama | Düzeltme turu | Performans turu (son) |
| --- | --- | --- | --- | --- |
| Performans (3 koşu medyan) | ~89 | 58 (E2E ile eşzamanlı, güvenilmez) | 83 (77/83/84) | **90** (88/90/90) |
| LCP | — | 5,4 sn | 4,3–4,4 sn | 3,5–3,7 sn |
| TBT | — | 990 ms | 100–360 ms | 100–130 ms |
| CLS | — | 0 | 0 | 0 |
| Erişilebilirlik / En iyi uyg. / SEO | 100/100/100 | 100/100/100 | 100/100/100 | 100/100/100 |

Hedef performans ≥ 90 **sınırda** karşılandı: son ~20 koşuda puan 88–95 arasında oynadı; üçlü setlerin 6'sından 5'inde medyan ≥ 90.
LCP 3,5 sn, ana plandaki ≤ 2,5 sn hedefinin **üstündedir** (açık risk; aşağıda).

## Ne yapıldı (`performance-optimizer`, görünüm değişmeden)

1. `content-visibility: auto` — #akis'ten sonraki bölümler ekran dışındayken çizilmez (ilk stil+düzen işi ~%50 azaldı). Çapa bağlantısı
   kullanılınca (`#hash`, tıklama, `:has(:target)`) ve hareket kapalıyken (`data-motion='off'`) devre dışı; KARAY-13 çapa atlaması korunur.
2. Yazı tipleri — üç ailenin `latin-ext` dosyaları yalnız Türkçe'nin latin-dışı harflerini (Ğ ğ İ Ş ş) ve ₺ simgesini taşır (~55 KB → ~9 KB).
   ı, ç, ö, ü zaten `latin` dosyasındadır. Diğer latin-ext harfleri (ł, ő …) sistem yazı tipine düşer.
3. Görseller — video afişi görünüm alanına yaklaşınca, gizli hero tema görselleri sayfa yüklemesinden 1,2 sn sonra yüklenir.
4. JavaScript (~55 KB ham azalma) — çerez penceresi Radix/lucide'ı ilk pakete çekmiyor (dinamik kabuk), KARAY kök belgesi sonner'sız,
   `tailwind-merge` yerine küçük `cx`, Vercel analiz kitaplıkları dinamik içe aktarılıyor.

## Açık riskler

- LCP 3,5 sn (> 2,5 sn hedefi): simüle LCP, LCP'den önce istenen toplam bayta bağlı; daha fazla kazanım hero görsel/JS boyutunu küçültmeyi
  gerektirir (görsel değişiklik riski → sahip onayı).
- `fullPage` ekran görüntülerinde çizilmemiş bölümler boş görünebilir (yalnız test aracı etkisi; kullanıcı kaydırınca bölüm çizilir).
- Uzun sürüklemede kaydırma çubuğu bölümler ilk kez çizilene kadar hafif kayabilir; çerez penceresi kapanış animasyonu yok.

## Görünmez hız turu (30.11.2026; yalnızca ölçülen sayılar)

Kural: düzen ve görünüm değişmez. Yerel üretim derlemesi, Lighthouse mobil, sayfa tek başına ölçüldü.

**Yapılan:** `/karay` içinde aynı sayfaya ve yasal sayfalara giden `next/link` bağlantılarına `prefetch={false}` (logo, SSS "Bize yazın",
alt bilgi yasal bağlantıları, form KVKK bağlantısı). Sayfa yüklendikten sonra giden 5 `?_rsc` ön getirme isteği (~30 KB) ortadan kalktı;
toplam aktarım 459 KiB → 439 KiB. Görsel yeniden kodlanmadı (kaynaklar zaten 10-16 KB webp), boyut/`sizes` değişmedi.

| Ölçüm | Önce | Sonra |
| --- | --- | --- |
| Performans, ilk 3 koşu | 90 / 90 / 88 (medyan 90) | 91 / 90 / 90 (medyan 90) |
| 6 koşu (önce/sonra aynı koşullarda ardışık) | 95 / 91 / 94 / 94 / 100 / 89 (medyan 94) | 90 / 89 / 90 / 90 / 100 / 96 (medyan 90) |
| LCP (simüle) | 2,8–3,7 sn (iki koşuda 1,2 sn) | 3,4–3,7 sn (üç koşuda 1,2 sn) |
| TBT | 80–130 ms | 70–230 ms |
| CLS | 0 | 0 |

**Sonuç: ölçülebilir bir LCP/puan iyileşmesi yok**; fark koşullar arası gürültü içinde (aynı derlemede bile 88–100 ve LCP 1,2–3,7 sn).
LCP bimodaldir: gözlenen LCP, ilk boyamadan sonra gelen hero paragrafıdır (~280 ms; ilk boyama yalnızca logoyu çizer, paragraf
`font-display: optional` engelleme süresinde latin-ext yazı tipi gelene dek bekler). LCP bu anda başlamış istekleri (JS ~190 KB, yazı tipleri)
simülasyona kattığı için 3,5 sn çıkar; ilk boyama ile aynı ana düşen koşularda 1,2 sn çıkar.

**Denendi, geri alındı:** Jakarta/DM Sans `latin-ext` dosyalarını ön yüklemek (`preload: true`) 6 koşuluk setin 5'inde paragrafı ilk boyamaya aldı
ama ilk boyamanın kendisi gecikti (gözlenen LCP medyanı 152 → 170 ms); Lighthouse 93/95/91/94/99/92, LCP 2,9–3,3 sn (1 koşuda 1,2 sn).
Kazanç gürültüden ayırt edilemedi, yazı tipi ön yükleme politikası testini değiştirmeyi gerektirdiği için uygulanmadı.

**Görsel doğrulama:** önce/sonra tam sayfa 1440 ve 390, görünüm alanı 320/768/1024/1920 (hareketi azalt), pixelmatch eşik 0: tam sayfada
0 piksel fark; 320/1024: 0; 768: 13; 1920: 8 piksel (aynı derlemeyi iki kez çekince de 768'de 14 piksel: yakalama gürültüsü). Yeniden kodlanan görsel yok.

**Testler:** lint, tsc, test:unit (1401/1401) temiz; E2E karay-site, karay-branding, surface-isolation, font-isolation, responsive: 66 geçti, 1 atlandı.
KARAY-29 `--repeat-each 12 --workers 6`: 4 ayrı koşuda 12/12, 9/12, 10/12, 9/12 geçti; başarısızlıkların hepsi `organizations_reference_prefix_key`
çift anahtar fikstür çakışması (test gövdesine ulaşmadan, 0 ms), CLS başarısızlığı yok.

**Kalan LCP engeli (görünüm değiştirmeden aşılamayan):** ~190 KB çerçeve JS'i ve HTML içindeki RSC yükü (41 KB gzip) gözlenen LCP öncesinde istenir;
hedef ≤ 2,5 sn için sayfa mimarisi (daha az istemci JS'i / statik HTML) gerekir.
