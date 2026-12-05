# KARAYS 2.0 · İlerleme kaydı

> Yalnız gerçekleşen işler yazılır; tahmini yüzde yok. Plan: [KARAYS_UI_MASTER_PLAN.md](KARAYS_UI_MASTER_PLAN.md).
> Dal: `claude/karays-ui2-lab`. Laboratuvar: `design-lab/karays-2/`.

## Sıradaki adım

UI-15 tamam: [KARAYS_UI_FINAL_REPORT.md](KARAYS_UI_FINAL_REPORT.md). Kalanlar sahip kararı bekliyor (raporun 5. bölümü).

## Kayıt

### 28.11.2026 · UI-00 · Analiz — tamam
- Dal `claude/karays-ui2-lab` production `ce00896` üzerinden açıldı (izole).
- ECC: `/root/.claude/agents` altında 71 ajan tanımı sayıldı; görev dağılımı ana planda (yalnız gerçek ajanlar).
- Mission Control: röle çalışıyor (oturum olayları kayıtlı); aşama olayları elle `TaskCreated/TaskCompleted` olarak gönderiliyor.
- Mevcut arayüz ekran görüntüleri (yerel sunucu, örnek ofis verisi, 1440 ve 390 px): karays.com, ofis sitesi ana sayfa/ilanlar/ilan
  detayı, ofis ve platform girişleri; panel ve konsol için 25.11 (Aşama 3) görüntüleri.
- Tasarım laboratuvarı kuruldu: yerel fontlar (OFL; latin + latin-ext → Türkçe), gerçek ürün ekran görüntüleri (`shared/shots`),
  ekran görüntüsü ve taşma aracı (`tools/shoot.mjs`), brif (`BRIEF.md`).

### 28.11.2026 · UI-01 · Referans araştırması — sürüyor
- İlk denemede tüm referans siteler ağ izni dışında (DNS düzeyinde engel). Sahip isteğiyle ortamın izin listesine siteler ve
  varlık sunucuları eklendi.
- Gerçek Chromium ile açılan: linear.app, stripe.com, framer.com, vercel.com, apple.com (masaüstü 7, mobil 4 kaydırma noktası +
  hesaplanmış stil verisi). Açılamayan: awwwards.com (bağlantı reddi / 502), godly.website (recent.design'a yönleniyor; o alan izinli
  değil), lapa.ninja (Cloudflare bot doğrulaması — atlatılmadı).
- Analiz `gan-planner` ile tamamlandı: `design-lab/karays-2/REFERENCES.md` → [KARAYS_CREATIVE_DIRECTION.md](KARAYS_CREATIVE_DIRECTION.md).

### 28–29.11.2026 · UI-02 · Üç prototip ve bağımsız değerlendirme — tamam (yön seçimi bekleniyor)
- Üç `gan-generator` ajanı paralel, ayrı klasörlerde: A Obsidian, B Signature, C Future (her biri `index.html` + `panel.html`,
  belirteçler, hareket motoru 0–3).
- Üç `gan-evaluator` ajanı (üreticiden bağımsız) 5–6 tur puanladı; her turdan sonra üretici düzeltti. Son: A 90/87, B 90/87,
  C 91/84 (ana sayfa/panel). Ayrıntı: [KARAYS_VISUAL_QA.md](KARAYS_VISUAL_QA.md).
