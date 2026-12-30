# KARAY Web Sitesi Yönetimi (Site Kontrol Merkezi)

KARAY süper admin panelinin iki görevi vardır: **platform yönetimi** (organizasyonlar, planlar, kullanıcılar, kayıtlar) ve her kiracı için **web sitesi / tema oluşturucu**. İlan, müşteri, talep gibi operasyonel işler ofisin kendi panelindedir (`/admin`); KARAY bunları yönetmez.

## Yeni site oluşturma

**Web Siteleri › Yeni site oluştur** (`/platform/siteler/yeni`): site bilgileri → site tipi → tasarım ailesi → tasarım seçenekleri → gerçek önizleme → onay. Oluşturma: organizasyon + sahip hesabı, site taslakta (ziyaretçiye kapalı) yapılandırılır, logo yüklenir, ilk sürüm yayınlanır ve istenirse site hemen yayına alınır. Ayrıntı: `docs/MIMARI_KATMANLAR.md › Yeni Site Oluştur`.

**Tasarım kataloğu** (`/platform/siteler/tasarim-katalogu`): bütün aileler, global aç/kapat. **Site › Tema › Ofisin seçebileceği tasarımlar**: ofis yöneticisinin kendi panelindeki **Site tasarımı** (`/admin/tasarim`) sayfasında görebileceği aileler.

**Yeni tasarım aileleri (D7.3):** Luxury, Architectural ve Map First yalnızca renk değil, sayfaların düzenini (ana sayfa, arama, ilan listesi, ilan detayı, galeri, harita) değiştirir. Sihirbazda tema ayrıca seçilebilir (aile = yapı, tema = görünüm). Mevcut siteler ve ilk 6 aile değişmez. Ofislere yeni aileler, diğerleri gibi KARAY'ın izniyle açılır.

**Tasarım önizlemesi (D7.2):** ofis yöneticisi **Site tasarımı › Önizle** (`/admin/tasarim/onizleme`) ile izinli bir aileyi YAYINLAMADAN kendi sitesinin gerçek ilanları ve içerikleriyle görür: Ana sayfa, Arama / ilanlar ve İlan detayı; masaüstü ve telefon genişliğinde. Önizleme hiçbir şeyi yazmaz; yalnızca ofise izinli ve global açık aileler listelenir; başka ofisin verisi veya örnek/uydurma içerik gösterilmez (yayında ilan yoksa boş durum). KARAY'ın Yeni Site Oluştur sihirbazındaki önizleme de aynı üç sayfayı (örnek içerikle) gösterir.

**İlan sayfasında konum:** ili ve ilçesi olan her ilanda, bütün tasarımlarda vardır. Harita ve “Bu konum hakkında” birlikte durur: il, ilçe ve mahalle; haritanın neyi gösterdiği (Kesin konum, Yaklaşık konum, Yaklaşık: mahalle / ilçe merkezi / il merkezi); ilanda yazılıysa durağa mesafe, ulaşım, çevre ve manzara; ofisin bölge sayfası, ilçedeki ilanları ve Google Haritalar bağlantısı (yeni sekme). Boş bilgi için satır çıkmaz. Harita görüntüsü gelmezse bunu açıkça yazar; işaret ve bölge adı kalır.

