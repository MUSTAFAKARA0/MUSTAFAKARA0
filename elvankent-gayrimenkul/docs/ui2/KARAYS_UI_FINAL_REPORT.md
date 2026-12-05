# KARAYS 2.0 · Final rapor (UI-15)

> 05.12.2026. Yalnız ölçülen ve gerçekleşen işler yazılır. Ayrıntı: [KARAYS_UI_PROGRESS.md](KARAYS_UI_PROGRESS.md),
> performans: [KARAYS_PERFORMANCE_REPORT.md](KARAYS_PERFORMANCE_REPORT.md).

## 1. Ne değişti (önce → sonra)

| Alan | Önce | Sonra | PR |
| --- | --- | --- | --- |
| karays.com (/karay) | Önceki tasarım | "Gün Işığı" (konsept D): açık zemin, KARAYS mavisi, hareket seviyeleri 0–3 | #16 |
| Ofis paneli | Önceki tasarım | Ofisin kendi marka rengi ağırlıklı | #17 |
| Giriş ekranları | Önceki tasarım | Ofis ve platform için ayrı, markalı giriş | #18 |
| Platform konsolu | Önceki tasarım | Gün Işığı; durum filtreleri, kurulum ilerlemesi | #19 |
| Ofis siteleri | Ortak erişilebilirlik dokunuşu yok | Ortak erişilebilirlik dokunuşları (18 aile korunarak); /karay hero CLS düzeltmesi | #20 |
| Tasarım seçimi | Sınırsız değişiklik | Tek seferlik tasarım + palet seçimi, kurulumdan sonra kilit | #21 |
| Marka okunabilirliği | Rapor yok | Okunabilirlik raporu, SVG logo güvenlik testleri | #23 |
| Site buton/rozet yazısı | Orta tonlarda 4,5:1 altına düşebiliyordu | Her renkte ≥ 4,5:1 (4000 renkle test) | #24 |
| Görsel denetim düzeltmeleri | — | 3 tur (panel, konsol, ilanlar, site editörü) | #24, #25 |

Logo, 18 tasarım ailesinin altın parmak izleri ve gerçek ofis fotoğraflarını etkileyen hero ayarları değişmedi.

## 2. Puanlar

**Bağımsız görsel denetim (UI-14), ana ekran ortalaması:** 78,8 → 83,3 → 89,5 → 87,7.

- Hedef "her ana ekran ≥ 90" **tam karşılanmadı**. Son değerlendirici daha katıydı ve gerçek bir hata buldu (konsol tablosu taşması);
  bu hata 3. turda düzeltildi ama sonrasında yeniden puanlama yapılmadı.
- Puanlar öznel değerlendirmedir; aynı ekran farklı değerlendiricide birkaç puan oynayabiliyor.

**Erişilebilirlik (UI-11):** axe-core 4.10, WCAG 2.0/2.1/2.2 A-AA, 14 sayfa × 320/390/1440 px → 42/42 temiz.

**Performans (UI-12, /karay, laboratuvar):** Lighthouse mobil medyan 90; erişilebilirlik / en iyi uygulama / SEO 100/100/100; CLS 0.

## 3. Testler (son durum, yerel)

- lint ve tsc temiz
- Birim testleri 1443/1443
- Tam uçtan uca (E2E) test 279 geçti, 4 atlandı, 0 hata (masaüstü + telefon)
- Hiçbir test silinmedi veya gevşetilmedi. Her PR, CI yeşilken birleştirildi.

## 4. Açık riskler

1. **LCP 3,4–3,7 sn** (/karay, simüle mobil): 2,5 sn hedefinin üstünde. Daha fazla iyileşme hero görselini veya JS'i küçültmeyi
   gerektirir; bu görünür bir değişiklik olduğu için sahip onayı gerekiyor.
2. **UI-14 ≥ 90 hedefi** sınırda kaldı (yukarıda).
3. **Sahada ölçüm yok:** performans yalnız laboratuvarda ölçüldü. Gerçek kullanıcı verisi için Vercel Speed Insights gerekir.
4. **Vercel önizleme projesi** (`mustafakara-0-7hh3`) ortam değişkenleri tanımlı olmadığı için her PR'da kırmızı görünüyor.
   Kod ile ilgili değil; sahibin Vercel panelinde düzeltmesi ya da projeyi kaldırması gerekiyor.

## 5. Sahip kararı bekleyenler (tek taraflı yapılmadı)

- /karay üst menüsünü kısaltmak
- Marka renginin iki ayrı yerde düzenlenmesini teke indirmek
- Mobil ilan filtreleri için alttan açılan panel
- Mobilde iki sütunlu ilan kartları
- Alt alan adı (ör. ofis.karays.com): DNS ve Vercel ayarı gerektiriyor; ücret Vercel panelinden teyit edilmeli
- Canlıdaki deneme ofisi "Viresta": sahip isterse kaldırır
- Sentry'ye bir deneme hatası gönderip uyarının geldiğini doğrulamak
