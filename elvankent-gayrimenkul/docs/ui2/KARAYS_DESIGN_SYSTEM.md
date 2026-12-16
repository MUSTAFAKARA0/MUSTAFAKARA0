# KARAYS Tasarım Sistemi ve Geçiş Planı: Konsept D "Gün Işığı"

Durum: sahip onaylı yön (konsept D). Bu belge UI-03/04 (tasarım sistemi, hareket motoru) ve UI-05/08/09 (uygulama) için uygulama planıdır; kod değişikliği içermez. Prototip: `design-lab/karays-2/concept-d-gunisigi/` (tokens.css, base.css, site.css, panel.css, motion.js, site.js, panel.js). Üst plan: `docs/ui2/KARAYS_UI_MASTER_PLAN.md`.

## 0. Değişmezler (hiçbir PR'da pazarlık konusu değil)

- **Logo:** `src/components/brand/platform-wordmark.tsx` ve `src/platform/branding/assets/karays-logo-yatay.webp` aynen kalır. Koyu zeminde beyaz plaka (`tone="dark"`). Açık zeminde `tone="light"`. Yeni açık tasarımda çoğu yerde `light` kullanılır; koyu şeritlerde (footer, varsa) plaka kuralı korunur.
- **Yazı tipi dosyaları depoda:** `tests/unit/local-fonts.test.mjs` `next/font/google`, Google adresleri ve harici `@import` kullanımını yasaklar (K-13). "next/font ile build'de indirme" bu repoda geçerli değil: yeni aileler `next/font/local` + depodaki woff2 ile gelir (bkz. 1.4).
- **Yüzey izolasyonu:** kiracı tema CSS'i/yazı tipleri admin, platform ve karay köklerine girmez (SURF-11, FONT-*, SF/CL testleri). Yeni tokenlar yalnızca kendi kök kapsayıcılarında tanımlanır.
- **Katman sınırları:** `src/components/karay/**`, `src/app/karay/**`, `src/modules/karay/**` site-factory kataloğunu içe aktaramaz (`eslint.config.mjs` `ZONES.karayPublic`; `karay-layer-boundaries.test.mjs`).
- **Dürüstlük:** sayılar dizi uzunluklarından türer (18 aile / 15 tema / 12 / 5 / 4 / 4), uydurma istatistik, yorum, logo duvarı, sahte rozet yok. Panelde gerçek veri; örnek veri "örnek" etiketli.
- **Hareket:** her animasyon `prefers-reduced-motion: no-preference` içinde, sonlu (≤ 5 sn), `infinite` yalnız tasarım şeridi (`.ky-track`) ve fare ile durur; metin saydamlaşmaz; blur ≤ 6 px.

## 1. Token sistemi

### 1.1 Katmanlar ve karar

Mevcut üç katman korunur, D tokenları bunlara eşlenir. Prototipin `tokens.css` dosyası olduğu gibi kopyalanmaz (ham renk sızar, global `:root` kirletir).

| Katman | Dosya | Karar |
|---|---|---|
| Admin/ortak tokenlar | `src/app/globals.css` `:root` + `@theme inline` | **Adlar kalır** (`--primary`, `--background`, `--surface`, `--border`, `--success`...). **Değerler** D'ye çekilir. Yeni adlar eklenir (aşağıda). `:root`'tan `@theme`'e kadar bölüm AT-02/AT-13 tarafından ayrıştırıldığı için `#rrggbb` biçimi korunur (var()/color-mix yok). |
| Platform teması | `src/platform/branding/platform-brand.ts` `PLATFORM_BRAND`, `platformThemeCss()` | `primaryColor`, `accentColor`, `headerBackground`, `pageBackground` D paletine güncellenir (mavi `#004cfa`, lacivert `#022368`, sayfa `#f3f8ff`). Seçici `.platform-scope,:root:has(.platform-scope)` aynı kalır. `platformFont` değişimi 1.4'te. |
| KARAY sayfa katmanı | `src/app/karay/karay.css` bölüm 1 "Jetonlar" | `.karay-site` altında `--ky-*` tokenlar D'nin anlamsal adlarına (`--ky-bg`, `--ky-ink`, `--ky-brand`, `--ky-live`, `--ky-sun`, `--ky-line`) genişler. Ham değerler yalnız bu blokta. Bileşen kuralları `var(--ky-*)` kullanır (şu an `page.tsx` içinde `bg-[#0b1b3a]` gibi ham hex var; PR-2 bunları temizler). |

### 1.2 Renk eşlemesi (D → uygulama)

| D token | Değer | Admin (`globals.css`) | Platform | Karay (`--ky-*`) |
|---|---|---|---|---|
| `--raw-blue` | #004cfa | `--primary` (şimdi #0e4d45 yeşil) | `primaryColor` | `--ky-brand` |
| `--raw-blue-d` | #0039c4 | `--primary-hover` | türetilir | `--ky-brand-hover` |
| `--raw-navy` | #022368 | `--primary-ink` | `headerBackground` | `--ky-brand-ink` |
| `--raw-sky-100/50` | #e7f1ff / #f3f8ff | `--primary-soft`, `--background`/`--admin-canvas` | `pageBackground` | `--ky-bg-2/3` |
| `--raw-white` | #fff | `--surface` | aynı | `--ky-bg` |
| `--raw-line` | #cfddf0 | `--border` (`--border-strong` ≈ #b7c9e6) | aynı | `--ky-line` |
| `--raw-ink / -2 / -3` | #0a1a3c / #34476d / #50628a | `--foreground`, `--muted-foreground` (= ink-3) | aynı | `--ky-ink/2/3` |
| `--raw-mint-700/100` | #0a7658 / #dcf6ec | `--success`, `--success-soft` ("Canlı") | aynı | `--ky-live` |
| `--raw-sun-500/800/100` | #f5a524 / #7a4b00 / #fff4da | `--accent` (yalnız çentik, rozet, vurgu), `--accent-ink`, `--accent-soft`; `--warning` ayrı kalır | aynı | `--ky-sun*` |
| `--raw-red-700/100` | #b3261e / #fde8e6 | `--danger`, `--danger-soft` (zaten yakın) | aynı | `--ky-danger` |
| `--raw-night*` | #0b1530... | yalnız `html[data-theme='dark']` (1.5) | yok | yok (karay açık kalır) |

