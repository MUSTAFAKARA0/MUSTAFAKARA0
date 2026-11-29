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

---

# Tur 3

Kanıt: `eval/a/r3/` (brand.mjs, sec/int/mob/panel/chips + PNG'ler). shoot 320-1920 + 1440/390 no-preference: taşma 0, JS hatası 0, dış kaynak 0. JS: index 9,4+12,1 = 21,5 KB; CSS 49 KB. Seviye 3: 1440 ve 390 `hardwareConcurrency=8` + `karays-a-motion=3`.

## İddia doğrulaması

| İddia | Sonuç | Kanıt |
|---|---|---|
| Seviye 3 parıltı dikişi | DOĞRU, dikiş yok | r3/L3-03, L3-07, L3-11, L3-14 |
| Mobil hikâye etiketleri gizli, dipnot üstte | DOĞRU, çakışma yok, açıklama ve sahne temiz | r3/m-s03, m-s04 |
| --section-y + baş boşlukları | KISMEN. Galeri -> güvenlik hâlâ ~230 px; SSS öncesi ~190 px. Önceki turdan belirgin sıkı ama "tam sıkı" değil. | L3-11, L3-14 |
| Dock <768 yalnız numara; panel 320 sığıyor | DOĞRU (index-320, panel-320). Numara tek başına anlamsız ("0", "2"): aria-label var mı kontrol edilmeli; görsel olarak ipucu yok. | |
| Mono etiketler >= .7rem | KISMEN. `.p-pow/.p-crumb/.p-nb` 11 px oldu; `.p-nl` 10, `.p-segl` 10, tablo başlıkları ("Fiyat") 10 px kaldı. | chips.mjs |
| İmza: hero re-skin | DOĞRU ve en güçlü ilerleme. 6 gerçek aile ekranı, clip-path silme, "Her ofis kendi markasıyla · {ad}" başlığı, 6 düğme (1100 px+). Düğmeler klavyeyle: Tab+Enter -> aria-pressed doğru, başlık güncelleniyor, kullanıcı tıklayınca otomatik oynatma duruyor. | r3/brand-kb.png, brand.mjs |
| Otomatik oynatma bir kez, durur, reduced-motion güvenli | DOĞRU. Seviye 2/3: 2,2 sn sonra başlar, 2,6 sn aralıkla 6. aile (Kurumsal Portföy) görününce durur (20 sn'de sabit). Reduced-motion ve seviye 0: hiç değişmez (Klasik Güven). 390'da satır gizli. | brand.mjs çıktısı |
| Kadastral cetvel şeritleri | DOĞRU, ince ve markaya özgü (L3-07). | |
| Panel tablo -> kart <480 | DOĞRU (pm-mid4.png, etiket/değer çiftleri okunaklı, kırpılma yok). | |
| h1 5.6rem, ~400 px pencere | DOĞRU (1440x900'de pencere y≈480-900, ~420 px). | index-1440.png |
| 768 / 1920 | Sorunsuz. 1920'de hero sola yaslı, sağda ~600 px boş zemin (hafif dengesiz). | index-768, index-1920 |

## Yeni / kalan hatalar
1. 320 ve 390 hero: pencere başlık çubuğu "HER OFİS KENDİ MARKASIYLA · {ad}" birkaç satıra sarılıp "OFİS PANELİ · DASHBOARD" ile üst üste biniyor (index-320.png, r3/auto-390-l3-t5500.png). Mobilde gerçek görsel kusur.
2. Hero içi "CANLI" çipi silme sırasında skin başlığının üstüne biniyor ("güve [CANLI] lun.", index-1920.png, auto-l3-1440-t5500.png).
3. Otomatik oynatma ~13 sn sürüyor, görünür duraklat düğmesi yok (WCAG 2.2.2 sınırda); yalnız aile düğmesine tıklayınca duruyor. Çip yüksekliği 38 px (<44; yalnız >=1100 px).
4. 390'da gizli satır için skin görselleri yine yükleniyor/oynuyor (gereksiz, görünmez).
5. Galeri -> güvenlik ve SSS öncesi 190-230 px boşluk; 1920'de hero sağ yarı boş.
6. Dock mobilde yalnız rakam; kullanıcıya ne olduğu görsel olarak belli değil.

## Tur 3 puanları

| Ölçüt | Index | Panel | Not |
|---|---|---|---|
| Görsel kalite /20 | 17 | 18 | Cetvel şeritleri, hero imzası, net sahne, sıkı ritim. Mobil hero başlık çakışması düşürüyor. |
| Marka /15 | 13 | 12 | Beyaz etiket imzası KARAYS'ı ayırt ediyor; panel markası hâlâ index kadar belirgin değil. |
| Özgünlük /15 | 12 | 11 | Re-skin + kadastral şerit + çentik; yapı hâlâ tanıdık "koyu SaaS" iskeleti. |
| UX /15 | 14 | 14 | Marka seçici anlatıyor, klavye çalışıyor; mobil hero ipucu yok. |
| Hareket /10 | 8 | 8 | Amaçlı, durur, reduced-motion güvenli, seviye 3 dikişsiz. Duraklat yok. |
| Mobil /10 | 7 | 8 | Menü, hikâye, panel kartları iyi; hero başlığı 320/390'da çakışıyor. |
| Performans /10 | 8 | 9 | 21,5 KB JS; skin görselleri lazy. |
| Erişilebilirlik /5 | 4 | 4 | Tuzak, odak, kontrast (>=5.14:1) tamam; kalan 10 px etiketler. |
| **Toplam** | **83/100** | **84/100** | **Genel: 83/100** (Tur 1: 74, Tur 2: 79) |

Engelleyici: yok.

## 90'a kalan düzeltmeler
1. `site.css` hero `.win__bar` başlığı (<480 px): metni "· {ad}" ile kısaltın ya da `white-space:nowrap; overflow:hidden; text-overflow:ellipsis`, `ÖFİS PANELİ` çubuğundan ayrı konumlayın; 320/390 çakışma sıfır.
2. Hero skin içi "CANLI" çipini skin geçişi sırasında gizleyin ya da pencerenin köşesine (başlık metninin dışına) sabitleyin.
3. Otomatik oynatmaya küçük "duraklat/tekrar" kontrolü ekleyin ya da 2 turla sınırlayın; `<768` için skin görsellerini hiç yüklemeyin (`data-src`).
4. Kalan 10 px etiketler (`.p-nl`, `.p-segl`, tablo `th`) -> >= 11,2 px.
5. Boşluk: `.sec-block` üst/alt padding'i bir kademe daha (galeri -> güvenlik, SSS) ~140 px'e.
6. 1920 hero: sağ boş alanı kullanın (pencereyi 1,15x büyüt ya da ızgara ışığını sağa kaydır) ve dock rakamına "Hareket" yardım metni (title/tooltip).
7. Panel markası: sidebar logosu ve başlıkta kadastral cetvel/çentik imzasını da taşıyın (panel -> index kimlik köprüsü).

---

# Tur 4

Kanıt: `eval/a/r4/` (pause.mjs, brand.mjs, sec/int/mob/panel/chips + PNG'ler). shoot 320-1920 + 1440/390: taşma 0, JS hatası 0, dış kaynak 0; JS index 9,5+12,8 = 22,4 KB; seviye 3 kaydırma yakalaması (L3-*.png, hardwareConcurrency=8).

## İddia doğrulaması
| İddia | Sonuç |
|---|---|
| Mobil hero başlık çubuğu nowrap+ellipsis | DOĞRU (index-320.png: "HER OFİS KENDİ …", "OFİS PANELİ · DASHBO…", çakışma yok). Ama iki çubuk hâlâ üst üste yığılı ve kesik, 320'de gürültülü. |
| CANLI çipi taşındı | DOĞRU, başlık metnini bozmuyor (index-1440, hero-1440). 768'de çip skin üstünde kalıyor, kabul edilebilir. |
| Duraklat/Oynat/Yeniden oynat | DOĞRU ve klavyeyle tam: Enter duraklatır (6 sn'de değişmez), Space sürdürür, bitince "Yeniden oynat" (Enter -> baştan). Aria-pressed doğru. Otomatik oynatma yalnız >=768 ve seviye >=2; reduced-motion/seviye 0'da oynamaz, "Oynat" düğmesi duruyor. WCAG 2.2.2 karşılanıyor. 390'da satır ve oynatma yok. |
| Tüm etiketler >= .7rem; chip 44 px | KISMEN. Etiketler 11 px+ (panel `.p-segl`, `th` 11, ölçüldü). Marka çipleri ve kontrol YİNE 38 px (ölçüm 38x38/86x38), 44 değil. |
| Bölüm boşlukları | KISMEN. Galeri -> güvenlik ~170 px (L3-11), özellik başlığı vb. rahat; artık orantılı, yine de bir kademe geniş. |
| 1920 hero sağ taraf | DOĞRU, kompozisyon dengeli (index-1920.png). Kusur: 1920'de çipler iki satıra kırılıyor, "KURUMSAL PORTFÖY" tek başına alt satırda (r4/hero-1920.png) ve düğmeler tasarım dışı görünüyor. |
| Mobil dock "H2" | DOĞRU (aria-label/tooltip; görsel olarak "H0/H2" hâlâ kriptik). |
| Panel kimliği | DOĞRU ve görünür: cetvel şeridi, çentikli kart köşeleri, kenar çubuğu tik çizgisi, "BEYAZ ETİKET · OFİSİN KENDİ MARKASI" etiketi (p-dark/p-light). Kimlik köprüsü kuruldu. Etiket 2 satıra sarıyor ve sol logo bloğuna sıkışık. |
| Hero pencereleri aşağı | DOĞRU (1440'ta pencere y≈540'ta, ilk ekranda ~360 px görünür; Tur 3'te ~420 idi, hafif gerileme ama başlık+düğme+çip hiyerarşisi temiz). |
| Seviye 3 kaydırma | Dikiş yok, parıltı akıcı (L3-08, L3-11). |

## Kalan kusurlar
1. Marka çipleri ve Duraklat 38 px (<44 px hedef; WCAG 2.5.8 24 px min için geçer ama kendi kuralını bozuyor).
2. 1920'de çipler 2 satıra kırılıyor, sarkan "KURUMSAL PORTFÖY".
3. 320 hero'da iki üst üste pencere çubuğu ellipsis'le okunmaz; mobilde ikinci pencereyi gizlemek daha temiz.
4. Hâlâ "koyu SaaS + ızgara + mor ışık" iskeleti: özgünlük tavanı ~13/15, tek imza (re-skin) hero'da; sonraki bölümlerde benzer imza yok (özellik defteri/SSS standart).
5. Panel: iç içe KPI satırı ile Aktif ilan bar'ı iyi; boş durum dışında panel hareketi/iskeleti sade, ek imza yok.
6. Galeri -> güvenlik ~170 px, 1440'ta kısa bir ek sıkıştırma kazandırır.

## Tur 4 puanları
| Ölçüt | Index | Panel |
|---|---|---|
| Görsel kalite /20 | 18 | 18 |
| Marka /15 | 13 | 13 |
| Özgünlük /15 | 12 | 12 |
| UX /15 | 14 | 14 |
| Motion /10 | 9 | 8 |
| Mobil /10 | 8 | 8 |
| Performans /10 | 8 | 9 |
| Erişilebilirlik /5 | 4 | 4 |
| **Toplam** | **86/100** | **86/100** |

**Genel: 86/100** (T1 74, T2 79, T3 83). Engelleyici yok.

## 90'a kalan düzeltmeler
1. `.bchip` ve `.skinctl` min-height 44 px; 1920'de `.brandrow` tek satır (`flex-wrap:nowrap`, gap/padding küçült ya da çip yazısı kısalt).
2. <480 px hero: `.win--back` çubuğunu gizle ya da pencereyi tek yığına indir; 320'de iki ellipsis yok olsun.
3. Dock mobil metnini "H 2" yerine simge+sayı ya da görünür "Hareket 2" kısa form.
4. Özellik defteri / SSS / güvenlik bölümlerine bir ikinci KARAYS imzası (ör. 18 aile sayacının kadastral parsel haritasına dönüşmesi); şu an imza yalnız hero ve panelde.
5. Galeri -> güvenlik, SSS öncesi boşluk 170 -> ~120 px.
6. Panel "Beyaz etiket" etiketini tek satıra sığdır ve sidebar logosuyla hizala.

---

# Tur 5

Kanıt: `eval/a/r5/` (map.mjs, secu-*.png, secu-hover.png, L3-*.png, sec/int/mob/panel/chips/pause). shoot 320-1920 + 1440/390: taşma 0, JS hatası 0, dış kaynak 0; JS index+motion ≈ 22,4 KB (toplam 3 sayfa JS 25,6 KB).

## İddia doğrulaması
| İddia | Sonuç |
|---|---|
| Marka satırı + duraklat sahne dışında, 44 px | DOĞRU: 1440 ve 1920'de 7 öğenin tümü 44 px (ölçüm). 1920'de satır tek sıra, 1440'ta temiz. Kusur: 1920'de satır nav'ın hemen altına (y=100) çıkmış, "TASLAK" etiketi satırın altında kopuk kalıyor, satır ile pencereler arası ~130 px boşluk. |
| 768 | KISMEN: "OYNAT" düğmesi arka pencerenin başlık çubuğunun sağ üst köşesine biniyor (index-768.png, y≈361-404). Yeni kusur. |
| Çift ellipsis yok <480 | DOĞRU (index-390.png). |
| Dock ikon + HAREKET 2 | DOĞRU (390 ve panel 320: ikon + sayı, 320'de kırpma yok). |
| Parsel haritası (güvenlik) | DOĞRU ve en güçlü ikinci imza: A ofisi vurgulu, yollar, RLS anahtarı, ölçeksiz ölçek çubuğu, hover'da B ofisi tarama + "Erişim yok" (secu-hover.png). 390'da yığılmadan okunur. Erişilebilirlik: SVG role="img" + anlamlı aria-label, aynı bilgi sağdaki S1-S4 metninde var; etkileşim yalnız hover (klavye/dokunmatik yok, odaklanabilir parsel 0) ama içerik kaybı yok → kabul. Harita metni 10,6-15,9 px render. |
| Pafta/Sayı/Ölçek başlık blokları | DOĞRU (L3-13). Biraz süs: başlıkla ayrık, boş alan bırakıyor (başlık bloğu ile 4 adım arası ~90 px). |
| SSS M.01-M.06 | Tamam, okunur. |
| --section-y / boşluklar | DOĞRU, ritim artık sıkı ve düzgün (galeri → güvenlik ~130 px). |
| Panel etiketi tek satır | Beyaz etiket etiketi masaüstünde tek satır; panel 320/390'da düzen temiz, cetvel şeridi. (panel-390.png fade ortasında çekildi, hata değil.) |

## Kalan kusurlar
1. 768'de Oynat düğmesi pencere çubuğuyla çakışıyor.
2. 1920 hero: marka satırı ile pencereler arası kopukluk, TASLAK etiketi satır altında yalnız.
3. Parsel haritası yalnız hover; dokunmatik/klavye için `tabindex` + focus ile aynı "Erişim yok" durumu verilebilir.
4. Başlık blokları (PAFTA/SAYI/ÖLÇEK) bazı bölümlerde başlıktan kopuk yüzüyor.
5. Genel iskelet hâlâ koyu SaaS; imza anları (hero re-skin, parsel haritası, cetvel) iyi ama özellik defteri, adımlar ve SSS düzenleri tanıdık.
6. Gerçek mobil hero hâlâ yalnızca pencere yığını; re-skin ve marka satırı mobilde yok (özgünlük mobilde zayıf).

## Tur 5 puanları
| Ölçüt | Index | Panel |
|---|---|---|
| Görsel kalite /20 | 19 | 18 |
| Marka /15 | 14 | 13 |
| Özgünlük /15 | 13 | 12 |
| UX /15 | 14 | 14 |
| Motion /10 | 9 | 8 |
| Mobil /10 | 8 | 8 |
| Performans /10 | 8 | 9 |
| Erişilebilirlik /5 | 4 | 4 |
| **Toplam** | **89/100** | **86/100** |

**Genel: 88/100** (T1 74, T2 79, T3 83, T4 86). Engelleyici yok. 90 altı: panel hareket/imza tek boyutlu, mobil hero'da re-skin yok, 768 ve 1920 hero cilası.

## 90+ için
1. 768: Oynat/marka satırını pencere çubuğunun üstüne taşı (en az 12 px boşluk) ya da <1100 px'te kontrolü hero metin altına al.
2. 1920: marka satırını pencerelerin hemen üstüne indir (TASLAK etiketiyle aynı hizada), 130 px boşluğu kapat.
3. Parsel haritası: parsellere `tabindex="0"` ve `:focus` ile hover durumunu ver; dokunmada tıkla-aç.
4. Panelde ikinci imza: panel dashboard'a kadastral "ilan parseli" ya da yayın akışı çizgisinin animasyonu; panel puanı 86 → 89.
5. Mobil hero: re-skin'i 390'da da 2-3 aileyle (düğmesiz, kaydırmaya bağlı) göster.
6. PAFTA/SAYI/ÖLÇEK bloklarını başlığa yaslayıp boşluğu azalt.

---

# Tur 6 (son tur)

Kanıt: `eval/a/r6/` (r6.mjs, tap.mjs, parcel-*.png, pub-*.png, mhero-*.png + shoot 320-1920, 1440/390 tam sayfa). Taşma 0, JS hatası 0, dış kaynak 0, toplam JS 26,1 KB (3 sayfa), index ≈ 23 KB.

## İddia doğrulaması
| İddia | Sonuç |
|---|---|
| 768 Oynat pencere çubuğundan ayrık | DOĞRU (index-768.png: düğme CTA satırı ile pencereler arasında, çakışma yok). |
| 1920 marka satırı pencerelerin hemen üstünde | DOĞRU, boşluk kapandı (index-1920.png). 1440'ta satır sağa yaslı, sol kenarı başlık ızgarasına oturmuyor (hafif gevşek). |
| Parsel haritası klavye/dokunmatik | DOĞRU: Tab ile odaklanır; Enter/Space aria-pressed'i değiştirir ve B ofisi taramalı + kırmızı "Erişim yok" görünür (parcel-enter.png); Space ikinci kez kapatır; 390'da dokunuş çalışır, etiket görünür (parcel-tap390b.png). |
| Panel yayın çizgisi | DOĞRU: seviye 2'de çizilerek dolar (pub-l2-1500 kısmi -> 3200 tam), seviye 0 ve reduced-motion'da baştan statik tam (pub-l0). <640 px gizli. |
| Mobil hero 3 skin adımı | Davranış DOĞRU (390, seviye 2: Klasik -> Luxury -> Gece Premium, sonra durur; seviye 0/1/reduced: sabit; yalnız 3 skin yüklenir). Ama görsel etkisi çok zayıf: 390'da arka pencerenin yalnız ~120 px'lik şeridi görünüyor, değişim fark edilmiyor (mhero-l2-8000.png). |
| PAFTA blokları | Tamam. |
| 390 / 1440 / tam sayfa | Sorunsuz: ritim sıkı, bölüm akışı çeşitli (sorun/çözüm, sahne, defter, galeri, parsel, adımlar, SSS, form). |

Etkileşim özeti: mobil menü tuzağı/Esc, seviye seçici 0-3 + kalıcılık, reduced-motion -> 0, hikâye adımları, galeri okları, SSS, form hata/başarı, panel tema/iskelet, odak halkası, dokunma hedefi 44 px (küçük hedef 0). Kontrast (sayısal): en düşük metin 5,14:1 (AA; ölçüm yapaylığı olan gradyan düğme/skip hariç).

## Kalan kusurlar (küçük)
1. Mobil hero re-skin değişimi görünmez denecek kadar küçük (pencere şeridi); ya skin'i öne al ya da mobilde ayrıca gösterme.
2. 1440 hero marka satırı sol kenarı ızgaraya oturmuyor, "Duraklat" ile arada boşluk.
3. Panel imzası hâlâ ince (cetvel, çentik, etiket, yayın çizgisi animasyonu); indexe kıyasla az özgün.
4. İskelet "koyu SaaS" tonu hâlâ tanıdık; imza anları (re-skin, parsel haritası, cetvel/pafta) bunu büyük ölçüde dengeliyor.
5. Parsel haritası harita metni 10,6 px render, 1440'ta harita bölümün alt kısmında boşluk bırakıyor.

## Tur 6 puanları
| Ölçüt | Index | Panel |
|---|---|---|
| Görsel kalite /20 | 19 | 18 |
| Marka /15 | 14 | 13 |
| Özgünlük /15 | 13 | 12 |
| UX /15 | 14 | 14 |
| Motion /10 | 9 | 9 |
| Mobil /10 | 8 | 8 |
| Performans /10 | 8 | 9 |
| Erişilebilirlik /5 | 5 | 4 |
| **Toplam** | **90/100** | **87/100** |

**Genel: 89/100** (T1 74 -> T6 89). Engelleyici yok.
