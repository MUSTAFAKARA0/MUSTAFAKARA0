# KARAYS 2.0 · Tasarım laboratuvarı brifi (UI-02)

> Sahibin isteği: KARAYS uluslararası düzeyde rekabet edebilecek, yaratıcı, akışkan, premium ve kendine özgü bir ürün gibi görünmeli.
> "Bir yapay zekânın birkaç dakikada ürettiği standart SaaS şablonu" gibi görünmemeli. Sıradan Tailwind kartları yok, her şey yuvarlak
> kutu içinde değil, her bölüm aynı düzende değil.
>
> Bu klasör canlı uygulamadan **bağımsızdır**: prototipler tek başına açılan HTML/CSS/JS sayfalarıdır, ağ bağlantısı gerektirmez,
> uygulama koduna, veritabanına veya canlıya dokunmaz. Seçilen yön sonra uygulamaya taşınacaktır (UI-03…).

## Ne üretilecek (her konsept için)

Klasör: `concept-a-obsidian/`, `concept-b-signature/`, `concept-c-future/` — **her ajan yalnız kendi klasörüne yazar.**
`shared/` salt okunurdur (fontlar ve gerçek ürün ekran görüntüleri).

1. `index.html` — KARAYS ana marka sitesi (karays.com) yeniden tasarımı, tam sayfa, çalışır.
2. `panel.html` — Emlakçı yönetim paneli dashboard ekranının aynı konseptle yeniden tasarımı (sidebar, üst çubuk, KPI'lar, grafik,
   son ilanlar/talepler tablosu, bir boş durum ve bir yükleme iskeleti örneği). Açık **ve** koyu tema geçişi bu ekranda gösterilir.
3. `tokens.css` — tüm renk, tipografi, boşluk, yarıçap, gölge, hareket süresi/eğrisi belirteçleri (CSS custom properties).
   Bileşen CSS'inde ham hex/rgb **yok**; yalnız `var(--…)`. (Gradyan/ışık efektlerinde de belirteç değişkenleri kullanılır.)
4. `motion.js` — konseptin hareket motoru (bağımlılıksız, vanilla). `README.md` — tasarım kararları, belirteçler, hareket seviyeleri,
   bilinçli sınırlar (kısa, Türkçe).
5. `shots/` — `node ../tools/shoot.mjs .` çıktısı (aşağıda).

## Ortak kurallar (hepsi zorunlu)

**KARAYS logosu değişmez (sahip kararı, 29.11.2026):** yalnız `shared/brand/karays-logo-yatay.webp` (amblem + "karays") ve küçük
yerlerde `shared/brand/karays-amblem.webp` kullanılır. Logo yeniden çizilmez, yazıyla taklit edilmez, rengi/oranı değiştirilmez, yanına
ek ("2.0" gibi) konmaz; koyu zeminde beyaz plaka üzerinde gösterilir (uygulamadaki `PlatformWordmark` kuralı). Dev dekoratif
"karays" yazıları da kullanılmaz.

**Dürüstlük (sitede test ile korunan kural):** uydurma müşteri sayısı, yorum, referans, logo duvarı ("güvenen markalar"), puan, yıldız,
yüzde, "X ofis kullanıyor" **yok**. Rakamlar yalnızca gerçek sayılardan: **18 tasarım ailesi, 15 tema, 12 özellik, 5 rol, 4 yayın adımı,
4 kurulum adımı**. Ürün ekranları `shared/shots/` altındaki **gerçek** ekran görüntüleridir (örnek ofis verisiyle) — üzerinde
"Gerçek ekran görüntüsü · örnek ofis verisi" gibi bir not bulunmalı. Panel prototipinde gösterilen değerler ekran görüntüsündeki örnek
değerlerdir (12 aktif ilan, 94 görüntülenme/30 gün, 14 talep, 0 yaklaşan randevu) ve "örnek veri" olarak etiketlenir.
Metin ve özellikler: `../../elvankent-gayrimenkul/src/components/karay/content.ts` (FEATURES, WALK_STEPS, STEPS, ROLES, SECURITY,
FAQ, PROBLEMS/SOLUTIONS) — oradan alın, olmayan özellik eklemeyin. KARAYS emlak ofisi değildir; ofislere yazılım altyapısı sağlar.
Aileler (18): `shared/shots/aile-*.webp` (adları: Klasik Güven, Sinematik Vitrin, Editoryal Lüks, Yalın Galeri, Kurumsal Portföy,
Doğal Yaşam, Luxury, Architectural, Map First, Deniz Kıyısı, Proje Lansman, Plaza Ofis, Arsa & Tarla, Kurumsal Zincir, Butik Ofis,
Kiralık Merkezi, Miras Konak, Gece Premium). Mimari fotoğraf **yok** (lisanslı görsel yok, ağ yok): mimari his CSS/SVG ile (çizgi
çizimi, plan ızgarası, ışık-gölge kompozisyonu) ya da gerçek tema ekran görüntüleri sanat baskısı gibi çerçevelenerek verilir.
Form gönderimi çalışmaz; "prototip — gönderim kapalı" notu ile doğrulama ve başarı/hata geri bildirimi animasyonu gösterilir.