Notlar: `--info` mavi ailesine kayar; `--whatsapp`, `--serp-*` (Google SERP taklidi) **değişmez**. `--sidebar-bg` ve `--topbar-bg` D'de beyaz/sky-25 olur; AT-13 çiftleri (foreground/muted-foreground üzerinde sidebar, topbar, surface-muted; success/warning/danger/info üzerinde soft; inverse-foreground/surface-inverse) yeni değerlerle yeniden doğrulanır, ≥ 4,5:1. Mavi `#004cfa` beyaz üstünde ≈ 7,3:1 (metin için uygun). Amber yalnız dolgu/çizgi; amber metin için `--accent-ink`.

Tenant etkisi: ofis paneli kökü (`admin/layout.tsx`) `themeCss(buildTheme(primary, accent))` ile kiracı rengini `--primary`/`--accent` üzerine bindirir. **Karar (güncellendi 29.11.2026, sahip: "Ofisin renginde olsun"):** panelde ağırlık ofisin marka rengidir (yan menü, başlık, vurgular, grafikler ofis renginden türetilir; KARAYS mavisi panelde yok). Eski karar: panelde kiracı birincil rengi vurgu olarak kalır (mevcut davranış, beyaz-etiket), ancak D'nin sabit yapısı (sky zemin, mavi ink, mint canlı) token olarak kalır. PR-3'te `tenant-quality`/`office-brand` testlerinin beklediği davranış bozulmamalı; rengin kontrastını `buildTheme` zaten zorluyorsa dokunulmaz.

### 1.3 Tip, boşluk, yarıçap, gölge, hareket

- **Tip ölçeği:** `--fs-hero/h2/h3/lead/small/mono` ve `--track-*` karay için `--ky-fs-*`; panelde sabit rem ölçeği (hero boyutları panelde yok). Başlık tek ağırlık 700-800, iki tonlu başlık yalnız karay.
- **Boşluk:** `--s-1..9` Tailwind 4 varsayılan 4 px ölçeğiyle çakışır; yeni token eklenmez, bileşenler Tailwind boşluk sınıfları kullanır. Yalnız karay'a özgü `--ky-wrap: 1320px`, `--ky-gutter`, `--ky-sec-y` eklenir.
- **Yarıçap:** `--r-btn: .8rem`, pencere 12 px, `--r-sm: .5rem`. `@theme inline` içinde `--radius-*` mevcut değerleri bu üçlüye hizalanır (ui/button.tsx, card.tsx boyut tutarlılığı PR-1'de gözle kontrol).
- **Gölge:** `--shadow-1/2/3` (admin, zaten var) D `--sh-1/2` değerleriyle yeniden yazılır (lacivert gölge, `rgb(10 26 60 / a)`). `--ky-shadow-1/2/3` karay'da aynı. `--ky-shadow-3` (koyu sahne gölgesi) kaldırılır.
- **Hareket:** `--dur-1..4` (140/260/520/1100 ms) + `--ease-out/spring/io` hem `--ky-*` hem admin `:root` içinde `--dur-*`, `--ease-*` adlarıyla; mevcut `--ky-dur-1: .35s`/`--ky-dur-2: .9s` bunlara taşınır.
- **Parsel kesiği (chamfer):** `--cut: 18px` + yardımcı sınıf `.pc` (`clip-path: polygon(...)` + 1 px çizgi için iç/dış katman). `clip-path` kesilen gölgeyi de kırptığından `.pc` gölgesi `filter: drop-shadow` ile sarmalayıcıda verilir. Panelde `--cut: 12px` (yoğun arayüz). Sınıf iki yerde ayrı tanımlanır (`karay.css` `.ky-pc`, `src/styles/panel-ui.css` `.pn-pc`); ortak CSS dosyası yüzeyler arası paylaşılmaz (izolasyon). Kesik köşe odak halkasını kırpar: odaklanabilir `.pc` öğelerinde halka `outline-offset` ile dışarı alınmaz, `:focus-visible` iç `box-shadow inset` kullanır; E2E klavye testi (KARAY-32) bunu doğrular.

### 1.4 Yazı tipleri ve hangi yüzey ne yükler

| Aile | Rol | Yüzey | Mekanizma |
|---|---|---|---|
| Plus Jakarta Sans (variable, latin + latin-ext) | başlık | karay, platform, admin | `next/font/local`, yeni `src/platform/branding/fonts/jakarta*.ts` (karay + platform) ve admin için `src/components/ui/fonts/jakarta*.ts` |
| DM Sans (variable, latin + latin-ext) | gövde | karay, platform, admin | aynı |
| Geist Mono (variable, latin + latin-ext) | pafta etiketi, sayı | karay, platform, admin | aynı, yalnız `.font-mono`/etiket |
| Manrope + Fraunces | **kiracı sitesi (Klasik tema) ve eski panel** | kiracı siteleri | **kalır**; `public/fonts/site/` ve golden SHA fixture dosyalarına dokunulmaz |
| Poppins | eski karay/platform | kaldırılır PR-2/4'te | `platform-font.ts` yeni aileyi gösterir; Poppins dosyaları ve `local-fonts` testindeki FAMILIES girdisi aynı PR'da güncellenir |

Kural: Admin kökü şimdi `baseFontVariables` (Manrope+Fraunces) yükler; SURF-11 ofis panelinde yalnız `Manrope|Fraunces` yüzlerine izin verir. PR-3'te panel D yazı tiplerine geçerse bu iki test (`surface-isolation.spec.ts` SURF-11, `font-isolation.spec.ts`) **izin listesi** aynı niyetle (tema kataloğu yazı tipi sızmaması) güncellenir: "tema kataloğu yüzü yok" ibaresi kalır, yalnız izinli aile adları değişir. Her yüzey yalnız kendi yazı tiplerini yükler; her rota bir kök layout'ta tek aile paketi. Kiracı sitesi ve `site-onizleme` bu paketi yüklemez.

Dosya kaynağı: `design-lab/karays-2/shared/fonts/{plus-jakarta-sans,dm-sans,geist-mono}` (woff2, OFL). `scripts/fonts/build-local-fonts.mjs` bugün Google'dan üretir; yeni aileler için ayrı küçük betik `scripts/fonts/build-ui2-fonts.mjs` (dev-time, build'de çalışmaz) woff2'leri alt kümeye ayırıp (latin, latin-ext: Türkçe ğ ş ı İ ç ö ü) `src/.../fonts/` altına içerik özetli yazar ve `.ts` modüllerini üretir. Lisanslar `assets/fonts/OFL-*.txt`. `display: 'optional'` + yedek `size-adjust` CSS (mevcut `*-fallback.css` desenı) CLS için; KARAY-29 (CLS ≤ 0,02) korunur. Hero başlığı (LCP) yazı tipi preload edilir, yalnızca `latin-ext` alt kümesi karakter görünürse iner. Türkçe glif testi: UI-03 kabul ölçütü olarak `tests/unit/ui2-fonts.test.mjs` (aşağıda).