- C'nin son turda bulunan panel taşmasını (900–1100 px) orkestratör düzeltti ve ölçtü (0 px); yeniden puanlanmadı.
- Kesinti: 28.11 akşamı 5 saatlik kullanım sınırı doldu; ajanlar kota yenilenince kaldıkları yerden devam etti, iş kaybı olmadı
  (ara commit'ler: `82ad849`, `7e7569d`).
- Canlı siteye, veritabanına, sırlara dokunulmadı.

### 29.11.2026 · UI-02 ek · Sahip geri bildirimi ve konsept D — tamam
- Sahip: "Koyu değil, profesyonel açık renk, ayrıntılı; 3'ü de güzel ama iç açıcı değil." ve "KARAYS logosunu değiştirme."
- Logo: A–C'deki ajan çizimi logolar gerçek `karays-logo-yatay.webp` / `karays-amblem.webp` ile değiştirildi; kural BRIEF ve ana planda.
- Konsept D "Gün Işığı" (`BRIEF-D.md`): açık zemin, logo mavisi, yeşil "Canlı", az amber; A–C'nin güçlü yanları açık dilde.
  Bağımsız değerlendirme 3 tur: 87 → 90 → 90,5 (ana sayfa 91, panel 90). Karşılaştırma sayfası güncellendi.

### 29.11.2026 · Sahip kararı — yön seçildi
- Sahip: "Gayet güzel olmuş, bu okey." → **Konsept D Gün Işığı** seçildi. A, B, C arşiv olarak `design-lab/` altında kalır.

### 29.11.2026 · UI-03 / UI-04 / UI-05 · karays.com Gün Işığı uygulaması — PR'a hazır
- `code-architect` planı: [KARAYS_DESIGN_SYSTEM.md](KARAYS_DESIGN_SYSTEM.md) (PR-1 temel, PR-2 karays.com, PR-3 panel, PR-4 konsol/giriş, PR-5 kiracı dokunuşları).
- PR-1 + PR-2 tek PR: yerel Plus Jakarta Sans / DM Sans / Geist Mono (OFL), additive belirteçler (`--dur-*`, `--ease-*`, `--cut`),
  hareket seviyesi 0–3 (`src/lib/motion/level.ts`; RM → 0, mobil/≤ 4 çekirdek ≤ 2), /karay sayfası D tasarımıyla yeniden yazıldı
  (hero tema penceresi, yayın kaydırıcısı, oyun alanı, kadastro haritası, plan çizimleri, parsel bento). Logo değişmedi.
- Bağımsız görsel değerlendirme (`gan-evaluator`): 79 → düzeltme turu (tema önizleme okunurluk engeli, form aria, bölüm numaraları,
  maskot/çerez bandı mobil, LCP önceliği) → 11 maddenin 10'u kapandı. Kod incelemesi (`code-reviewer`): ONAY.
- Performans (`performance-optimizer`): Lighthouse mobil medyan 83 → 90; LCP 3,5 sn (hedef 2,5 sn — açık risk).
  Ayrıntı: [KARAYS_PERFORMANCE_REPORT.md](KARAYS_PERFORMANCE_REPORT.md).
- Testler: birim 1353/1353, lint + tsc temiz; yeni testler (hareket seviyeleri, fontlar, belirteçler, açık tema kontrastı, önizleme izolasyonu).
  Hiçbir test gevşetilmedi; `karays-contrast` yerini daha geniş `karay-light-contrast`'a bıraktı.
- Canlıya, canlı veritabanına, sırlara, DNS'e dokunulmadı.

### 29.11.2026 · PR #16 birleştirildi (sahip) — karays.com Gün Işığı
- CI'da KARAY-33 kırmızı: Button `inverse` varyantı koyu paletlerde beyaz üstüne açık metin (1,13:1; ofis sitelerindeki CTA bandı da
  etkileniyordu, önceden var olan hata). Düzeltme `3803dc3`: bandın renk çiftinin tersi (her palette ≥ 7:1) + birim test; KARAY-33 artık
  renk geçişi bitince ölçer. Yerel tam E2E 259/259.

### 29.11.2026 · Sahip kararı — ofis paneli rengi
- Sahip: "Ofisin renginde olsun." → Panelde ağırlık ofisin marka rengi (yalnız vurgu değil). KARAYS mavisi panelde kullanılmaz;
  KARAYS logosu yalnız platform yüzeylerinde. Erişilebilirlik: ofis rengi ne olursa olsun türetilmiş tonlar AA'yı garanti etmeli.
- Sahip (29.11): panel alt bilgisindeki "KARAYS altyapısıyla çalışır" ve kurulum listesindeki "KARAYS ekibi…" metinleri **kalır**
  ("Panelden kalsın, bir şey olmaz"). Panel rengi yine ofis renginde; yalnız bu iki metin KARAYS'ı anar.

