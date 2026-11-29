# KARAYS 2.0 · Bağımsız görsel değerlendirme yönergesi

Değerlendirici prototipi **üreten ajandan bağımsızdır**; dosyaları değiştirmez (yalnız kendi rapor dosyasını yazar).
Puanlar öznel tasarım değerlendirmesidir; her puan ekran görüntüsü veya ölçümle desteklenir (dosya adı + gözlem).

## Puanlama (100)

| Ölçüt | Puan | Neye bakılır |
| --- | --- | --- |
| Görsel kalite | 20 | Kompozisyon, hiyerarşi, boşluk ritmi, tipografi işçiliği, detay (hizalama, kırpılma, taşma, bozuk öğe) |
| Marka kimliği | 15 | KARAYS'a özgü, tutarlı, akılda kalan; beyaz etiket ve yayın akışı motifleri |
| Özgünlük | 15 | "Yapay zekâ şablonu" hissi yok; referansların kopyası değil; diğer iki konseptten yapısal olarak farklı |
| Kullanıcı deneyimi | 15 | Mesajın netliği, gezinme, CTA'lar, form geri bildirimi, panelde okunabilirlik ve yoğunluk |
| Hareket kalitesi | 10 | Seviye 0–3 çalışıyor, hareket amaca hizmet ediyor, reduced-motion → 0, sürekli gösteri yok |
| Mobil tasarım | 10 | 320/390'da gerçekten tasarlanmış; menü, dokunma hedefleri ≥ 44 px, taşma 0 |
| Performans | 10 | JS boyutu (≤ 30 KB), görsel boyutları ve lazy, CLS riski, mobilde ağır efekt yok; Lighthouse (laboratuvar) varsa |
| Erişilebilirlik | 5 | Kontrast AA, odak görünür, klavye, başlık sırası, alt metin, aria |

**Engelleyiciler (puandan bağımsız):** dürüstlük ihlali (uydurma sayı/yorum/logo/yüzde), dış ağ kaynağı, JS hatası, yatay taşma,
okunamayan metin, klavyeyle kullanılamayan menü. Varsa "ENGEL" olarak yazılır.

## Yöntem

1. `node tools/shoot.mjs <konsept> 320,390,768,1024,1440,1920` (reduced-motion) ve `... 1440,390 no-preference` çalıştır; çıktıyı kaydet.
2. Görüntüleri Read ile aç (en az 1440 ve 390 tam sayfa, 320, 1920; panel açık + koyu).
3. Etkileşimleri Playwright ile dene (playwright: `createRequire('/tmp/claude-0/-home-user/48e43739-6317-5eed-b749-e96e3ba27b05/scratchpad/refocus/elvankent-gayrimenkul/package.json')`):
   mobil menü aç/kapat (Escape, odak), hareket seviyesi seçici (0–3, localStorage), form doğrulama ve başarı/hata, etkileşimli ürün
   bileşenleri, panel tema geçişi, hover/odak durumları (en az 3 ekran görüntüsü), Tab ile gezinme.
4. Kontrast ölçümü: belirteç renk çiftlerini hesapla (WCAG oranı).
5. `wc -c` ile JS/CSS boyutları; `grep -E "https?://"` ile dış kaynak taraması; dürüstlük taraması (rakamlar, "müşteri", "yorum", "%").

## Rapor

`eval/<konsept>.md`: puan tablosu (ölçüt, puan, kanıt), ekran bazında not (index ve panel ayrı toplam), engelleyiciler,
**öncelikli düzeltme listesi** (en çok puan kazandıracak 5–10 madde, somut), 90 altıysa neden.