### 1.5 Açık varsayılan, panelde isteğe bağlı koyu

- Açık tema varsayılan; karay **hiç koyu olmaz** (D kararı), platform ve kimlik doğrulama sayfaları açık.
- Panelde `html[data-theme='dark']` blok `globals.css` sonunda `[data-theme='dark']` altında yalnız admin tokenlarını yeniden tanımlar. Aynı seçici platform'da tanımlanmaz (`platform-scope` içinde sabit). Çünkü `:root` seçicisi hem admin hem platform CSS'ini aynı `globals.css`'ten alıyor, koyu bloğun **admin kökünde** etkinleşmesi için `html` etiketine `data-theme` yalnız `admin/layout.tsx` içindeki küçük satır içi betikle (CSP `'unsafe-inline'` izinli, `karay/page.tsx` motion betiği örneği) yazılır; platform/karay kökleri bunu yazmaz, depolama anahtarı `ky:admin-theme`.
- AT-01: panel bileşenlerinde ham hex yok; koyu değerler yalnız `globals.css` içinde. AT-13 koyu çiftler için ikinci bir kontrol ile genişletilir (yeni test AT-14, mevcut AT-13 gevşetilmez).
- Tema geçişinde çubuk grafik animasyonları yeniden oynamaz (değerlendirme düzeltme 3); dairesel geçiş `View Transition API` varsa seviye ≥ 2'de, aksi halde anlık.

## 2. Hareket motoru

### 2.1 Mevcut durum ve hedef

Bugün: `src/components/karay/motion-state.ts` yalnız ikili tercihtir (`ky:motion` = on/off, `data-motion="off"` hem `<html>` hem `.karay-site`), `motion-toggle.tsx` "Animasyonları durdur" anahtarı, `reveal-logic.ts` ve `rotor-logic.ts` saf mantık (birim testli), `reveal.tsx`, `rotating-word.tsx`, `marquee-pause.tsx` istemci bileşenleri. Hedef (D): `data-motion` 0–3 seviye.

Seviyeler: **0** hareket yok, tüm metin ve son durum görünür; **1** yalnız geçişler (hover, odak, aç/kapa); **2** kaydırma ile reveal, plan çizimi (`--p`), sayaç; **3** imleç ışığı/derinlik, manyetik CTA, panelde dairesel tema geçişi. Üst sınır: `prefers-reduced-motion: reduce` → 0; `innerWidth < 768` veya `hardwareConcurrency ≤ 4` → ≤ 2; dokunmatik (`hover: none`) → seviye 3 etkileri kapalı.

### 2.2 Uyumluluk kararı (testleri kırmadan)

`data-motion="off"` değeri **korunur** ve seviye 0'a eşdeğer sayılır (`karay-motion-safety.test.mjs` "durdurma anahtarı" ve KARAY-27 bunu arar). Yeni değerler `data-motion="1|2|3"` olarak eklenir; öznitelik yoksa varsayılan ortamdan hesaplanır. CSS yazımı: seviye kapıları `:where(.karay-site)[data-motion='2'], [data-motion='3']` yerine özellik sorgusuyla; hepsi yine `@media (prefers-reduced-motion: no-preference)` bloğu içinde kalır (test: her `@keyframes/animation/transition` no-preference içinde).

### 2.3 Paylaşım ve izolasyon