**Sonuç haritası (Map First):** ekranda üst üste gelen ilanlar tek işarette toplanır (“3 ilan · 4,2 M ₺'den”). Basınca yakınlaşır; aynı noktadaysalar liste açılır. Para birimi ya da satılık / kiralık karışıksa ya da fiyatı yazılmamış ilan varsa yalnız sayı yazar.

## Ekranlar

`/platform/siteler` — tüm kiracı siteleri: durum, alan adı, tema, son yayın. Her satırda **Önizle**, **Yönet** ve ⋯ menüsü (Siteyi görüntüle, Site ayarları, Tema, Sayfalar, SEO, Alan adı, Gelişmiş, Yayından kaldır / bakım modu). Telefonda tablo yerine kart listesi.

`/platform/siteler/{id}` — Site Kontrol Merkezi. Başlıkta ad, durum, alan adı, sürüm ve **[Siteyi gör] [Önizle] [Değişiklikleri yayınla]**. Sekmeler:

| Sekme | İçerik | Kayıt |
| --- | --- | --- |
| Genel | Taslak özeti, yayın bilgisi, site durumu (Yayında / Bakım / Yayında değil) | Durum anında |
| Marka | Logo, mobil logo, site simgesi, paylaşım ve ana sayfa görseli; ad, kısa ad, unvan, slogan, açıklama, iletişim, harita bağlantısı, sosyal hesaplar, ana/vurgu rengi | Taslak (yayınlanınca ofis ayarlarına uygulanır; "Taslakta" işaretli alanlar yayınlanmamıştır) |
| Tema | 15 tema galerisi (Klasik, Marble, Atlas, Prestij, Kent, Yalın, Rezidans, Doğa, Dergi, Grafit, Deniz, Plaza, Tarla, Miras, Gece); her kartta küçük önizleme, **Önizle** ile tam örnek sayfa (header, hero/arama, ilan kartı, ilan detayı, CTA, footer). İsteğe bağlı "temanın önerilen paletini de uygula". Gelişmiş: kart, düğme, footer, hero bileşen stilleri | Taslak |
| Renkler | Ofis marka renkleri / 18 hazır palet (`src/theme-engine/palettes.ts`) / özel renkler (11 tasarım belirteci), koyu palet (bayrakla) | Taslak |
| Tipografi | Sınırlı yazı tipi listesi, başlık kalınlığı, ölçek | Taslak |
| Header | Marka alanı (otomatik / yalnızca logo / logo + ad / yalnızca ad, slogan), masaüstü (görünüm, yükseklik, yapışkan, telefon/WhatsApp/favori, çağrı düğmesi) ve mobil ayrı; canlı önizlemeli | Taslak |
| Ana Sayfa | Bölümleri aç/kapa, sırala (↑/↓ düğmeleri — telefonda da çalışır), metin ve düğme; metin bölümü ekle | Taslak |
| Sayfalar | Hakkımızda, Hizmetler, İletişim, Değerleme, Blog, Bölgeler: yayında/gizli, başlık, SEO ve paylaşım (OG) alanları | Taslak |
| Menü | Öğe ekle/sil/gizle/sırala, site içi sayfa veya dış bağlantı, açılır alt öğeler | Taslak |
| Footer | Sütunlar ve bağlantılar, açıklama, telif, iletişim/saat/sosyal göster-gizle | Taslak |
| SEO | Site başlığı, açıklama, dizine ekleme, yapılandırılmış veri türü (RealEstateAgent), fiyat aralığı; arama sonucu önizlemesi | Taslak |
| Domain | Alan adı ekle/kaldır, DNS kayıtları, bağlama adımları | Anında |
| Özellikler | CRM, analitik, PDF, özel alan adı, blog, değerleme, WhatsApp, favoriler, gelişmiş SEO, koyu görünüm: plan varsayılanı / açık / kapalı | Anında |
| Geçmiş | Yayın sürümleri (geri yükleme) ve site işlem kaydı | — |

Sayfa adresleri (slug) sabittir: SEO ve paylaşılmış bağlantılar bozulmasın diye değiştirilemez. Yasal sayfalar (KVKK vb.) her zaman yayındadır.

## Canlı mı, taslak mı?

Kontrol Merkezi'nin üstünde iki durum kartı vardır: **Canlı site** (yayındaki sürüm, son yayın zamanı) ve **Taslak** (yayınlanmamış değişiklik varsa hangi bölümlerde olduğu). Yayınlanmamış değişikliği olan sekmede turuncu nokta görünür. Kaydedilmemiş form varken kaydetme çubuğu turuncuya döner; sekme değiştirmek, yayınlamak veya sayfayı kapatmak onay ister.

## Taslak → Önizleme → Yayın

1. Görünüm sekmelerinde **Taslağa kaydet** yalnızca taslağı değiştirir; canlı site aynı kalır.
2. **Önizle** yeni sekmede kiracının kendi alan adında taslağı gösterir (üstte "ÖNİZLEME" şeridi, arama motorlarına kapalı). Bağlantı imzalıdır (HMAC), 1 saat geçerlidir ve yalnızca o siteye aittir; önizleme çerezi yalnızca açan tarayıcıdadır.
3. **Değişiklikleri yayınla** (isteğe bağlı sürüm notuyla) taslağı canlıya alır ve yeni sürüm oluşturur; önbellek etiketle anında yenilenir.
4. **Geçmiş › Geri yükle**, eski bir sürümü yeni sürüm olarak yayınlar (geçmiş silinmez). **Taslağı geri al**, yayınlanmamış değişiklikleri siler.

## Mimari

- **Tek yapılandırma belgesi:** `site_configs.draft` / `published` (jsonb). Şema `src/site-config/schema.ts` (zod); bozuk veya eski bir bölüm yalnızca o bölümün varsayılanına düşer, site asla kırılmaz. Kayıt yoksa bugünkü görünüm kullanılır.
- **Tasarım aileleri (Site Factory):** Tema sekmesinin üstünde. Bir aile tema, renk sistemi, tipografi, hero/header/kart/footer düzenleri, hareket dili ve ana sayfa kompozisyonunu birlikte taslağa yazar (`applyDesignFamily` → `compileDesign`). Ana sayfa bölümlerinin özel metinleri, metin bölümleri, menü, header içeriği, footer, sayfalar, SEO ve marka korunur. Yayın ve geri alma mevcut akışla yapılır. Bileşen stilleri tek tek de değiştirilebilir (Tema › Bileşen stilleri).
- **Tema kaydı (registry):** `src/theme-engine/themes.ts`. Tema yalnızca sunumdur (yazı tipi, köşe, kart, hero ve header biçimi); veri, URL ve SEO değişmez. Yeni tema: `THEME_IDS`'e kimlik + `THEMES`'e tanım + gerekirse `src/theme-engine/css/themes.css`'te `[data-site-theme='…']` kuralları. Kodda tema adına göre dallanma yoktur; tema seçimi veridir (`site_configs` → `theme`). Tema listesi `src/theme-engine/ids.ts` içindedir.
- **Marka taslağı:** `site_configs.draft.brand` yalnızca değişen alanları tutar (beyaz liste: `site_brand_columns()`). Önizlemede kiracı ayarlarının üzerine bindirilir (`withPreviewBrand`, sayfa gövdeleri dahil). Yayında `site_apply_brand` ile `organization_settings`'e uygulanır ve sürüm kaydına tam anlık görüntü yazılır; geri alma bu anlık görüntüyü geri uygular. Herkese açık site marka bilgisini bugünkü gibi önbellekli ayar kaydından okur (ek sorgu yok). Ofisin kendi panelindeki (Marka ve Görünüm) değişiklikler anında geçerlidir.
- **Bileşen stilleri:** `style` bölümü (kart, düğme, footer, hero) temanın varsayılanını ezer (`resolveStyle`). Sitede `data-site-card`, `data-site-button`, `data-site-footer` öznitelikleriyle uygulanır; renkler yine tokenlardan gelir (footer açık/marka zemininde tokenlar footer içinde yeniden tanımlanır, sabit beyaz renk yoktur).
- **Logo:** yükleme sırasında piksel boyutu dosya adına yazılır (`logo-…-1200x480.png`); logo sayfada gerçek en-boy oranıyla (CSS aspect-ratio) önceden yer ayırır: kırpılmaz, bozulmaz, sayfa kaymaz (CLS). Koyu footer'da logo açık bir plaka üzerinde gösterilir.
- **Canlı önizleme:** `LivePreview` (`src/theme-engine/preview`) gerçek sitenin tema çalışma zamanını (`applyTheme`) ve aynı tema CSS'ini kullanır; işaretlemesi temsilîdir (teknik borç, `docs/MIMARI_KATMANLAR.md`); tema galerisinde "örnek düzen" olarak belirtilir: header (logo/ad), hero + arama, ilan kartları, çağrı bandı, footer.
- **Tasarım belirteçleri:** `src/theme-engine/tokens.ts` (`applyTheme()`, `src/theme-engine/runtime.ts`) yapılandırmayı CSS değişkenlerine çevirir (`html:root`'a tek `<style>`); bileşenlerde sabit renk yoktur. Okunabilirlik için kontrast otomatik düzeltilir. Hazır paletler `palettes.ts`.
- **Yazı tipleri (FONT-ISOLATION):** her site yalnızca kendi başlık/gövde yazı tipinin paketini alır — `src/theme-engine/typography/font-css.ts` seçili paketlerin `@font-face` bildirimlerini satır içi yazar ve yalnızca o dosyaları önceden yükler (`display: optional`, yedek yazı tipi metrikleri ile düzen kayması yok). Dosyalar `public/fonts/site/<kimlik>/` altındadır ve `node scripts/fonts/build-site-fonts.mjs` ile next/font'un kendi fonksiyonlarından üretilir (`typography/packages.generated.ts`). Katalog kiracı runtime'ına girmez; tema önizlemesi (KARAY yüzeyleri) yalnızca önizlenen ailenin `preview.css` dosyasını `<link>` ile yükler. Test: `tests/e2e/font-isolation.spec.ts`, `tests/unit/font-packages.test.mjs`.
- **Okuma yolu (performans):** yayındaki yapılandırma, kiracı yüklemesiyle **aynı önbellekli çağrıda** (`public_site_config`) gelir; ziyaretçi başına ek sorgu yoktur. Taslak yalnızca önizleme açıkken okunur.
- **Yazma yolu:** sunucu eylemleri (`src/app/actions/site-builder.ts`) → `requireSuperAdmin()` → veritabanı fonksiyonu (`site_*`, içeride `assert_super_admin()`) → denetim kaydı → önbellek etiketi yenileme.

## Güvenlik ve kiracı yalıtımı

- `site_configs`: okuma yalnızca kendi ofisinin üyelerine ve süper admine (RLS); **hiçbir rol doğrudan yazamaz** — yazma yalnızca süper admin fonksiyonlarıyla. `site_config_revisions` yalnızca süper admine açık.
- Anonim ziyaretçi yalnızca `public_site_config` ile **yayındaki** sürümü, **aktif** ofis için okuyabilir; taslak hiçbir zaman herkese açık değildir.
- Hedef kiracı kimliği süper admin tarafından seçilir; kiracı kullanıcıları `/platform/siteler/*` adreslerinde 404 alır, `site_*` fonksiyonları ve `/api/platform/branding` onlara kapalıdır (403).
- `site_save_draft` yalnızca bilinen bölümleri kabul eder; değerler uygulamada zod ile doğrulanır. Bağlantılar yalnızca site içi yol (`/…`) veya `https://`.
- Logo yükleme: PNG/JPG/WEBP ve **güvenli SVG** (betik, olay özniteliği, dış kaynak, `foreignObject` vb. reddedilir; SVG yükleyenin tarayıcısında PNG'ye çevrilir, sunucu yalnız piksel görsel alır). Dosya yolu kullanıcı girdisi içermez.
- Özellik bayrakları `org_plan` üzerinden sunucu tarafında uygulanır (ör. CRM kapalıysa ofis panelinde CRM sayfaları kapanır); site bayrakları sayfaları 404'e çevirir, menü/site haritasından çıkarır.

## Bakım modu

Site durumu **Bakım** veya **Yayında değil** iken ziyaretçi kısa bir bilgi sayfası görür (iletişim bilgileriyle; `noindex`), site haritası boş döner. Ofis paneli (`/admin`) ve KARAY paneli çalışmaya devam eder. Önizleme bakımdayken de çalışır. Bu durumda ofisin ilanı, yazısı ve sayfa metni sayfa kaynağında, sayfa geçişi verisinde, paylaşım görselinde ve sunum bağlantısında da gönderilmez; yeni site sayfası `openSiteTenant` ile başlar (`src/site-config/load.ts`). Bu durumda ziyaretçi formları ve görüntülenme sayacı kayıt oluşturmaz (imzalı önizleme hariç); `site_closed_guard` paketi uygulanınca herkese açık ayar yanıtı da yalnız bu sayfadaki alanlara iner. Site formlarında bağlantı başına sınıra ek olarak ofis başına saatte 60 gönderim sınırı vardır; dolunca ziyaretçi telefona yönlenir.

## Denetim kaydı

`site.draft_saved` (marka için değişen alan adlarıyla), `site.published`, `site.rolled_back`, `site.draft_discarded`, `site.status_changed`, `site.features_changed`, `site.brand_updated`, `site.branding_uploaded` ve alan adı işlemleri. KARAY'da Geçmiş sekmesinde; ofisin kendi panelinde Güvenlik › "Web sitesi" filtresinde (şeffaflık: ofis, sitesinde kimin neyi değiştirdiğini görür) görünür.

## Veritabanı

`supabase/migrations/20260930000002_site_builder.sql` ve `20261001000001_site_brand_publish.sql` (tekrar çalıştırılabilir, veri silmez, geri dönüş SQL'i dosya sonlarında). Canlıya uygulama: docs/PRODUCTION_MIGRATION.md. Son kontrol `postflight_v2.sql` #16–17.

## Testler

- `tests/e2e/site-builder.spec.ts` › TEST-SITE-01…12 (geçici kiracı ve test alan adı; Elvankent'e dokunmaz).
- `tests/e2e/karay-branding.spec.ts` › TEST-KARAY-01…15 (KARAY ↔ Elvankent ↔ Kiracı B ayrımı, marka taslak/önizleme/yayın/geri alma, CLS, 320/360 px header, mobil menü).
- `tests/security/rls.test.mjs` › "Web sitesi yapılandırması (site_configs) ve oturum bağlamı".


## Tasarım kataloğu (Faz 1: 18 aile, 15 tema)

- 18 tasarım ailesi: ilk 9 aile donmuş veridir (derlenmiş çıktısı `tests/unit/fixtures/family-golden.json` ile mühürlüdür); 10–18. aileler
  (Deniz Kıyısı, Proje Lansman, Plaza Ofis, Arsa & Tarla, Kurumsal Zincir, Butik Ofis, Kiralık Merkezi, Miras Konak, Gece Premium) sona eklenir.
- 15 tema (yeni: `deniz`, `plaza`, `tarla`, `miras`, `gece`; kimlikler yalnızca küçük harf) ve 8 yeni palet (`palettes.test.mjs` AA kontrastını doğrular).
- Segment, etiket ve "kime uygun" bilgisi `src/site-factory/catalog-meta.ts` içindedir (aile dosyalarında değil).
- Aile seçicisi (Tema sekmesi): segment çipleri, arama, sıralama, koyu tema anahtarı, `?segment=` ile paylaşılabilir adres, büyük önizleme.
- Koyu paletli aile (Gece Premium) koyu görünüm (`dark_mode`) kapalı ofislerde listelenmez.
