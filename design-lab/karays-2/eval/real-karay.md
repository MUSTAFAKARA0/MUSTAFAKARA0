# Gerçek sayfa /karay · "D Gün Işığı" uygulama değerlendirmesi

Kanıt: eval/real-karay/ (shoot.mjs, t1-t3.mjs, real-*/proto-* PNG, lh.json, crop-theme-preview.png, menu-open-390.png, form-empty-1440.png).
Taşma 0 (320/390/768/1024/1440/1920, rm + no-preference), konsol hatası 0, dış istek 0 (onaysız), alt'sız img 0, tek h1.
Lighthouse mobil (lab, E2E eşzamanlı çalışırken): Performans 58, Erişilebilirlik 100, En iyi uygulamalar 100, SEO 100; LCP 5,4 s, CLS 0, TBT 990 ms (FCP 1,3 s, SI 2,3 s).

## Puan: 79/100
| Ölçüt | Puan | Kanıt |
|---|---|---|
| Görsel /20 | 17 | Hero/oyun alanı/panel/özellik/kadastro prototiple piksel düzeyinde aynı (real-1440-rm vs proto-1440-rm). Eksiler: "15 tema" canlı önizlemede okunmaz metin; 390'da maskot hero başlığını kapatıyor; bölüm numaraları bozuk |
| Marka /15 | 14 | Gerçek logo webp (97x31) header/sheet/footer, maskot gerçek PNG; uydurma sayı yok (taranan %/yorum/referans eşleşmesi 0) |
| Özgünlük /15 | 12 | Prototipin imzası korunmuş; eklenen tema/video bölümleri jenerik SaaS bileşeni |
| UX /15 | 12 | Menü, kaydırıcı, oyun alanı, SSS, harita iyi; form hatalarında aria-invalid yok, odak gövdeye düşüyor |
| Hareket /10 | 8 | 0-3 çalışıyor (data-motion off/1/2/3), 4 çekirdekte 3 devre dışı, RM→0 ve etiket "sistem: azaltılmış"; hero duraklat çalışıyor |
| Mobil /10 | 8 | Taşma 0, burger 44x44, sheet odak tuzağı + Esc odağı burger'a verir; 390'da 44 px altı: çerez düğmeleri 36 px, satır içi bağlantılar |
| Performans /10 | 5 | LH 58, LCP 5,4 s (hero img fetchpriority yok), TBT 990 ms, ~211 KB JS transfer (rubrik ≤30 KB; Next çatısı), DOM 1.241 |
| Erişilebilirlik /5 | 3 | LH 100, kontrast ≥5,3:1 (ölçülen asgari gerçek metin), ama form aria-invalid/odak yok, tema önizlemesinde AA altı metin |

## Sadakat kararı: YÜKSEK (~%90) ama prototipten sapma ve ek bölümler var
Aynı: hero (başlık, eyebrow tek satır, tema pencereleri + telefon, sahne, skyline), yayın kaydırıcısı (Taslak/Önizleme/Canlı/Önceki sürüm klavyeyle), oyun alanı (palet/düzen, `<b>` metin olarak kalır, boş ad geri düşer), 12 parsel özellik ızgarası, kadastro haritası (Enter/Space aria-pressed, 7 parsel), SSS (6), form düzeni, footer skyline.
Sapmalar: (a) gerçek sayfa 3.000 px uzun: yeni "07 · 15 tema canlı önizleme" ve "08 · Tanıtım videosu" bölümleri prototipte yok; (b) "Müşteri girişi", maskot, çerez bandı, Talep türü seçici, uzun yasal footer eklenmiş (kabul edilebilir, gerçek ürün); (c) bölüm numaraları: 07 (tema), 08 (video), sonra tekrar 07 (güvenlik), 10 (kurulum) -> 09 yok, 07 iki kez; (d) hareket seçicide "1 2 3" rakamları farklı glif ("1" altı çizgili/eğik) görünüyor, prototipte düz.

## ENGELLER
1. **Okunamayan metin (tema önizleme mini sitesi, #tasarimlar altı "15 tema")**: "Size uygun gayrimenkulü bulun." koyu lacivert, fotoğraf üzerinde (üstü çizili gibi), "Bize ulaşın", "Ara", "Bilgi al" koyu yeşil üstüne koyu metin, "Değerleme talebi" beyaz üstüne beyaz (crop-theme-preview.png; 390'da aynı). Dört tema CSS değişkeni (düğme/hero metin rengi) yanlış.
2. Diğer engel yok: dürüstlük ihlali yok, dış ağ yok, JS hatası yok, taşma 0, menü klavyeyle kullanılabilir.

## Diğer bulgular
- Form: boş gönderimde yalnız onay kutusu hatası + genel "Lütfen işaretli alanları kontrol edin" görünüyor; `aria-invalid` 0, `aria-describedby` 0, odak body'de (prototipte ilk geçersiz alan odaklanıyordu). Başarı yolu bilerek denenmedi (gerçek POST yan etki yaratır).
- Çerez bandı (fixed, sol alt) 1440'ta oyun alanı kontrolünü ve 390'da hero görselini örtüyor; düğmeler 36 px.
- 390 hero: maskot "AİLE 1/5 · ARCHITECTURAL" başlığının üstüne biniyor (real-390-rm.png).
- Hero görseli (LCP) lazy değil ama priority/fetchpriority=high yok; tema galerisi 47/52 img lazy (iyi).
- Hareket seçici hardwareConcurrency=8 ile 3 açılır, hata yok (4 çekirdekte disabled, title yok -> neden belirtilmiyor).
- Kontrast: asgari gerçek metin 5,33:1 (mono "Parsel", #50628a/#e7f1ff); odak halkası 3 px #004cfa.

## Öncelikli düzeltmeler (en çok puan)
1. Tema önizlemesinde düğme/başlık renk değişkenlerini düzelt (Ara, Bize ulaşın, Bilgi al, Değerleme talebi, hero H); her tema için ≥4,5:1. (+blocker, +3-4 puan)
2. Hero LCP görseline `priority`/fetchpriority=high, boyutu `sizes` ile küçült; ağır istemci bileşenlerini (tema önizleme, video, kadastro) dinamik içe aktar/etkileşimde yükle -> TBT <300 ms (+4 perf).
3. Form: boş/hatalı gönderimde ilk geçersiz alana odak, her alana aria-invalid + aria-describedby, alan içi hata metni.
4. Bölüm numaralarını düzelt (01…12 ardışık, 07 tekrarı kalksın).
5. Mobil: maskotu hero altyazısından uzaklaştır/gizle (≤420 px); çerez bandı düğmelerini 44 px yap, hero'yu örtmeyecek şekilde kompakt yerleştir.
6. Hareket seçici rakam glifini düz yap (tabular lining, font-feature `"zero"`/`"ss"` kapat) ve seviye 3 devre dışı nedenini title/aria ile söyle.
7. Eklenen tema ve video bölümlerini prototipin dilindeki parsel/plan çizgisiyle uyumla (şu an "jenerik SaaS" kartı hissi; video kontrolleri koyu bloğu ayrı bir marka dünyasına çekiyor).
8. Satır içi bağlantılara (Bize yazın, Aydınlatma Metni, Çerez politikası) 44 px hedef (padding/min-height) ver.

## Yeniden doğrulanabilir
Lighthouse tek koşu, aynı sunucuda E2E ile yarışarak; TBT/LCP gürültülü olabilir, ancak LCP elemanı ve fetchpriority eksikliği yapısal bulgu.