- **Saf çekirdek (paylaşılan):** `src/lib/motion/level.ts` (yeni; React ve DOM bağımsız): `resolveMaxLevel({reduce, width, cores, finePointer})`, `parseStored`, `clamp`, `LEVEL_KEY`. Birim testli. `src/lib` iki yüzeyin de içe aktarabildiği ortak katmandır (karay lint bölgesi `lib` içe aktarmasını yasaklamıyor; doğrulama `karay-layer-boundaries.test.mjs` yasak listesi okunarak yapılır, gerekirse çekirdek iki kopya olmaz, tek dosya kalır).
- **Yüzeye özgü depolama ve DOM:** karay `motion-state.ts` seviye anahtarı `ky:motion` (eski `off` değerini 0 olarak okur); panel `src/components/admin/motion-level.tsx` anahtar `ky:admin-motion`. Böylece bir yüzeydeki tercih diğerini etkilemez, çerez/tema sızıntısı olmaz.
- **İstemci kancası:** `useMotionLevel()` `useSyncExternalStore` ile (mevcut `MotionToggle` deseni); karay `MotionToggle` 4 durumlu `MotionSelect` olur (aria-pressed düğme grubu, kapalı seviyeler `disabled` + `title`), konum footer (mevcut) ve panelde kullanıcı menüsü.
- **Reveal/rotor/sayaç:** `reveal-logic.ts`, `rotor-logic.ts` aynen korunur (testleri yeşil kalmalı). Rotor ≤ 5000 ms (`rotorSchedule`). Hero yeniden giydirme penceresi (5 gerçek tema) seviye < 2'de **durağan**, ≥ 2'de otomatik, ancak her zaman duraklat/oynat/ileri/geri düğmeleri (WCAG 2.2.2); otomatik döngü ≤ 5 sn'lik sonlu tur sayısıyla biter, sonra durur (sonsuz yok).
- **Mobil tavan:** CSS tarafında `@media (max-width: 767px)` içinde seviye 3 sınıfları kapalı; JS tarafında `maxLevel` ile aynı eşik (tek sabit `MOBILE_MAX = 768`).
- **JS bütçesi:** izin verilen tek animasyon kütüphanesi GSAP'tır (`gsap`, `@gsap/react`; 16.12.2026'da ürün sahibinin kararıyla eklendi, kaydırmaya bağlı sahneler için). Başka animasyon kütüphanesi yok (`karay-motion-safety` "GSAP dışında animasyon kütüphanesi eklenmedi"). GSAP kullanan her sahne seviye sistemine uyar: `prefers-reduced-motion` ve seviye 0'da durağan kalır (`gsap.matchMedia()`), yalnızca istemcide `useGSAP` ile çalışır ve sökülürken temizlenir. Prototip motor ≈ 8 KB, site ≈ 9 KB, panel ≈ 7 KB; React bileşenlerine bölünür, etkileşimli adalar `dynamic` değil; aşağıda sunucu/istemci ayrımı.

## 3. Bileşen envanteri

Kısaltma: S sunucu bileşeni, C istemci (`'use client'`). Karay bileşenleri `src/components/karay/` altında kalır (lint bölgesi). Panel bileşenleri `src/components/admin/` ve `src/components/panel/` (AT-01 kapsamı: ham hex yok).

### 3.1 karays.com (`src/app/karay/page.tsx` + `src/components/karay/*`)

| D bileşeni | Hedef dosya | Yeni/Var | S/C | Not |
|---|---|---|---|---|
| Header (cam, sabit) | `karay-header.tsx` | var, yeniden tasarım | C (menü) | Logo `PlatformWordmark tone="light"`; mobil menü testleri (TEST-KARAY-13/15) metin/rol sabit |
| Hero + yeniden giydirme penceresi + duraklat | `hero-stage.tsx` + `hero-stack.tsx` + `theme-stage.tsx` | var, yeniden yaz | C | 5 gerçek tema görseli `design-gallery` veri kaynağından (katalog içe aktarma yok); mevcut `device-frame.tsx` sadeleşir |
| Rakam şeridi | `facts-band.tsx` | var | C (sayaç) | `<FactsBand>` dizi uzunluğu desenini koru (honesty testleri) |
| Plan çizimleri (cephe, kat planı, parsel) | `plan-drawings.tsx` | **yeni** | S (SVG) + `--p` CSS | Kaydırma bağlı CSS `animation-timeline` (mevcut `.ky-fact-count` deseni), ek JS yok; bir kez tamamlanan geri silinmez |
| Yayın kaydırıcısı (Taslak→Önizleme→Canlı→Önceki) | `publish-slider.tsx` (şimdi `compare.tsx`/`timeline.tsx`) | var + yeni | C | Ziyaretçi/siz görünümü; `compare.tsx` yerini alır, ya da yeniden adlandırılır (silinen dosyayı testler anıyor mu kontrol) |
| Oyun alanı (6 palet × 3 düzen × ofis adı) | `playground.tsx` | **yeni** | C | Palet verisi `content.ts` içinde (karay-yerel, katalogdan içe aktarma değil); "yaklaşık önizleme" etiketi |
| 12 parsel bento | `bento.tsx` | var | S | 12 öğe dizisi |
| 18 aile galerisi | `design-gallery.tsx` | var | S (+ `marquee-pause.tsx` C) | KG-01..03 değişmez: katalogla aynı sıra, statik içe aktarma, kopya sıra `aria-hidden` |
| Kadastro güvenlik haritası | `security.tsx` | var, yeniden yaz | C | Klavye + dokunma, "Erişim yok" durumu; metinler gerçek yetenekler |
| Adımlar | `walkthrough.tsx` / `timeline.tsx` | var | S | |
| SSS | `page.tsx` içinde `<details>` veya `faq.tsx` | **yeni** (ayır) | S | KARAY-32 "SSS Enter ile açılır" |
| Form | `karay-lead-form.tsx` | var, **mantık değişmez** | C | Sunucu eylemi `src/app/actions/karay.ts` ve doğrulama aynı; yalnız stil |
| Footer | `karay-footer.tsx` | var | S | Cephe şeridi; yasal bağlantılar/e-posta aynı |
| Hareket seçici | `motion-toggle.tsx` | var → `MotionSelect` | C | 2.3 |
| Gereksiz | `wave.tsx`, `rotating-word.tsx`, `marquee-pause.tsx`, `karay-tour-video.tsx` | belirle | | Video bölümü KARAY-24 test ediyor: kaldırılacaksa test PR-2'de bilinçli güncellenir; **varsayılan: koru** |

