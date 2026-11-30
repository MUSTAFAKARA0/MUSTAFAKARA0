# KARAYS 2.0 · UI-10 Brand Studio — değerlendirme ve plan (30.11.2026)

> `architect` ajanı, salt okuma (kod çalıştırılmadı). Uygulama yapılmadı. Aşama B maddeleri **sahip onayı** gerektirir.

## Bugün

- Akış: taslak `site_configs.draft.brand` → önizleme → `publishDraft` (`site_apply_brand` → `organization_settings`); geçmiş/geri alma
  `site_config_revisions` + `rollbackToVersion`; tasarım kilidi uygulama + veritabanı tetikleyicisinde.
- Ekranlar: Marka ve Görünüm (`/admin/sirket`, `company-form.tsx`), Site yönetimi › Genel (`brand-form.tsx`), Site yönetimi › Tasarım
  (aile seçici + `LivePreview`, gerçek tema motoru), Ayarlar › Ana sayfa.
- Güçlü: tek taslak/yayın/geçmiş, gerçek tema motoruyla önizleme, panel/giriş tonları her renkte AA (`panel-theme.ts`).

## Sorunlar

1. Logo, favicon, renkler iki yerde; ana sayfa görseli üç yerde; "Şirket Ayarları" / "Marka ve Görünüm" adları tutarsız.
2. Mobil logo/kısa ad yalnız Site'de; hizmet bölgesi/saatler yalnız Şirket'te.
3. SVG açıklaması iki sayfada çelişiyor.
4. Kontrast göstergesi yanıltıcı (düzeltilmiş renk üzerinden ölçüyor; vurgu, panel ve giriş tonları yok).
5. Panel ve giriş ekranı yayından önce önizlenemiyor.
6. Yazı tipi ve palet formları yalnız KARAYS konsolunda (sunucu ofis için de kabul ediyor) — **ürün kararı**.
7. Renk değişikliğinin site önizlemesi Genel sekmesinde yok.

## Güvenlik

Renkler: Zod hex + DB CHECK + `safeColor` + `panelThemeDeclarations` + UUID doğrulaması; testler panel-theme, auth-theme, palettes,
site-factory. SVG: yasaklı kalıp listesi, 1 MB sınırı, çıktı her zaman PNG. Kiracı: kimlik oturumdan, RLS okuma, yazma yalnız RPC +
beyaz liste. **Boşluk:** `assertSafeSvg` için birim test yok (onload, foreignObject, dış xlink:href, ENTITY, @import, url(http)).
Studio önizlemesi CSS'i string birleştirmeyle değil React `style` nesnesiyle verilmeli.

## Hedef

`/admin/marka`: solda logo seti, renkler/palet, yazı tipi (izinli aileler), aile/tema (kilide uyar); sağda Site / Panel / Giriş
önizlemesi yan yana (dar ekranda sekme); altında canlı AA tablosu (ham oran, düzeltilmiş oran, "otomatik ayarlandı"); üstte taslak
durumu, Önizle, Yayınla, Taslağı at, son sürümler ve Geri yükle.

## Aşamalar

**A — yalnız arayüz, şema değişikliği yok**
- A1 `contrast-report.ts` + test (theme/panel-theme çıktısı bayt bayt aynı).
- A2 `surface-preview.tsx` (Site/Panel/Giriş; `style` nesnesi) + E2E (yayına kadar panel rengi değişmez, başka ofis verisi yok).
- A3 `/admin/marka` sayfası; mevcut formlar ve aksiyonlar yeniden kullanılır; tekrarlar Studio'ya bağlanır. Yazı tipi/palet ofise açılırsa
  önce sahip kararı.
- A4 SVG güvenlik birim testleri.

**B — şema/veri değişikliği, sahip onayı gerekir**
- B1 koyu zemin logosu (`logo_dark_url`), B2 panel rengini siteden ayırma (mevcut "panel ofis renginde" kararıyla çelişir),
  B3 sürüm farkı + yayın notu, B4 kalıcı önizleme bağlantısı / zamanlanmış yayın.

## Öneri

Önce A1 + A4 (risksiz, güvenlik boşluğunu kapatır, göstergeyi düzeltir), sonra A2, en son A3 (ürün kararından sonra).

## Sahip kararı (30.11.2026)

> "Ofisler kendi panellerinden sürekli değiştirme yapamayacak. İlk kurulum için link gidecek, paletler seçilecek, sonra kapanacak,
> hep öyle kalacak."

- Brand Studio sürekli açık bir panel ekranı **değildir**; **ilk kurulumda tek seferlik** bir akıştır: ofise kurulum bağlantısı gider,
  ofis tasarım ailesi/paleti (ve yazı tipi) seçer, onaylayınca akış kapanır ve tasarım kilitlenir.