### 29.11.2026 · PR-3 / UI-08 · Ofis paneli ofis renginde — PR'a hazır
- Uygulama (`gan-generator`): `panel-theme.ts` (`--pn-*`, her ofis renginde AA), `src/app/admin/panel.css` (yalnız
  `html[data-surface='panel']` kapsamı; paylaşılan ui/* ve ofis siteleri değişmedi), admin kökü Jakarta/DM/Geist Mono, koyu tema
  (`ky:admin-theme`) ve hareket seviyesi (`ky:admin-motion`), dashboard/KPI/grafik ofis renginde; "KARAYS altyapısıyla çalışır" kaldı.
- Kod incelemesi (`code-reviewer`): ONAY; 4 küçük öneri uygulandı (koyu color-scheme yalnız temalı sayfalarda, org kimliği UUID
  doğrulaması, base-fonts notu, biçim).
- Testler: birim 1367/1367; yerel tam E2E 262 geçti / 4 atlandı / 0 hata. Yeni: AT-14, admin-theme, panel-theme (birim), panel-theme.spec
  (E2E). Güncellenen: UF-06 (panel-fonts izni + tek içe aktaran kuralı), SURF-11 (panel izin listesi; daha sıkı).
- Ekran görüntüleri: `design-lab/karays-2/eval/real-panel/` (önce/sonra, yeşil ve sarı ofis, açık/koyu, 1440/390).

### 29.11.2026 · UI-09 hazırlık · Giriş ekranları prototipi (concept-d-giris)
- Sahip isteği: "Giriş ekranlarını da yenile." Ofis girişi (ofis renginde) + KARAYS platform girişi, 9 sayfa, tüm durumlar.
- Bağımsız değerlendirme: Tur 1 87 → Tur 2 ~90 → Tur 3 **91** (ofis 91, platform 90), engel yok. Gerçek uygulamaya geçiş sonraki PR.

### 29.11.2026 · PR #17 birleştirildi (sahip) — ofis paneli ofis renginde

### 29.11.2026 · UI-09 · Giriş ekranları (ofis + platform) — PR'a hazır
- Uygulama (`gan-generator`, concept-d-giris 91 esas): ortak `auth-frame` (≥ 960 px bölünmüş, altında tek sütun; dekoratif pafta
  aria-hidden SVG), ofis girişi ofis renginde (`buildAuthTheme`, sabit kapsam `[data-auth-surface="office"]`, yalnız #rrggbb),
  platform girişi gerçek KARAYS logosu + konsol bölümleri parsel + "Yalnız KARAYS ekibi" + KARO (yalnız geniş ekran).
  Tüm etiket/id/name/autocomplete/mesajlar aynı; kimlik doğrulama, MFA, oturum mantığı değişmedi.
- Kod incelemesi (`code-reviewer`): ONAY; öneriler uygulandı (KARO testi AUTH-7, test öneki çakışması, dolgu satır, nav adları).
- Testler: birim 1380/1380, yerel tam E2E 269 geçti / 4 atlandı / 0 hata. Yeni: auth-theme (birim), auth-screens AUTH-1…7 (E2E).
- Görüntüler: `design-lab/karays-2/eval/real-giris/` (önce/sonra; yeşil ve parlak ofis; platform; 1440/390).

### 29.11.2026 · PR #18 birleştirildi (sahip) — giriş ekranları; ana dal CI yeşil

### 29–30.11.2026 · UI-09b · KARAYS platform konsolu Gün Işığı — PR'a hazır
- Prototip (concept-d-konsol): bağımsız değerlendirme 86 → 90; Tur 1'deki dürüstlük engelleri (uydurma plan/sınırlar,
  "gerçek kayıtlar" etiketi, Önizleme'nin durum gibi gösterilmesi) giderildi; değerler seed ile doğrulandı.
- Uygulama (`gan-generator`): `src/app/platform/konsol.css` (yalnız `html[data-surface='platform'] .konsol`), yeni kabuk (üst çubuk,
  yan menü, telefon çekmecesi), Genel bakış: gerçek ofislerin parsel haritası + KPI cetveli (sorgular/formüller değişmedi), durum
  rozetleri şekil + metin, tablo yapışkan başlık, hareket 0–3 (`ky:platform-motion`). Yazı tipi (Poppins) ve koyu tema bu PR'da yok.
- Kod incelemesi (`code-reviewer`): ONAY; çekmece odak yönetimi eklendi (ilk bağlantıya odak, Tab döngüsü, içerik inert, Esc → düğme).
- Testler: birim 1391/1391; yerel tam E2E 274 geçti / 4 atlandı / 0 hata. Yeni: platform-konsol PK-01…11 (birim), PKE-1…5 (E2E).
  Güncellenen: AT-09 (RootDocument ek özellikleri kabul eden regex; niyet aynı).
- Not: KARAY-29 (karays.com CLS ≤ 0,02) bir tam koşuda 390 px'te 0,025 ölçüldü; bu PR karay dosyalarına dokunmuyor, 8/8 tekrar geçti
  (yük altında ölçüm değişkenliği; izleniyor).

### 30.11.2026 · PR #19 birleştirildi (sahip) — ana dal CI'da KARAY-29 kırmızı → kök neden bulundu
- KARAY-29 (karays.com CLS ≤ 0,02) yük altında aralıklı kırmızı (CI 1280 px 0,027; yerelde 16 koşuda 3). Kök neden: HTML parça parça
  gelirken hero penceresi alt şeridi (aile adı + düğmeler, 58 px) gelmeden çiziliyor, sonra pencere büyüyor; ayrıca gökyüzü süsleri
  (.ky-beam, .ky-sunball) bölüm yüksekliğinin %'si ile konumlandığı için bölüm uzadıkça kayıyor. PR #16 kaynaklı.
- Düzeltme (karay.css): şerit pencerenin alt dolgusuna mutlak konumlu (yükseklik önceden ayrılır); süsler vh'ye bağlandı. Görünüm aynı.
  Yük altında 48 açılışta CLS 0; KARAY-29 yük altında CLS'ye ulaşan tüm koşularda geçti.

### 30.11.2026 · UI-10 Brand Studio planı — tamam ([KARAYS_BRAND_STUDIO_PLAN.md](KARAYS_BRAND_STUDIO_PLAN.md))
- Sahip kararı bekleniyor: yazı tipi ve palet seçimi ofis paneline açılsın mı; Aşama B (şema) maddeleri onaysız yapılmaz.

### 30.11.2026 · PR-5 / UI-06-07 · Ofis siteleri ortak dokunuşlar — PR'a hazır
- `code-architect` planı → `gan-generator` uygulaması: KVKK onay hatası bağlı, sayfalama 44 px + erişilebilir ad, boş/hata durumu
  başlıkları, motion-reduce, filtre duyurusu, lightbox inert + 44 px, dokunmatikte 44 px düğmeler, çift katman odak halkası, ofis
  sitesinde KARAYS metni yok testi. Altın SHA kaynakları, theme-engine, notFound/redirect/loading/proxy değişmedi.
- Kod incelemesi: ONAY (düşük bulgular PR notunda). Testler: birim 1401/1401; yerel tam E2E 279 geçti / 4 atlandı / 0 hata.

### 30.11.2026 · Sahip kararları
- Marka/tasarım seçimi yalnız **ilk kurulumda tek seferlik bağlantıyla**; sonra kapanır ve kalıcı olur (ofis panelinden sürekli değişiklik yok).
- karays.com hızlandırma: **düzen bozulmayacak** — yalnız görünmez iyileştirmeler, önce/sonra piksel karşılaştırmasıyla.

### 30.11.2026 · Tek seferlik tasarım + palet seçimi, kurulum sonrası kilit — PR'a hazır
- Kurulum sihirbazına "Palet" adımı (site + panel + giriş önizlemesi); seçilen paletin ana/vurgu rengi marka rengi olarak da yazılır.
- Kurulum tamamlanınca tema/aile + palet + yazı tipi + ana/vurgu rengi kilitli; logo, ad, iletişim, metinler serbest. Yeniden açma yalnız KARAYS konsolundan.
- Sunucu aksiyonları kilitliyken reddeder; bekleyen I migration dosyasına `organization_settings_color_lock` tetikleyicisi (canlıya uygulanmadı, sahip onayı gerekir).
- `security-reviewer`: ONAY (M1 kapatıldı). Testler: birim 1412/1412, test:rls 251/251, yerel tam E2E 279 geçti / 4 atlandı / 0 hata, runbook tekrar oynatma OK.
- /karay: aynı sayfa ve yasal bağlantılarda `prefetch={false}` (görünüm aynı; ölçülebilir hız kazancı yok, bkz. performans raporu).

### 30.11.2026 · Migration I canlıda (sahip onayıyla, sahip SQL Editor'de çalıştırdı)
- 01 ön kontrol, canlıda I'nın ESKİ sürümünün kurulu olduğunu yakaladı (2 tetikleyici, adım sınırı 0–4). 02 → 05 (eski sürüm kaldırıldı) →
  01 (temiz) → 03 → 04: 15/15 TAMAM/BİLGİ, HATA yok. Öncesinde taze yedek (elvankent-backup, başarılı). Elvankent legacy, kilitsiz.

### 30.11.2026 · Brand Studio A1 + A4 + org_setup yükseltme yolu — PR'a hazır
- A4: `branding-svg-security.test.mjs` (23 test: betik, olay niteliği, foreignObject, dış href/use/url(), @import, XXE, tür/boyut).
- A1: `contrast-report.ts` + şirket formunda Site / Panel / Giriş okunabilirlik tablosu (ham ve kullanılan oran ayrı; aşağı yuvarlama).
  **Bulgu:** sitedeki buton/rozet yazısı (`buildTheme`, altın kilitli) orta tonlarda 4,5:1'in altında kalabiliyor (rastgele 8192 örnekte %6,8;
  18 paletten yalnız modern-urban rozeti 4,46). Gösterge artık bunu "düşük" diye dürüstçe gösterir; düzeltmesi görünür değişiklik → sahip kararı.
- org_setup: 01 eski I sürümünü tanır (DUR yerine BİLGİ), 03 adım sınırını 0–5'e yükseltir, 04'e 16. satır; CI provasına yükseltme döngüsü.
- Testler: birim 1442/1442, test:rls 251/251, runbook provası 14/14 + yükseltme, ilgili E2E 91/91.

### 05.12.2026 · Buton yazısı AA (sahip onayı) + UI-11 erişilebilirlik taraması — PR #24
- `foregroundFor`: beyaz → #141a18 → saf siyah; orta tonlarda site buton/rozet yazısı artık her renkte ≥ 4,5:1 (CR-08, 4000 renk).
- Önizleme "adres yok" uyarısı sade dil (teknik değişken adı yok).
- UI-11: axe-core 4.10 (WCAG 2.0/2.1/2.2 A-AA) ile 14 sayfa × 320/390/1440 (ziyaretçi sitesi, /karay, giriş ekranları, ofis paneli,
  platform konsolu). Bulunan 3 sorun düzeltildi: konsolda mobilde etiketsiz "KARAYS sitesi" bağlantısı ve "Görünüm" düğmesi (aria-label),
  tema galerisi önizlemesinde iç içe etkileşimli öğe (`inert`). Son tarama: 42/42 temiz, yatay taşma yok.
- Testler: birim 1443/1443; ilgili E2E (tasarım, konsol, ofis sitesi, kurulum, müşteri işlemleri, duyarlı tasarım, a11y) 53 geçti.

### 05.12.2026 · UI-14 görsel denetim 3. tur
- Bağımsız değerlendirici puanları (ortalama): 78,8 → 83,3 → 89,5 → 87,7 (4. değerlendirici daha katı; puanlar öznel).
- 4. değerlendiricinin bulduğu gerçek hata: platform konsolu ofis tablosu 1440 px'te kartından taşıyordu (1138/1110) → sütunlar
  daraltıldı, artık 1110/1110; dar ekranda tablo kendi içinde kayar.
- Şirket ayarları: "kaydedilmemiş değişiklik yok" durumu, yayınlanmamış değişiklik bilgisi; kurulum listesinde soluk (opacity) metin kaldırıldı;
  "Görsel yok" yazısı okunur renkte; panel kenar menüsü sıkılaştırıldı; /karay hero yüksekliği ekrana göre.
- Testler: lint + tsc temiz, birim 1443/1443, tam E2E 279 geçti (4 atlandı), 0 hata.
- Sahip kararı bekleyen öneriler (tek taraflı yapılmadı): /karay üst menüyü kısaltmak, marka renginin iki yerde düzenlenmesi,
  mobil filtre paneli, mobilde iki sütunlu ilan kartları.

### 05.12.2026 · karays.com "Vitrin" görsel yenilemesi (sahip isteği: "çok çizgili, sade kalmış")
- Kaldırılan: cephe şeridi (hero + alt bilgi), kat planı çizimi, parsel çizimleri, ızgara zeminler, kesikli çerçeveler, "PAFTA/ÖLÇEK" künyeleri,
  kesik köşeli ince çerçeveli kartlar. Logo, içerik dürüstlüğü, hareket seviyeleri ve sayfa yapısı aynı.
- Eklenen: yumuşak renk lekeli zeminler, marka geçişli (mavi → çivit) rakam bandı, düğme ve vurgu kartları; yuvarlak gölgeli kartlar,
  renkli simge kutuları; "Neden" bölümünde gerçek ekran görüntüsü kolajı; web sitesi kartında gerçek tema görüntüsü; oyun alanındaki
  mini sitede çizim yerine platformun demo görselleri ("DEMO GÖRSEL" yazılı); SSS ve kurulum adımları kart biçiminde.
- Ölçüm (yerel, Lighthouse mobil, 3 koşu): performans 89/88/94, erişilebilirlik/en iyi uygulama/SEO 100, CLS 0, LCP 3,0–3,7 sn (öncekiyle aynı aralık).
  axe (WCAG 2.2 AA) 320/390/1440 px temiz, yatay taşma yok.
- Testler: lint + tsc temiz, birim 1447/1447 (kontrast testine 4 yeni renk çifti eklendi), /karay ile ilgili E2E 71 geçti.