### 3.2 Panel ve platform (`src/components/admin`, `src/components/panel`, `src/components/ui`)

| D bileşeni | Hedef | Yeni/Var | S/C |
|---|---|---|---|
| Sidebar | `admin/admin-shell.tsx`, `nav-config.ts` | var, yeniden stil; menü yapısı/izin süzgeci aynı | C |
| Üst çubuk (arama, tema, hareket, kullanıcı) | `admin-shell.tsx` içinde ayır: `admin/topbar.tsx` | yeni | C |
| Yayın durumu + sürüm parselleri | `admin/site-draft-status.tsx` (+ yeni `publish-rail.tsx`) | var + yeni | S veri / C tıklama | Sürüm numaraları gerçek `site_versions` verisinden; yoksa "örnek" etiketli değil, boş durum |
| KPI kutuları | `admin/kpi-tile.tsx` (şimdi `panel/ui.tsx` StatCard) | yeni, `ui.tsx` tek stil | S | 4 ayrı stil yerine tek aile (değerlendirme 8) |
| Ölçüm cetveli (tek ölçek) | `admin/charts.tsx`, `panel/sparkline.tsx` içine `MetricRuler` | var + yeni | S (SVG) | AT-06: veri yetersizse dürüst boş durum, `<title>/<desc>`, tablo yedeği; AT-12 `useId` |
| İlan parselleri ↔ tablo | `admin/listings/parcel-view.tsx` + mevcut tablo | yeni | C (görünüm anahtarı) | Aynı veri, iki görünüm; tablo `TableWrap` (AT-04) varsayılan |
| Portföy ölçerleri (12 hücre) | `admin/portfolio-meter.tsx` | yeni | S | Gerçek sayılardan |
| Skeleton (plan ızgarası + amblem, 4,2 sn sınırlı) | `ui/skeleton.tsx` | var | S | AT-03: hareket yalnız no-preference; sonlu |
| Boş durumlar | `panel/empty-filtered.tsx`, `ui/card.tsx` | var | S | AT-05 "Filtreleri temizle" korunur; 7/90 gün seçimi dürüst boş durum |
| Sayfa başlığı + cetvel çizgisi | `panel/ui.tsx` `AdminPageHeader` | var | S | AT-07 breadcrumbs/status/back/actions korunur |
| Tema anahtarı | `admin/theme-toggle.tsx` | yeni | C | 1.5 |
| Dashboard | `src/app/admin/(panel)/page.tsx` (417 satır) | var, yeniden düzen | S | Veri çekme aynı; yalnız görünüm |
| Platform konsol + giriş/şifre ekranları | `platform/platform-nav.tsx`, `panel/auth-card.tsx`, `panel/platform-auth-card.tsx`, `platform/org-table.tsx` | var | S/C | Mantık sabit |

## 4. PR planı

Sıra: PR-1 → PR-2 ve PR-3 paralel yürüyebilir (ayrı dosyalar) → PR-4 → PR-5. Her PR kendi başına dağıtılabilir, geri alınabilir; her biri öncesi/sonrası görüntü (6 genişlik: 320, 390, 768, 1024, 1440, 1920) ve `npm run test:unit` + ilgili E2E ile kapanır.

### PR-1: Tasarım sistemi temeli (UI-03/04), görsel regresyon yok

- **Dokunulan:** `src/lib/motion/level.ts` (yeni) + test; `scripts/fonts/build-ui2-fonts.mjs` + yeni font modülleri (kullanılmaz, yalnız hazır; iki yüzeye bağlanmaz); `globals.css` **sadece yeni** eklenen tokenlar (`--dur-*`, `--ease-*`, `--cut`, `--accent-*` varyantları), mevcut değerlere dokunma yok; `karay.css` `--ky-*` yeni adlar eklenir (eskiler yerinde); yeni `docs` ve `tests/unit/ui2-*.test.mjs`.
- **Yeni testler:** `ui2-tokens.test.mjs` (D token adları tanımlı; karay.css ve globals.css ham renk yalnız jeton bloklarında); `ui2-fonts.test.mjs` (Türkçe glifler ğĞşŞıİçÇöÖüÜ üç ailede mevcut, dosyalar diskte, `next/font/google` yok); `motion-level.test.mjs` (reduce→0, mobil ≤ 2, ≤ 4 çekirdek ≤ 2, depolama hatası güvenli).
- **Etkilenen mevcut testler:** `local-fonts.test.mjs` yalnız FAMILIES'e yeni girdi ekleme (doğrulama kuralları aynı). Başka bir şey değişmemeli.
- **Risk:** yazı tipi modülü kök layout'a girerse yüzey izolasyonu bozulur; bu PR'da hiçbir layout değişmez.
- **Kabul:** `npm run lint`, `test:unit`, `build` yeşil; hiçbir sayfada piksel farkı (görüntü karşılaştırma); paket boyutu artışı 0.

