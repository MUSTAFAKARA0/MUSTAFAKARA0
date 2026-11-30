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
