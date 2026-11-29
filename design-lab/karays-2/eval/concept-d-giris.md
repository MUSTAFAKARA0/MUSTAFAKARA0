# Konsept D · Giriş ekranları · Bağımsız değerlendirme

Kanıt: eval/concept-d-giris/ (audit.mjs, interact.mjs, states.mjs, audit-out.txt, audit-out-v1-all.txt, interact-out.txt, PNG'ler). Gerçek Chromium (Playwright). Kapsam: 9 sayfa x tüm durumlar (index'teki her ?durum= bağlantısı) x 1440+390 x ofis sayfalarında 4 renk = 334 sayfa yükü, 11.112 metin düğümü.

**Genel: 87/100** (Ofis ailesi 87, Platform ailesi 88). Engelleyici yok.

## Puan tablosu
| Ölçüt | Ofis | Platform | Kanıt |
|---|---|---|---|
| Görsel /20 | 17 | 17 | Bölünmüş yerleşim, plan köşe işaretleri, 48 px alanlar; ofiste ofis rengi panel/düğme/odak/işarette baskın (ofis-giris-varsayilan-bordo-1440.png zengin). Platformda gün ışığı + konsol bölümleri parsel olarak (platform-giris-varsayilan---1440.png) güçlü. Düşürenler: form ekranın sol panelinde küçük ve boşluğa gömülü (üstte ~170 px, altta ~130 px boş), form sütunu üstteki marka başlığıyla hizalı değil (marka x=48, form x=166/138); Sarı ofiste sağ panel krem üstüne krem, plan çizgileri ve A-F neredeyse görünmez, işaret kutusu zeytin (ofis-giris-varsayilan-sari-1440.png) "ölü" görünüyor; platform logosu 130 px küçük. |
| Marka /15 | 13 | 14 | Ofis: yalnız EG işareti + ofis adı, KARAYS mavisi/logo 0 (4 renkte hesaplanmış renk taraması: mavi 0, DOM'da `#004cfa`/karays-logo/amblem 0), "KARAYS altyapısıyla çalışır" küçük ve sönük. Platform: gerçek logo + amblem dosyaları, KARAYS mavisi düğmede, tutarlı. |
| Özgünlük /15 | 12 | 12 | Plan paftası dili tutarlı ve şablon değil; ama iki aile aynı iskelet (bölünmüş %50 panel), ofis tarafı yalnız yeniden renkli. Platform paneli bölüm parselleri özgün. |
| UX /15 | 14 | 14 | Doğrulama: boş gönderim "Geçerli bir e-posta adresi girin." (odak e-postaya, `aria-invalid`, `aria-describedby=alert`), kısa şifre mesajı, Enter ile gönderim `aria-busy` + "Giriş yapılıyor…" + sonra "E-posta veya şifre hatalı.", göster/gizle düğmesi çalışıyor; 300+ karakter/`<script>` e-postada taşma 0 ve metin kaçışlı. Güç ölçer Zayıf/Orta/Güçlü, eşleşmiyor mesajı çalışıyor. Eksik: hata durumları yalnız üst çubuktan görülüyor (tasarım değil prototip). |
| Hareket /10 | 9 | 9 | reduce: data-motion=0, çalışan animasyon 0. Normal: seviye 2, 12 animasyon, 7 sn sonra 0 çalışan, sonsuz 0. |
| Mobil /10 | 9 | 9 | 390 ve 320..1920: taşma 0. Tüm 9 sayfada 390'da uygulama alanında 44 px altı hedef 0 (demo çubuğu dahil 0). Mobilde ofis rengi üst bant (ofis-giris 390). Mobilde kullanılmayan boş alan büyük (form ekranın ortasında, sayfa hâlâ kısa). |
| Performans /10 | 9 | 9 | JS: giris.js 9,0 KB + ofis-theme 7,8 + ofis-pick 0,9 = 17,7 KB (platform 9,0 KB); CSS 17 KB; dış istek 0; JS hatası 0; yerel yazı tipleri. |
| Erişilebilirlik /5 | 4 | 4 | Etkin görünür metinde AA altı 0 (11.112 düğüm; en düşük 4,73:1, durumlar dahil: hata/yükleniyor/MFA/QR). AA altı yalnız `aria-hidden` dekoratif panel metni (A-F parsel harfleri 1,1-2,6:1, dev ofis adı filigranı); 701 örnek, dekoratif sayılır ama okunabilir metin olarak çizilmiş. Odak: 14 Tab durağının hepsi halkalı (9 sayfa); alan/otomatik doldurma doğru (`username`, `current-password`, `email`, `new-password`, `one-time-code`, minlength 6/10). Göster/gizle düğmesi hem `aria-label` hem `aria-pressed` taşıyor (README de kabul ediyor; çift duyuru riski). |
| **Toplam** | **87** | **88** | |

## Dürüstlük ve "birebir" doğrulaması
- Gerçek kaynaktan (login-form, password-form, reset-request-form, auth-card, platform-auth-card, activation-form, mfa-forms ve app/admin/{giris,sifremi-unuttum,sifre-yenile,davet,dogrulama}, platform giriş/şifre sayfaları) 56 statik görünür metin/başlık/etiket çıkardım; 54'ü prototipte aynen var. Eksik 2: `İki adımlı doğrulama açıldı.` (mfa-forms.tsx:116, toast; hiçbir durumda gösterilmiyor) ve `Yönetim Paneli` (auth-card.tsx yedek ofis adı; zararsız). Dinamik/değişkenli dizgeler bu taramada yok; sağlanan alanlar `id/name/type/autocomplete/required/minlength` login-form ile aynı (e-posta: username; şifre: current-password, minlength 6; yenile/davet: new-password, minlength 10).
- Sapmalar (birebir iddiasını zayıflatır): şifre göster/gizle düğmesinde gerçek `login-form.tsx`te olmayan `aria-pressed`; hata alanı her zaman DOM'da (`role=alert` boş), gerçekte koşullu; ofis sayfasında "KARAYS altyapısıyla çalışır" gerçek AuthCard'da yok (sahip istisnası). Platformda "Gayrimenkul Teknolojileri" gerçek (platform-brand.ts:31); "yonetici@karays.example" açıkça örnek.
- Logo: platform sayfaları ../shared/brand/karays-logo-yatay.webp ve karays-amblem.webp kullanır; uygulama varlıklarının (2093x681, 633x681) küçültülmüş kopyaları (900x293, 192x207; en-boy oranı aynı, piksel farkı yalnız yeniden örnekleme ortalama 3,9/255). Yeniden çizilmiş değil.
- Uydurma sayı/yorum/yüzde yok; panel yalnız konsolun gerçek bölüm adları ve yol adlarını gösterir.

## Kalite yargısı ("iç açıcı", güven verici)
- **Ofis**: Zümrüt, Lacivert, Bordo koyu, zengin ve güven verici paneller (koyu panel/ışık huzmesi/parsel çizgileri). Sarı (krem kuralı) açık ve ferah ama panel "boş" kalıyor; işaret kutusu zeytin, kontrast ve neşe düşük. Form tarafı beyaz, sade, profesyonel ancak biraz küçük/ıssız.
- **Platform**: Gün Işığı dili, gerçek logo, parsellerle konsol önizlemesi: premium ve güven verici; logo küçük.

## Kusurlar
1. Sarı ofis paneli: plan çizgileri/harfler ve işaret neredeyse görünmez, "ölü" yarı (sari 1440).
2. Form dikey olarak boşluğa gömülü, marka başlığı ile form başlangıcı hizasız (48 vs 166/138 px).
3. Dekoratif panel metni (A-F, dev filigran) `aria-hidden` ama AA altı 701 örnek; yine de ekranda metin gibi.
4. Platform logosu 130 px küçük, form başlığı karşısında zayıf.
5. `aria-label` + `aria-pressed` çift duyuru riski; hata `role=alert` her zaman DOM'da.
6. Ofis ve platform aynı %50 bölünmüş iskelet; ofis ailesi için ofise özgü bir ayrıştırıcı yok (yalnız renk).
7. Gerçek metinlerde 2 küçük kapsam boşluğu (MFA başarı toast'ı gösterilmiyor).

## Öncelikli düzeltmeler (puan sırasıyla)
1. (+2 görsel) Sarı/açık ofislerde paneli krem yerine daha belirgin sıcak tona çek: plan çizgilerini ofis rengi koyu tonunda opaklığı yükselt, işareti parlak ofis renginde bırak.
2. (+1 görsel) Form sütununu dikeyde ortala, marka başlığı ile aynı sol hizaya getir; formu ~%15 büyüt.
3. (+1 marka) Platform logosunu 160-180 px yap, ofiste monogram plakasını panelle bütünleştir.
4. (+1 özgünlük) Ofis panelinde ofise özgü detay (ofis adına göre parsel etiketleri/baş harflerle oluşan desen), aileyi platformdan ayır.
5. (+0,5 erişilebilirlik) Dekoratif metni SVG/arka plan görseline çevir veya kontrastı artır; `aria-pressed`/`aria-label`dan yalnız birini bırak.
6. (+0,5 UX) MFA başarı durumunu ("İki adımlı doğrulama açıldı.") göster; hata `role=alert`ı yalnız hata varken oluştur.

---

# Tur 2 (bağımsız yeniden ölçüm)

Kanıt: eval/concept-d-giris/ (güncel audit.mjs/interact.mjs/states.mjs/deco.mjs çıktıları; Tur 1 PNG'leri ve çıktıları r1/ altında). Aynı kapsam: 344 sayfa yükü (index'teki tüm durumlar x 1440+390 x ofiste 4 renk), 11.928 metin düğümü.

**Genel: 90/100** (Ofis 90, Platform 89; ortalama ~89,5). Engelleyici yok.

## Puan tablosu
| Ölçüt | Ofis T1 -> T2 | Platform T1 -> T2 | Kanıt |
|---|---|---|---|
| Görsel /20 | 17 -> 18 | 17 -> 18 | Ofiste sağ panel artık "Sizin ofisiniz" kesik köşeli plaka kartı (monogram + ofis adı + etiket) ve belirgin plan çizgileri; Sarı panel ölü değil, hardal çizgi + parlak sarı işaret (ofis-giris-varsayilan-sari-1440.png). Form sütunu başlıkla hizalı (EG işareti ve h1 aynı x=126; platformda logo ve h1 x≈98-100) ve büyütülmüş (~500 px). Platform logosu 165 px (platform-giris-varsayilan---1440.png). Kalan: 1440x900'de ofis demo çubuğu iki satıra sarıyor, form altı boşluk ve altbilgi ("Siteye dön", "KARAYS altyapısıyla çalışır") ilk ekranın altında kalıyor (ofis-giris 1440). |
| Marka /15 | 13 -> 14 | 14 -> 14 | Ofis: ofise özgü "SİZİN OFİSİNİZ" parsel plakası kimliği güçlendiriyor; KARAYS mavisi/logo yok (DOM'da `#004cfa`/logo/amblem 0). Platform: gerçek logo, aynı. |
| Özgünlük /15 | 12 -> 13 | 12 -> 12 | Plaka-parsel motifi ofis ailesini platformdan ayırıyor; platform değişmedi. |
| UX /15 | 14 -> 14 | 14 -> 14 | Doğrulandı: boş gönderim hatası + `aria-invalid` + odak, kısa şifre, Enter ile gönderim `aria-busy`, sonuç mesajı, göster/gizle çalışıyor; MFA başarı durumu (`açıldı` metni) 2 dogrulama sayfasında var; `giris.js` "Yönetim Paneli" yedek adı içeriyor. |
| Hareket /10 | 9 -> 9 | 9 -> 9 | reduce: 0 çalışan animasyon; normal: seviye 2, 12 animasyon, 7 sn sonra 0 çalışan, 0 sonsuz. |
| Mobil /10 | 9 -> 9 | 9 -> 9 | Taşma 0 (tüm 344 yük), 390'da 9 sayfada 44 px altı hedef 0. Mobil ofis üst bandı (zümrüt: koyu bant + altın çizgi) iyi. |
| Performans /10 | 9 -> 9 | 9 -> 9 | JS 9,9 + 7,9 + 0,9 = 18,7 KB (platform 9,9 KB), CSS 18,6 KB; dış istek 0, hata 0. |
| Erişilebilirlik /5 | 4 -> 4 | 4 -> 4 | Etkin görünür metinde AA altı 0 (en düşük 4,73:1). `aria-pressed` kaldırıldı (göz düğmesi `aria-pressed` = yok, yalnız `aria-label` Şifreyi göster/gizle); `role="alert"` DOM'da yok, hata olunca oluşuyor. Odak halkası 9 sayfada 14/14 durak. Dekoratif A–F harfleri artık 3,5 (Sarı), 4,25 (Bordo), 4,84, 5,40 (Lacivert), 4,12 (platform) = hepsi >=3:1 iddia doğrulandı. Ama aria-hidden panelde hâlâ okunur metin AA altı: "SİZİN OFİSİNİZ"/"YÖNETİM PANELİ" 12 px 2,86-3,11:1; platform parsel yolları (/siteler vb.) 11 px 2,52:1, parsel başlıkları 3,53:1. |
| **Toplam** | **87 -> 90** | **88 -> 89** | |

## Doğrulanan iddialar
- Açık renkli panel çizgileri/işaret: doğru (Sarı belirgin). Form hizalı ve büyük: doğru. Platform logosu 170 px: 165 px ölçüldü, doğru. "SİZİN OFİSİNİZ" parsel motifi: doğru. `aria-pressed` kaldırıldı: doğru. `role=alert` yalnız hatada: doğru. Watermark kalktı: devasa arka plan adı gitti (ad artık plaka içinde, Sarı 5,7:1, Lacivert 4,8:1 ama Bordo 3,8:1 ve 48 px iri metin >=3 sağlıyor). A–F >=3:1: doğru. MFA başarı durumu ve "Yönetim Paneli" yedeği: doğru. Türkçe index etiketleri: "Varsayılan", "Hata", "Çok deneme"... doğru.
- Sahip kuralları: ofiste KARAYS mavisi yok; hesaplanmış renk taraması Lacivert ofiste panel çizgisi rgb(45,106,187) buldu (ofis lacivertinin açılmış tonu, hue ~214, doygun). KARAYS mavisinden (#004cfa) farklı ama parlak mavi; Lacivert panel çizgileri "KARAYS mavisi gibi" okunabilir, bkz. kalan 3.

## Gerileme
Yok anlamlı. Notlar: demo çubuğu ofiste iki satıra sarıyor (Ofis adı yok düğmesi eklendi) ve ilk ekranda forma daha az yer kalıyor.

## Kalan düzeltmeler (puan sırasıyla)
1. (+1 erişilebilirlik/görsel) Panelde kalan okunur metni >=4,5:1 yap: plaka etiketleri ("SİZİN OFİSİNİZ", "YÖNETİM PANELİ") 2,9-3,1:1; platform parsel yolları 2,5:1 ve başlıkları 3,5:1.
2. (+1 görsel) Ofis girişinde ilk ekranda altbilgi ve "Siteye dön" kırpılıyor (1440x900); demo çubuğunu tek satıra indir veya sayfa dikey yerleşimini sıkılaştır.
3. (+0,5 marka) Lacivert ofiste panel çizgi rengini ofis lacivertine daha yakın (daha az doygun mavi) tut, KARAYS mavisiyle karışmasın.
4. (+0,5 özgünlük) Platform ailesi için de ayırt edici bir ayrıntı (ör. canlı bölüm durumu), iki aile hâlâ aynı bölünmüş iskelet.

---

# Tur 3 (bağımsız yeniden ölçüm)

Kanıt: eval/concept-d-giris/ (audit.mjs bu kez aria-hidden metni de sayar; r3.mjs, deco.mjs, t3-*.png; Tur 2 çıktıları r2/). 344 sayfa yükü, tüm durumlar x 1440+390 x ofiste 4 renk.

**Genel: 91/100** (Ofis 91, Platform 90). Engelleyici yok.

## Doğrulanan iddialar
- **Panel metni opak zemin + >=4.5:1:** HTML panel metinleri (plaka etiketi, ofis adı, "YÖNETİM PANELİ", platform parsel başlık/yolları) şimdi 9,3-18,8:1 (Tur 2'de 2,5-3,5:1). Kısmen yanlış: 700 sayım (350 sayfa-durum başına 7) A-F/K parsel harfleri (11 px SVG, aria-hidden) 3,45:1 (Sarı), 4,12 (platform), 4,25 (Bordo), 4,85 (Zümrüt), 5,22 (Lacivert); Sarı ve platform ve Bordo hâlâ 4,5:1 altında. Başka AA altı metin yok (en düşük görünür etkin metin 4,73:1 değişmedi).
- **Tek satır demo çubuğu ve altbilgi 1440x900 içinde:** doğru. Çubuk 62 px (tek satır, ofiste "Ofis adı yok" dahil); altbilgi ("Siteye dön", "KARAYS altyapısıyla çalışır") 4 renkte 1440x900, 1440x800 ve 390x844'te görüntü alanının içinde (alt 898/798/842), sayfa kaydırması 0 (scrollH = vh).
- **Lacivert çizgiler desatüre:** doğru, çizgi artık gri-mavi (t3-lacivert-1440.png), parlak mavi yok; hesaplanmış renk taraması ofis sayfalarında KARAYS mavisi/logo yok (`#004cfa` 0).
- **Platform "YALNIZ KARAYS EKİBİ" damgası:** doğru, başlık satırında eğik damga (t3-platform-1440.png); kimlik ve iç yönetim hissini güçlendirir, uydurma veri değil.
- Genel: taşma 0, konsol hatası 0, dış istek 0 (tüm yüklerde); odak, 44 px, klavye, reduced-motion Tur 2 ile aynı (yeniden çalıştırılmadı değişmeyen bileşenler için; yalnız tarama + r3 tekrarlandı).

## Puan tablosu
| Ölçüt | Ofis T2 -> T3 | Platform T2 -> T3 |
|---|---|---|
| Görsel /20 | 18 -> 18 (ilk ekran artık eksiksiz, altbilgi görünür) | 18 -> 18 |
| Marka /15 | 14 -> 14 | 14 -> 14 |
| Özgünlük /15 | 13 -> 13 | 12 -> 13 (damga) |
| UX /15 | 14 -> 14 | 14 -> 14 |
| Hareket /10 | 9 | 9 |
| Mobil /10 | 9 | 9 |
| Performans /10 | 9 | 9 |
| Erişilebilirlik /5 | 4 -> 5 (panel metni AA; yalnız dekoratif harfler 3,45-4,85) | 4 -> 4 (harfler 4,12:1) |
| **Toplam** | **90 -> 91** | **89 -> 90** |

## Gerileme
Yok.

## Kalan (küçük)
1. A-F/K dekoratif harfleri Sarı 3,45 / Platform 4,12 / Bordo 4,25:1 -> 4,5+ (aria-hidden, ama temiz bir tarama için).
2. İki ailenin iskeleti hâlâ aynı bölünmüş yerleşim; ofiste ofise özgü motif, platformda damga var, daha derin ayrışma isteğe bağlı.