### PR-2: karays.com (UI-05)

- **Dokunulan:** `src/app/karay/{layout.tsx,page.tsx,karay.css}`, `src/components/karay/*` (3.1), `platform-brand.ts` `headerBackground`/`pageBackground`, `platform-font.ts` → Jakarta/DM; `viewport: rootViewport('#ffffff')` aynı kalır; `src/app/karay/yasal/*` tipografi.
- **Yeni testler:** `karay-light-contrast.test.mjs` (eski `karays-contrast` yerine, aynı sıkılıkta: tüm metin/zemin çiftleri ≥ 4,5:1, 13 px etiketler dahil); `karay-motion-levels` (seviye kapıları no-preference içinde, `data-motion="off"` korunur, hero duraklat düğmesi var, otomatik tur ≤ 5 sn); karay'da koyu bölüm/ham hex yasağı (page.tsx içinde `#hex` yok).
- **Güncellenecek (yalnız eski görsele dair):** `karays-contrast.test.mjs` (koyu lacivert zemin varsayımı: "turkuaz yalnızca lacivert bölümde", `text-white/NN` alfa) → açık tasarım eşdeğeri; asıl kural (≥ 4,5:1) korunur ve **daha sıkı** olur. `karay-motion-safety.test.mjs` yalnız izinli `@keyframes` adları listesi (DECORATIVE) yeni isimlerle güncellenir; ilkeler (no-preference, opacity yasak, blur ≤ 6, infinite yalnız `.ky-track`) değişmez. E2E: karay-site `KARAY-01` (yapı), `-13` (mobil menü), `-26` (hero ilk çizim, sonsuz hareket), `-27` ("Animasyonları durdur" anahtarı: seviye seçici içinde "Hareketi kapat/Seviye 0" etiketi ve `aria-pressed` korunmalı; etiket değişirse test yeni etiketle), `-29` CLS ≤ 0,02, `-30` taşma.
- **Değişmeyecek:** `karay-honesty*` (metinde uydurma sayı/yorum yok; `page.tsx` rakam şeridi dizi uzunluğu, `<FactsBand>` elle sayı yok), `karay-layer-boundaries`, `karay-design-gallery` (KG-01..03), `karay-rotor` (≤ 5000 ms), `karay-reveal`, `karay-legal`, KARAY-31/20/23 (eski marka adı yok), TEST-KARAY-12 logo CLS.
- **Riskler:** (1) değerlendirme bulguları: seviye 3 reveal boş bantı, hero tema görselleri 704 px (1920'de yumuşak): 1408 px kaynak gerekir, görseller `src/components/karay/*-images` ve `src/app/karay/_images` altında yenilenir, boyut bütçesi küçük kalmalı; (2) oyun alanı katalog içe aktarmadan palet tutmalı; (3) Lighthouse mobil: LCP hero başlığı metin, görsel `priority` yalnız bir tane.
- **Kabul:** 6 genişlikte taşma 0; AA; Lighthouse mobil (laboratuvar) performans ≥ 90, erişilebilirlik/en iyi uygulama/SEO ≥ 95; CLS ≤ 0,02; `karay-*` birim + E2E (`karay-site`, `karay-branding`, `surface-isolation`, `font-isolation`) yeşil; KARAY'da kiracı tema CSS'i yok (SURF-11).

### PR-3: Ofis paneli dashboard + kabuk (UI-08)

- **Dokunulan:** `globals.css` mevcut token **değerleri** (1.2) ve koyu blok; `src/app/admin/layout.tsx` (yazı tipi + tema betiği), `admin-shell.tsx`, `nav-config.ts` (yalnız stil), `admin/(panel)/page.tsx`, yeni bileşenler (3.2), `ui/{button,card,badge,skeleton,form-controls,dropdown-menu}.tsx` (görünüm), `panel/ui.tsx`.
- **Yeni testler:** AT-14 (koyu çiftler AA); `admin-theme.test.mjs` (data-theme yalnız admin kökünde, platform/karay'da yok, depolama anahtarı ayrı); dashboard'da "örnek" etiketi yalnız gerçekten örnek veride, sahte test verisi yok; `loading.tsx` kuralı: AT-08 gereği `(panel)` ve `(konsol)` köklerinde **loading.tsx eklenmez**; markalı iskelet yalnız Suspense içi bileşen olarak (sayfa içi), yönlendirme/notFound yapan sayfalara route-level loading yok.
- **Güncellenecek:** `admin-tokens.test.mjs` AT-02/AT-13 yalnız yeni değerlerle yeniden çalışır (test kodu değişmez, değerler uyarlanır; geçmezse **token düzeltilir**, test gevşetilmez); `surface-isolation.spec.ts` SURF-11 ve `font-isolation.spec.ts` yalnız panel için izinli aile adı (Manrope|Fraunces → Jakarta|DM|Geist Mono), tema kataloğu yazı tipi yasağı aynen; `admin-visual.spec.ts` AV-3 (başlık + kırıntı, tek "Yeni ilan", yan menü alt öğeleri kapalı) yapısal ve rol/metin korunur; `responsive.spec.ts`, `tenant-quality.spec.ts`, `office-brand.spec.ts` renk beklentileri varsa.
- **Değişmeyecek:** AT-10 korunan dizinler manifesti (iş mantığı/auth/yetki değişmez; yalnız görünüm), AT-09 toaster yerleşimi, AT-04/05/06/07/11/12, tüm RLS/yetki testleri (`tests/security`), `admin.spec.ts` işlev akışları (metin/rol seçicileri ile; etiketler korunur), SURF-06/09 (white-label: başka ofis adı sızmaz).
- **Riskler:** kiracı rengi bindirmesi (`themeCss`) D sabit tonlarıyla çakışması; `clip-path` odak halkası kırpması; panelde yoğun tablo okunaklığı (tablo `row-h-*` korunur); koyu temada kontrast; grafikte veri yoksa uydurma yok (cetvel yalnız gerçek seriden).
- **Kabul:** taşma 0 (6 genişlik, AV-4); AA hem açık hem koyu; klavye ile tüm kabuk; Lighthouse masaüstü/mobil panel (giriş sonrası, laboratuvar) erişilebilirlik ≥ 95; admin E2E yeşil.

### PR-4: Platform konsolu + kimlik doğrulama ekranları (UI-09)

- **Dokunulan:** `src/app/platform/layout.tsx` (yazı tipi), `platform/(konsol)/**` görünüm, `components/platform/*`, `panel/{auth-card,platform-auth-card,login-form,password-form,reset-request-form}.tsx`, `app/admin/{giris,sifre-yenile,sifremi-unuttum,davet,dogrulama,kurulum}` görünüm.
- **Yeni testler:** platform kökü D yazı tiplerini yükler, kiracı tema CSS'i yüklemez (SURF-11 genişletilir yalnız izin listesi); giriş sayfalarında logo oturumsuz yüklenir (KARAY-19).
- **Değişmeyecek:** `owner-separation`, `isolation`, `session`, `invitation`, `launch-lifecycle`, KARAY-17/18, MFA ve oturum testleri; form alan adları, `name`/`label` ve hata metinleri (E2E bunlara dayanır).
- **Riskler:** platform ve admin aynı `globals.css` değerlerini paylaşır; platform kapsamı `platformThemeCss` ile kendi `--background`/`--primary` değerlerini zorla yazar, çift kaynak tutarsızlığı için PR-3 ve PR-4 token değerleri tek tabloda (1.2) kalır.
- **Kabul:** taşma 0, AA, platform E2E yeşil, TEST-KARAY-01/06 (marka sızıntısı yok).

### PR-5: Kiracı ilan deneyimi, yalnız paylaşılan dokunuşlar (UI-06/07)

- **Kapsam:** yalnızca ofis sitesi ile ortak olan bileşenler (`ui/*` küçük görünüm iyileştirmeleri, `components/property/*`, `gallery/*`, `search/*`) ve yalnız **gerçekten ortak** olanlar; 18 tasarım ailesi, `theme-engine`, `site-factory` ve altın SHA fixture'ları **dokunulmaz**. Panelde yapılan `ui/*` değişiklikleri kiracı sitesinde de görünüyorsa `data-site-*` tema seçicileri yeniden yazılmaz (önce PR-3'te `ui/*` ayrımı: panel varyantı `data-surface` ile).
- **Risk:** `ui/button.tsx` vb. kiracı sitesinde de kullanılıyor; PR-3'te değişen stiller kiracı sitesini kaydırabilir. **Önlem:** PR-3'te kiracı sitesi kullanımları için görsel eşitlik kontrolü (SF/CL golden fixture + `design-families.spec.ts` + `pattern-bundle.spec.ts`); gerekirse panel yeni varyant (`variant="panel"`) alır.
- **Değişmeyecek:** tüm SF/SURF/CL, `design-catalog-*`, `site-factory*`, `office-site`, `visitor`, altın parmak izleri; 404/yönlendirme davranışı (UI-07).

## 5. Etkilenen testler özeti

| PR | Büyük olasılıkla etkilenen | Neden | Kesinlikle değişmeyen |
|---|---|---|---|
| 1 | `local-fonts.test.mjs` (FAMILIES) | yeni font aileleri | AT-*, karay-*, surface testleri |
| 2 | `karays-contrast.test.mjs`, `karay-motion-safety` izinli kare adları, KARAY-27 etiketi, KARAY-05/06 tema vitrini seçicileri, `karay-site` metin/rol seçicileri | koyu sahne varsayımı ve hareket adları yeni tasarımda farklı | honesty, layer-boundaries, reveal, rotor, design-gallery, legal, KARAY-20/23/31, SURF-02/05 |
| 3 | AT-02/AT-13 (değerler), SURF-11 + FONT-* (izinli ailelerin adı), `admin-visual` AV-3, `responsive.spec.ts`, kiracı-kalite ve `office-brand` renk beklentileri | token değerleri ve yazı tipi | AT-01/04-12, AT-10 manifest, `tests/security`, SURF-06/09, yetki testleri |
| 4 | SURF-11 platform izin listesi, giriş sayfası görsel beklentileri | font/arka plan | owner-separation, isolation, session, KARAY-17/18/19 |
| 5 | yalnız paylaşılan bileşen görsel testleri | ortak stil | 18 aile, golden SHA, tüm SF/CL/SURF |

Genel kural: güvenlik, dürüstlük ve izolasyon testleri (SURF, FONT, SF, CL, AT-10, karay-honesty, layer-boundaries, tests/security) **hiçbir PR'da** silinmez veya gevşetilmez; görsel beklenti değişiyorsa test yeni değerle aynı katılıkta yeniden yazılır ve PR açıklamasında gerekçesi yer alır.

## 6. Açık riskler ve kararlar için sahip girdisi

1. **Yazı tipi yolu:** "build'de indirme" repo kuralıyla (K-13) çelişir; plan depoya woff2 koymaktır. Onay gerekir.
2. **Panelde Manrope/Fraunces yerine Jakarta/DM** geçişi SURF-11'in izin listesini değiştirir (niyet korunur). Alternatif: panel yazı tipini değiştirmeden yalnız renk. Önerilen: geç.
3. `ui/*` bileşenleri kiracı sitelerinde de kullanılıyorsa PR-3'te kiracı görünümü kayabilir (PR-5 notu).
4. Hero tema görselleri için 1408 px kaynak ve karay görsel bütçesi.
5. Poppins'in kaldırılması `karay-branding`/logo testlerini etkilemez (logo görsel dosya), ama `local-fonts` kayıtları güncellenir.

## Ek (29.11.2026): PR-3 güncel plan — ofis paneli ofis renginde (`code-architect`)

Sahip kararı: "Ofisin renginde olsun." Özet (ayrıntı oturum kaydında; kod okunarak çıkarıldı, henüz uygulanmadı):

- **Bugün:** `admin/layout.tsx` (giriş sayfaları, host'tan kiracı) ve `admin/(panel)/layout.tsx` (`getOrgBrand`, kapsam
  `[data-org-theme=id], body:has([data-org-theme=id])`) `themeCss(buildTheme(primary, accent))` ile ofis rengini yazar. KARAYS rengi
  sızıntısı yok. Metin sızıntısı: `admin-shell.tsx` "KARAYS altyapısıyla çalışır", `onboarding-checklist.tsx` "KARAYS ekibi…" (sahip kararı).
  Bulgu: `--ring` doğrudan primary → açık ofis renklerinde (ör. #f2c230) odak halkası beyazda ~1,6:1 (WCAG 1.4.11 altı).
- **Türetim (yalnız ekleme):** `theme.ts` → `buildPanelTheme` + `panelThemeCss`; `buildTheme`/`themeCss` çıktısı bayt bayt aynı kalır
  (ofis siteleri, site-icon). Yeni tonlar: sidebarBg (≥ 8:1 beyazla), sidebarFg/Muted/ActiveBg/Indicator, canvasWash, topbarBg,
  primarySoftInk (bulgu: primaryInk yalnız beyazda garantili), ringOnLight/ringOnSidebar (≥ 3), chart1..5 (≥ 3), kpiBar; koyu varyant
  org CSS'inin kendisinden (`html[data-theme='dark'] [data-org-theme=…]`), çünkü org kapsamı globals koyu bloğunu ezer.
- **Paylaşılan ui/\*:** renk token ile gelir; şekil farkları `[data-surface='panel']` kapsamlı CSS ile (portallar için `<html>` üzerinde),
  bileşen dosyası değişmez → ofis sitesi golden/SF/CL testleri aynı kalmalı.
- **Yazı tipi:** admin kökü Jakarta/DM/Geist Mono (`ui2` dosyaları yeniden kullanılır); SURF-11 panel izin listesi güncellenir, katalog
  sızıntı yasağı aynen.
- **Koyu mod / hareket:** `data-theme` yalnız admin kökü (`ky:admin-theme`); hareket `ky:admin-motion` (level.ts imzası değişmez).
- **Yeni testler:** `panel-theme.test.mjs` (fuzz + #f2c230/#fff/#000/gri/geçersiz; tüm çiftler eşikte; yalnız #rrggbb; buildTheme
  regresyon kilidi), `admin-theme.test.mjs`, E2E: iki ofiste farklı sidebar rengi, panelde #004cfa yok.
- **Adımlar:** 1) theme.ts + test 2) globals varsayılanları + AT-13/14 3) html data-surface 4) yazı tipi + SURF-11 5) kabuk
  6) koyu mod 7) dashboard/grafik 8) görsel doğrulama + golden + E2E.

