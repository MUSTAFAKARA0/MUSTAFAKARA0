# KARAYS 2.0 · Bağımsız görsel değerlendirme (UI-02)

> 29.11.2026 · Yönerge: `design-lab/karays-2/EVAL_RUBRIC.md` (100 puan; engelleyiciler puandan bağımsız). Puanlar **öznel tasarım
> değerlendirmesidir**; her biri ekran görüntüsü ve ölçümle desteklenir. Değerlendirici ajan (`gan-evaluator`) üretici ajandan
> (`gan-generator`) ayrıdır ve konsept dosyalarını değiştirmez. Tam raporlar: `design-lab/karays-2/eval/concept-*.md` (her tur ayrı bölüm).

## Son puanlar (ana sayfa / panel)

| Konsept | Ana sayfa | Panel | Genel | Turlar (genel) | Engelleyici |
| --- | --- | --- | --- | --- | --- |
| **D Gün Işığı** (sahip geri bildirimi: açık, iç açıcı) | 91 | 90 | 90,5 | 87 → 90 → 90,5 | yok |
| A Obsidian | 90 | 87 | 89 | 74 → 79 → 83 → 86 → 88 → 89 | yok |
| B Signature | 90 | 87 | 88,5 | 70 → 77 → 83,5 → 86 → 87 → 88,5 | yok |
| C Future | 91 | 84 | 88 | 75 → 80 → 86 → 88 → 88 | tur 5'te panelde 900–1100 px taşma; orkestratör düzeltti (0 px, 900/1000/1024/1100/1200/1280 ölçüldü), yeniden puanlanmadı |

**90 eşiği:** dört konseptin ana sayfası ≥ 90; panellerde yalnız D 90'a ulaştı (A–C 84–87). Panel ekranları, yön seçildikten sonra UI-08'de
gerçek uygulama içinde yeniden tasarlanacak ve yeniden puanlanacak.

## Her turda ölçülen (son tur, üç konsept)

- Yatay taşma 0 (320, 390, 768, 1024, 1440, 1920; iki sayfa), JS hatası 0, dış kaynak 0.
- Bileşen CSS'inde ham renk yok (belirteçler); en düşük metin kontrastı ≥ 4,98:1 (AA).
- Dokunma hedefleri ≥ 44 px; mobil menü odak tuzağı ve Escape çalışıyor; hareket seviyesi 0–3, `prefers-reduced-motion` → 0.
- Sayfa başına JS: A 22,4 KB, B 19,5 KB, C 20,3 KB (≤ 30 KB).

## Dürüstlük denetimi

- İlk turlarda B ve C panellerinde gerçek veriye dayanmayan, tarihli günlük grafikler vardı → kaldırıldı; yalnız gerçek örnek toplamlar.
- Değerlendirici iki kez gerçek veriyi "uydurma" sandı (7/7 talep kaynağı, "14 yeni · 14 açık"); ikisi de gerçek panel ekran
  görüntüsünde var — raporlarda düzeltildi.
- C'deki "Sürüm 11, 10" örnek sürüm numaraları olarak etiketli.

## Ölçülmeyenler

Lighthouse prototiplerde çalıştırılmadı (seçilen yön uygulamaya taşınırken UI-12'de ölçülecek). Hareket seviyesi 3, 4 çekirdekli test
makinesinde kapalı olduğu için `hardwareConcurrency=8` taklidiyle denendi.

## Ofis paneli — ofis rengi ağırlıklı (concept-d-ofis, 29.11.2026)
Bağımsız `gan-evaluator`, gerçek Chromium, 4 ofis rengi × açık/koyu: Tur 1 **85** → düzeltme → Tur 2 **90** (engel yok).
Tur 2 bulgusu "Demo içeriği yönet" bağlantısı 4,1–4,4:1 → orkestratör düzeltti, ölçüldü 7,07–9,40:1 (8 kombinasyon × 2 genişlik).
Ayrıntı: `design-lab/karays-2/eval/concept-d-ofis.md`.
