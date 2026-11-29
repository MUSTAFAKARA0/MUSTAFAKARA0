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