## Ek (30.11.2026): PR-5 uygulama listesi (`code-architect`, salt okuma)

Altınlar (`family-golden-compute.mjs`) yalnız catalog/theme-engine/patterns CSS ve site-config çıktısını mühürler; React bileşen
dosyaları (ui, property, gallery, search, forms, common) hash'e girmez. Kural: o dosyalara dokunulmaz, yeni CSS kuralı/token eklenmez.

Maddeler (sıra: düşük risk → orta → test):
1. Lead formu KVKK onay kutusu hatası `aria-describedby` ile bağlanır. 2. Sayfalama 44 px, Önceki/Sonraki erişilebilir ad.
5. İlan kartı/galeri `priority` yalnız ilk görünür görsellerde. 7. Boş/hata durumu başlık hiyerarşisi ve metin. 8. Bileşen içi
animasyonlarda `motion-reduce:`. 6. Filtre paneli sonuç duyurusu (aria-live), aralık grupları, mobil çekmece odağı. 4. Lightbox gizli
slaytlarda `inert`, küçük resim 44 px, azaltılmış hareket (`sizes` ve LCP önceliği değişmez). 3. Düğmeler dokunmatikte ≥ 44 px
(`pointer:coarse`). 9. Açık ofis renklerinde odak halkası (çift katman; theme-engine'e dokunmadan). 10. Ofis sitesinde "KARAYS"
metni olmadığını doğrulayan test.
Korunacak 404/yönlendirme testleri: visitor (bilinmeyen ilan 404, /admin yönlendirme), tenant-quality TQ-07, acceptance (çöp 404,
sitemap), office-site (konsol kapalı, 403, yetkisiz), office-seo, custom-domain. notFound/redirect/loading.tsx/proxy'ye dokunulmaz.