**Fontlar:** yalnız `../shared/fonts/fonts.css` (yerel, latin + latin-ext → Türkçe ç ğ ı İ ö ş ü). Aileler: 'Geist Variable',
'Geist Mono Variable', 'Plus Jakarta Sans Variable', 'Space Grotesk Variable', 'Manrope Variable', 'DM Sans Variable',
'Playfair Display Variable', 'Cormorant Garamond Variable', 'Inter Variable'. Dış kaynak (CDN, Google Fonts, görsel URL'si) **yok**.

**Hareket motoru — seviyeler (zorunlu, her iki sayfada):** `<html data-motion="0|1|2|3">`:
0 Kapalı · 1 Minimal (yalnız opaklık/kısa geçişler) · 2 Dengeli (varsayılan: giriş, kaydırma, mikro etkileşimler) · 3 Sinematik
(paralaks, imleç ışığı, manyetik CTA, animasyonlu gradyan, sahne geçişleri). Sayfada görünür bir seviye seçici (klavyeyle erişilir,
tercihi `localStorage`'da try/catch ile saklar). `prefers-reduced-motion: reduce` → seviye 0'a zorlanır (seçici bunu söyler).
Dar ekran (< 768 px) veya `navigator.hardwareConcurrency <= 4` → en fazla 2. Yalnız `transform`/`opacity`/`filter`/`clip-path`
animasyonu; `backdrop-filter` yalnız sabit/yapışkan öğelerde; gren/noise yalnız sabit `pointer-events:none` katmanda; sürekli dönen
sonsuz animasyon yok (en fazla 5 sn'lik bitişli döngüler veya etkileşime bağlı hareket). Kaydırma için `IntersectionObserver` ve
desteklenen yerde CSS `animation-timeline: view()` (`@supports` ile); `scroll` olay dinleyicisinde ağır iş yok (rAF ile sınırlı).
**Metin hiçbir zaman okunamaz bırakılmaz:** JS yüklenmezse veya seviye 0'da her şey görünür (gizleme yalnız `.js` sınıfı + seviye ≥1 iken).
Kullanılacak etkileşimler arasından konsepte uygun olanları seçin (hepsini değil): scroll-driven, kademeli metin açılışı, sinematik hero
girişi, paralaks katmanlar, manyetik CTA, imleç spotlight, animasyonlu gradyan mesh, sayfa/sahne geçişi, görsel maske açılışı,
yay (spring) etkileşimleri, animasyonlu navigasyon, morph, etkileşimli ürün mockup'ı, animasyonlu istatistik (yalnız gerçek sayılar),
buton mikro etkileşimleri, premium iskelet yükleme, filtre geçişleri, tema geçiş animasyonu, başarı/hata geri bildirimi.
Hareket kullanıcıya bir şey anlatmalı; sayfa sürekli hareket eden bir gösteri olmamalı.

**Erişilebilirlik:** WCAG 2.2 AA kontrast (gövde metni ≥ 4.5:1, büyük başlık ≥ 3:1), görünür odak halkası, dokunma hedefleri ≥ 44 px,
anlamlı başlık sırası (tek h1), `header/nav/main/footer`, alt metinler, mobil menü klavye ve ekran okuyucuyla çalışır (aria-expanded,
Escape kapatır, odak tuzağı), `lang="tr"`.

**Performans:** bağımlılık yok, sayfa başına toplam JS ≤ 30 KB, görseller `loading="lazy"` (hero hariç) ve `width/height` ile (CLS 0),
ağır GPU efektleri seviye 3 + geniş ekranla sınırlı. Mobilde blur/paralaks yok.

**Duyarlı:** 320, 390, 768, 1024, 1440, 1920 px'te yatay taşma 0, düzen bozulmaz. Mobil gerçekten tasarlanmış olmalı (sadece sıkıştırılmış
masaüstü değil).

**Özgünlük:** Üç konsept birbirinden **yapısal olarak** farklıdır (düzen, tipografi, kart dili, buton karakteri, arka plan, boşluk ritmi,
hareket dili) — yalnız renk değişikliği kabul edilmez. Referans siteler (Linear, Stripe, Framer, Vercel, Apple, Awwwards…) bu oturumda
ağ kısıtı nedeniyle açılamadı; kopyalanmadı. KARAYS'a özgü motifler kullanın: plan/kadastro ızgarası, kat planı çizgileri, anahtar/kapı
metaforu yerine **yayın akışı (Taslak → Önizleme → Canlı → Önceki sürüm)**, 18 ailelik tasarım kataloğu, ofisin kendi markası (beyaz etiket).
Kaçınılacaklar: her şey aynı yuvarlak kart, simetrik 3'lü ikon ızgarası, jenerik "hero + 3 özellik + CTA" iskeleti, Lucide-kalın ikon
(ikonlar inline SVG, ince çizgi, konsepte özgü), harici emoji.

## Konseptler (yön; ayrıntı ve yaratıcılık ajanın)

**A — KARAYS Obsidian** (`concept-a-obsidian/`): gece mavisi + koyu grafit; mavi ve elektrik moru vurgular; katmanlı arka planlar
(ince mimari ızgara + derinlikli ışık); kontrollü spotlight (imleçle hareket eden yumuşak ışık, seviye 3); premium teknoloji hissi;
**etkileşimli dashboard sunumu** (gerçek panel ekranından türetilmiş, katmanlara ayrılan ve kaydırmayla açılan bir "kontrol merkezi"
sahnesi). Başlangıç paleti: #090C14 #131B2B #25324A #637BFF #B6C5FF (+ elektrik moru vurgu; kontrastı siz ayarlayın).
Önerilen tipografi: Geist + Geist Mono. Yerleşim arketipi: Z-ekseni katmanları + yapışkan ürün hikâyesi.

**B — KARAYS Signature** (`concept-b-signature/`): koyu orman yeşili, şampanya altını, krem ve doğal taş; editoryal tipografi (iri
serif başlıklar, dergi sütunları, numaralı bölümler/"bölüm" kapakları); lüks gayrimenkul deneyimi; mimari his (çizgi çizimleri, plan
ızgarası, tema ekran görüntüleri sanat baskısı çerçevesinde); **sinematik sayfa/bölüm geçişleri** ve görsel maske açılışları. Köşesiz ya da
çok az yuvarlatılmış, ince altın çizgiler. Başlangıç paleti: #101311 #22352B #B69A65 #E9E1D1 #F8F6F0. Önerilen tipografi: Cormorant
Garamond + Manrope. Yerleşim arketipi: editoryal bölünme + yatay galeri.

**C — KARAYS Future** (`concept-c-future/`): açık ve koyu yüzeylerin bilinçli dönüşümü; yaratıcı asimetrik düzen; akışkan gradyan
geçişleri (mesh); **etkileşimli ürün bileşenleri** (ör. ziyaretçinin tıklayınca bir mini ofis sitesinin temasını/paletini canlı değiştirdiği
oyun alanı; Taslak→Canlı kaydırıcısı); bento grid (farklı büyüklükte bloklar); minimalist ama etkileyici. Paletler Atlas/Aurora'dan
esinlenebilir (#0F172A #24466B #2563EB #DCE8F5 #F8FAFC · #111023 #28234D #7959EA #49C6B8 #F0EDFF). Önerilen tipografi: Space Grotesk +
Plus Jakarta Sans. Yerleşim arketipi: asimetrik bento + açık/koyu sahne ritmi.

## Ekran görüntüsü ve kendi denetimin

`cd design-lab/karays-2 && node tools/shoot.mjs concept-x-…` → `shots/` altına 320/390/768/1024/1440/1920 (+ 1440/390 tam sayfa);
konsola yatay taşma, yüklenen fontlar ve JS hataları yazılır. Hareket açıkken görmek için 4. argüman: `node tools/shoot.mjs <klasör>
1440,390 no-preference`. Görüntüleri **Read ile açıp bakın**, kusurları düzeltin, yeniden çekin (en az 2 tur). Taşma 0, JS hatası 0 olmalı.