- Kilitlendikten sonra ofis panelinden tasarım/palet değiştirilemez (mevcut tasarım kilidi: `assertDesignUnlocked`,
  `isLockedDesignChange` + veritabanı tetikleyicisi). Değişiklik gerekiyorsa yalnız KARAYS (platform konsolu) yeniden açar.
- Bu karar Aşama A3'ü (sürekli açık `/admin/marka`) değiştirir: A3 → "kurulum bağlantısı akışı". A1 (kontrast raporu) ve A4 (SVG testleri)
  aynen geçerli.

## Tek seferlik seçim: mevcut durum ve uygulama planı (`architect`, salt okuma, 30.11.2026)

**Bugün:** Kilit kuralı `src/modules/onboarding/setup-state.ts` (`designLocked` = kurulum tamam + origin onboarding); kapsam yalnız
tema ve aile (`LOCKED_DESIGN_KEYS`). **Renkler, palet, yazı tipi ve marka renkleri kilitli değil** (sahip kararıyla çelişir).
Kilidi `org_setup_complete` koyar, `platform_reopen_org_setup` (yalnız süper yönetici, denetim kaydıyla) açar; konsolda
`organizasyonlar/[id]` → kurulum kartı. Veritabanı tetikleyicisi `site_configs_design_lock` bekleyen I dosyasında
(`supabase/pending/20261108000005_org_setup.sql`) — **canlıda değil**.

**Bağlantı:** yeni anonim token yerine mevcut **sahip davet e-postası** (256 bit, özeti saklanır, 72 sa, tek kullanım) + ilk girişte
zorunlu `/admin/kurulum` sihirbazı (tamamlanınca kapanır). Konsoldaki "yeniden aç" sahibi bir sonraki girişte tasarım adımına götürür.

**Plan:**
1. Sahip kararları (aşağıda). 2. `setup-state.ts` kilit kapsamı: palet (`colors`), yazı tipi (`typography`), marka renkleri + birim
testler. 3. Sunucu aksiyonları kilitliyken renk/palet/yazı tipini reddeder (eski/kilitsiz ofisler etkilenmez). 4. Bekleyen I dosyasındaki
tetikleyici + runbook + güvenlik testleri (**şema değişikliği — sahip onayı**; canlıya biz uygulamayız). 5. Sihirbaza "Palet" adımı
(aileye uygun paletler, site + panel + giriş önizlemesi). 6. Panelde renk alanları kilitten sonra salt okunur, "KARAYS ile iletişime
geçin". 7. Konsol "yeniden aç" metni.
Güncellenecek testler: pilot-onboarding PO-3/5/7, org-setup (birim + güvenlik), protected-surface; kilitsiz ofislerde renk düzenleme
gerileme testleri (office-site, office-brand, site-builder, site-factory).

**Sahibe sorular:** (a) Kilit kapsamı palet + yazı tipi + ana/vurgu rengi mi? (b) Logo ve ofis adı kilitten sonra serbest kalsın mı
(öneri: serbest)? (c) Panel/giriş rengi kurulumda seçilen paletin ana renginden mi gelsin? (d) Bekleyen I migration dosyasındaki
tetikleyicinin genişletilmesine onay.

## Sahip yetkisiyle verilen kararlar (30.11.2026)

Sahip: "Ne yapılması gerekiyorsa en uygununu yap, bütün hesaplamaları yapıp." → Önerilen seçenekler uygulanır:
- (a) Kilit kapsamı: tema/aile + **palet (`colors`) + yazı tipi (`typography`) + ana/vurgu marka rengi**. Gerekçe: sahip "paletler seçilecek,
  sonra kapanacak, hep öyle kalacak" dedi; renk kilitlenmezse palet seçimi anlamsızlaşır.
- (b) **Logo, favicon, ofis adı, slogan, iletişim, metinler, menü, SEO serbest** kalır. Gerekçe: bunlar tasarım değil içerik; ofisin
  günlük işi (telefon, adres değişikliği) KARAYS'a bağımlı olmamalı.
- (c) Kurulumda seçilen paletin ana/vurgu rengi **marka rengi olarak da yazılır** (site, panel ve giriş ekranı aynı renk kaynağından).
  Gerekçe: tek kaynak; panel ve giriş tonları `panel-theme.ts` ile her renkte AA garantili.
- (d) Bekleyen I migration dosyası (`supabase/pending/20261108000005_org_setup.sql`, canlıda değil) ve runbook'u güncellenir.
  **Canlıya uygulama yine ayrı sahip onayıdır**; biz uygulamayız.
