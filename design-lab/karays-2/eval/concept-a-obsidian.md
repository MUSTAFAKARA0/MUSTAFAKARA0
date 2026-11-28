# Konsept A · KARAYS Obsidian · bağımsız değerlendirme

Kanıt: `eval/a/*.png` ve betikler `eval/a/{sec,int,mob,panel,contrast}.mjs`; shoot çıktıları `concept-a-obsidian/shots/`.
Seviye 3, `navigator.hardwareConcurrency=8` taklidiyle test edildi (seviye seçici 0-3 çalışıyor, localStorage kalıcı, reduced-motion sayfa yüklemede 0'a zorluyor ve notta söylüyor).

## Puan

| Ölçüt | Index | Panel | Kanıt |
|---|---|---|---|
| Görsel kalite /20 | 14 | 17 | Tipografi ve ızgara güçlü (index-1440.png). Index'te bölümler arası ~350-450 px ölü boşluk (d3-12, d3-13, d3-15). Hikâye sahnesi bulanık, katmanlar üst üste (d3-03, story-click-2). Özellik satırlarında başlıklar kademeli girintili (d3-08) hizalama hatası gibi okunuyor. Panel: temiz, ritmik (p-dark.png); "Aktif ilan" KPI kartında alt yarı boş (p-dark-full.png). |
| Marka kimliği /15 | 10 | 11 | Çentikli düğme, 160 px kadastro ızgarası, Taslak→Önizleme→Canlı→Önceki sürüm akışı KARAYS'a özgü. Ama genel "koyu mavi + mor ışık + dev mono etiket" paleti Linear/Vercel dilinden ayırt edilmiyor; mevcut sitedeki robot maskot ve "Müşteri girişi" kayboldu. |
| Özgünlük /15 | 10 | 11 | Çentik, izometrik RLS levhaları, ana hat "01-04" rakamları ve katmanlı sahne ayırt edici; geri kalan (hero + rakam şeridi + 2 sütun liste + SSS) tanıdık. |
| Kullanıcı deneyimi /15 | 11 | 12 | Mesaj net, tek h1, form doğrulaması iyi (satır içi hata, ilk geçersize odak, aria-invalid). Hatalar: hata önizlemesi başarı kartını kapatmıyor (iki durum aynı anda, form-error.png); mobil sahnede adım açıklamaları yok (m-s03/m-s05); panelde mobil tablo fiyat sütunu kırpık, kaydırma ipucu yok (pm-mid4.png). |
| Hareket /10 | 7 | 8 | Seviye 0-3, kalıcılık, reduced-motion OK; seviye 3 farkı (imleç ışığı, paralaks) çok ince (l3-hero.png ≈ seviye 2). Sol alttaki sabit "HAREKET" düğmesi hero penceresini, footer metnini ve panel içeriğini sürekli örtüyor. |
| Mobil /10 | 6 | 7 | Taşma 0 (320/390/768), dokunma hedefleri 0 küçük (<44 px). Menü tasarımı güzel (m-menu.png) ama odak tuzağı çalışmıyor. Hikâye sahnesinde ~300 px boş alan, katmanlar kırpılıyor, açıklamalar yok. |
| Performans /10 | 8 | 9 | JS: index 19,4 KB (motion 8,9 + site 10,4), panel 11,8 KB. CSS 43 KB. Dış kaynak 0. 2 hero görseli eager, 22 lazy, tümünde width/height. Lighthouse çalıştırılmadı. Ağır backdrop/gren mobilde yok. |
| Erişilebilirlik /5 | 3 | 4 | Odak halkası görünür ve tutarlı (focus-3.png: 2 px #B6C5FF). Belirteç kontrastları ölçüldü: fg 17.5, fg-2 10.7, fg-3 6.85 (koyu), açık tema fg-3 5.14-6.0, accent 7.07, on-accent 5.6 -- hepsi AA. Ama: mobil menü tuzağı kırık; `.ptag` 9 px etiketler pasif katmanda opaklık .35/.5 ile 2.2:1 ve 3.4:1; açık panelde "Yayında" rozeti 3.69:1 ve "Tamam" (opaklık .85) 3.8:1 (12 px). |
| **Toplam** | **69 / 100** | **79 / 100** | **Genel: 74 / 100** |

90 altı nedenleri: ölü boşluk ritmi, bulanık/yoğun hikâye sahnesi, yarım kalan mobil sahne, odak tuzağı, sabit dock.

## ENGELLEYİCİ

1. Mobil menü odak tuzağı kırık (BRIEF zorunlu). `site.js:24` `focusables()` listesinin sonuna `burger` ekliyor, ama burger DOM'da menüden ÖNCE. Menüdeki son "Bilgi al"da Tab, tuzağa girmeden sayfa içeriğine (hero düğmeleri, hikâye adımları) kaçıyor (test: mob.mjs, "OUTSIDE"). Escape ve odak iadesi çalışıyor. Panel çekmecesi tuzağı doğru (panel.mjs, döngü tamam).
2. Diğer engel yok: dürüstlük taraması temiz (yalnız gerçek 18/15/12/5/4/4, uydurma yüzde/yorum yok; "şematik eğri" ve "örnek veri" etiketli), dış ağ yok, JS hatası 0, yatay taşma 0.
   Not: panel "Son ilanlar" satırları (EKG-2026-…, fiyatlar) yalnızca panel-dashboard.webp ile karşılaştırılamadı; panel-ilanlar.webp ile doğrulayın.

## Ekran bazında notlar

Index
- Hero 1440: ürün penceresi ilk ekranda ~280 px (builder notu doğru). Başlık görkemli ama CTA'lar sağa itilmiş, metinle hizasız; pencere 768'de "TASLAK" etiketi başlık çubuğunu kapatıyor.
- Rakam şeridi, sorun/çözüm çizgili listesi temiz; üçüncü dikey boşluk (rakam şeridi → bölüm) fazla.
- Yapışkan hikâye: adım düğmeleri ve kaydırma çalışıyor (story-click-1..3), "CANLI · YENİ SÜRÜM" geçişi anlamlı. Ama sağ katman 1440'ta viewport kenarına taşıp kırpılıyor, ekran görüntüleri 2x büyütülmüş ve bulanık.
- Galeri: ok tuşları çalışıyor (ArrowRight x2 -> Editoryal Lüks, aria-pressed), 18 küçük resim güzel. Önizleme ana görsel net.
- Form: boş gönderim 5 hata + odak ad alanında; 300 karakter, `<script>`, emoji sorunsuz (metin olarak). Başarı kartı iyi, ama hata önizlemesi başarı kartını gizlemiyor.
- Footer dev anahat logosu hoş; sabit dock "© 2026" satırını örtüyor.

Panel
- Açık/koyu geçişi çalışıyor (View Transition), iskelet → içerik yeniden oynatma çalışıyor (p-skel-early, p-skel-light). Boş durum ("Yaklaşan randevu yok") iyi tasarlanmış.
- 7/30/90 gün seçici ve Portföy bloğu ekran görüntüsünden düşmüş, Tamam rozeti ve "Yayında" rozeti açık temada kontrast sınırında.
- Mobil: akış çizgisi iki satıra bölününce kopuk (pm-top.png), tablo yatay kırpık.

## ÖNCELİKLİ DÜZELTMELER

1. `site.js:24` odak tuzağı: `focusables()` yalnız menü içi `a,button` + kapat düğmesi (menüye bir kapat düğmesi ekleyin ya da `inert` ile `main/footer` ve header dışını kilitleyin); son öğede Tab -> ilk. (Engelleyici, +2 erişilebilirlik)
2. `site.css` `--section-y: clamp(96px,14vw,200px)` -> `clamp(72px,9vw,128px)`; bölüm üst+alt toplamı ~400 px'ten ~250 px'e insin. Ritim sıkılaşır (+2-3 görsel).
3. Mobil hikâye sahnesi (`.story` < 768 px, site.css): aktif adımın açıklamasını `.wstep` altında göster, sahne yüksekliğini küçült, katmanları ortala/kırpma yok; boş ~300 px kapat (+2 mobil, +1 UX).
4. Hikâye katmanları (`index.html` #yayin görselleri): 1400 px kaynağı 2x ölçeklemeyi bırak, `image-rendering`/ölçek ve blur ayarını azalt; sağ katmanın viewport dışına taşmasını `translateX` sınırıyla düzelt (+2 görsel).
5. Sabit hareket dock'u: mobilde ve scroll sırasında küçült/kenara it, ya da footer ve hero dışında otomatik gizle (şu an hero penceresini, footer ©'yi, panel içeriğini örtüyor).
6. Form (`site.js`): hata önizlemesi açıldığında başarı kartını gizle ve tersi; `Formu sıfırla` odağı ad alanına döndür.
7. Kontrast: `.ptag` 9 px -> en az 11 px ve opaklık >= .7 (pasif katman etiketleri); `panel.css` `.p-st` (Yayında) ve `small` Tamam için `--ok` koyulaştır ya da rozet zemini açılsın (>= 4.5:1, açık tema).
8. Özellik listesi (`#ozellikler`, `.feat` girintileri): rastgele kademeli girinti hizalama hatası gibi; ya tutarlı bir sol hizaya sabitle ya da girintiyi anlamlı bir ritme (örn. sütun başına +0/+1) bağla. Ayrıca hero CTA'larını başlığın sol hizasına çek ve ürün penceresini ilk ekranda >= 380 px göster (başlık clamp'i `--fs-h1` max 7.5rem -> 6.5rem).

Ek: panel mobil tablosuna kaydırma ipucu (kenar gölgesi ya da kart düzeni), "Müşteri girişi" bağlantısı (gerçek ürün akışı) nav'a, KPI kartı boşluğu (Aktif ilan) için küçük bar ya da etiket.

---

# Tur 2 (yeniden değerlendirme)

Kanıt: `eval/a/r2/` (betikler: sec, int, mob, panel, contrast, chips). shoot 320-1920 + 1440/390 no-preference: yatay taşma 0, JS hatası 0, dış kaynak 0. JS: index 9,4+11,1 = 20,5 KB, panel 9,4+2,9 KB; CSS 45 KB. Seviye 3: `hardwareConcurrency=8` + `localStorage karays-a-motion=3` (L3-*.png).

## Builder iddiaları doğrulaması

| İddia | Sonuç | Kanıt |
|---|---|---|
| Odak tuzağı (inert) | DOĞRU. Tab: ... Bilgi al -> burger -> 01, içerik dışına kaçmıyor; Esc burger'a döner. | mob.mjs çıktısı, m-menu.png |
| --section-y azaldı | KISMEN. Boşluklar ~400 -> ~250-300 px; hâlâ bölümler arası geniş (L3-11.png, galeri -> güvenlik). | L3-11 |
| Mobil hikâye açıklama, ölü alan yok | KISMEN. Açıklama var, ölü alan gitti; ama etiketler (KONTROL MERKEZİ / CANLI SİTE / PANEL) birbirinin ve görsellerin üstüne biniyor, "GERÇEK EKRAN GÖRÜNTÜLERİ…" dipnotu görsellerle çakışıyor (YENİ HATA). | r2/m-s03.png, m-s04.png |
| Katmanlar net | DOĞRU. Masaüstünde keskin (L3-03/04). | |
| Dock header/popover | DOĞRU. Masaüstü, 768, 390 üst çubukta; içeriği artık örtmüyor. 320'de metin kırpılıyor ("0 · KAPALI" iki satır / panelde kesik). | index-320.png, panel-320.png |
| Form hata/başarı özel | DOĞRU. Hata önizlemesi başarıyı kapatıyor (form-error.png). | |
| .ptag 11 px opak | DOĞRU. | contrast.mjs |
| Koyu yeşil rozetler | DOĞRU, ölçüldü (canvas ile bileşik zemin): "Yayında"/"Tamam" açık temada en düşük 10 oran listesine girmiyor (>=5.14); açık tema en düşük metin 5.14:1, koyu 5.41:1. Tüm metin AA. (1.0x/1.7x değerleri ölçüm yapaylığı: gradyan düğme ve gizli skip.) | chips.mjs |
| h1 6.25rem | DOĞRU. 1440 ilk ekranda pencere ~350 px (y=549-900). 380 hedefine yakın. | index-1440.png |
| TASLAK 768 | DOĞRU. | index-768.png |
| Özellik başlıkları tek sol kenar | DOĞRU. | L3-08.png |
| Müşteri girişi | DOĞRU (nav + mobil menü). | |
| Panel tablo kaydırma ipucu | DOĞRU ("TABLOYU YATAY KAYDIRIN →"); fiyat sütunu hâlâ kırpık ama ipucu var. | pm-mid4.png |
| Aktif ilan çubuk | DOĞRU (12 segment, "12 / 12 YAYINDA"). | p-light-full.png |
| 320 panel taşma | DOĞRU (0). Dock düğmesi 320'de sığmıyor. | panel-320.png |
| Zengin seviye 3 | VAR, ama YENİ HATA: seviye 3'te kaydırınca sabit `.fx-glow` katmanı `translate3d(0,var(--sy-s)*-60px)` ile yukarı kayıyor; viewport altında ~180 px sert yatay dikiş (y=720/738) görünüyor (L3-03/04/07/08/11, form-error.png). Seviye 2'de yok (d3-04). | `site.css` satır ~450 |

## Tur 2 puanları

| Ölçüt | Index | Panel | Not |
|---|---|---|---|
| Görsel kalite /20 | 16 | 18 | Boşluk ritmi iyileşti, sahne net, hero daha dengeli. Hâlâ 250-300 px boşluklar, seviye 3 dikişi, mobil sahne çakışması. |
| Marka /15 | 11 | 11 | Müşteri girişi geri geldi; palet hâlâ Linear/Vercel çizgisinde. |
| Özgünlük /15 | 10 | 11 | Değişmedi. |
| UX /15 | 13 | 14 | Form durumları, mobil açıklama, tablo ipucu. |
| Hareket /10 | 7 | 8 | Dock düzeldi; seviye 3 daha görünür ama dikiş hatası. |
| Mobil /10 | 7 | 7 | Menü tuzağı çözüldü; hikâye sahnesi etiket/dipnot çakışması; 320'de dock sıkışık. |
| Performans /10 | 8 | 9 | 20,5 KB JS, lazy, boyutlu. |
| Erişilebilirlik /5 | 4 | 4 | Tuzak ve kontrast düzeldi; 9-10 px mono etiketler (panelde `.p-pow` 9 px, `.p-nl`/`.p-crumb` 10 px) küçük. |
| **Toplam** | **76/100** | **82/100** | **Genel: 79/100** (Tur 1: 69/79/74) |

## Kalan engelleyici
Yok (JS hatası 0, taşma 0, dış kaynak 0, dürüstlük temiz, menü klavyeyle tam kullanılabilir).

## 90 altı: kalan düzeltmeler
1. Seviye 3 `.fx-glow` dikişi (`site.css` ~450): `translate` yerine katmanı `inset:-12vh 0` ile büyüt ya da kaydırma kaymasını ±24 px'e sınırla; dikiş sıfır olmalı.
2. Mobil hikâye (`.story .stage` < 768): katman etiketlerini (`.ptag`) gizle ya da yalnız aktif katmanda göster, dipnotu (`.stage__cap`) sahnenin altına ayrı satıra al; çakışma yok.
3. `--section-y` bir kademe daha: `clamp(64px,8vw,112px)`; özellikle galeri -> güvenlik ve SSS öncesi boşluklar.
4. 320 dock: header'da yalnız seviye numarası + ikon göster (< 360 px), "Hareket" yazısını gizle; panel üst çubuğunda taşma yok.
5. Panel ve index mono etiketleri en az 11 px (`.p-pow` 9 px, `.p-nl`, `.p-crumb`, `.p-nb` 10 px).
6. Özgünlük: Linear/Vercel koyu çizgisinden ayrılmak için tek bir KARAYS'a özgü büyük an ekleyin (örn. hero penceresini ofis markasıyla canlı yeniden boyayan "beyaz etiket" geçişi, gerçek 18 tema ekranlarıyla). Şu an en büyük puan kaybı burada (10/15).
7. Panel mobil tablo: fiyat sütunu için kart düzeni (< 480 px) ya da kenar solması; hâlâ kırpık.
8. Hero: pencere ilk ekranda 350 -> 400 px (hero alt boşluğunu 24 px azaltın).
