# Üçüncü taraf varlıklar ve lisanslar

Bu belge, depoda bulunan ve KARAYS'ın kendi kodu olmayan varlıkları (yazı tipleri, ikonlar, ikili kütüphaneler) ve kaynağı kodla kanıtlanabilen görselleri listeler. Hukuki değerlendirme değildir; lisans yükümlülüklerinin yorumu için hukuk danışmanına başvurulmalıdır.

## 1. Yazı tipleri — SIL Open Font License 1.1

Lisans metinleri: `assets/fonts/OFL-<Aile>.txt`. Site yazı tiplerinde lisans ayrıca yazı tipinin yanında dağıtılır: `public/fonts/site/<aile>/OFL.txt`. Metinlerin kaynağı: `github.com/google/fonts` › `ofl/<aile>/OFL.txt`. `tests/unit/font-licenses.test.mjs` her ailenin lisansını denetler; `scripts/fonts/build-site-fonts.mjs` lisansı olmayan aileyi paketlemez.

| Aile | Kullanım | Telif bildirimi |
|---|---|---|
| Manrope | panel, site, KARAYS | The Manrope Project Authors |
| Fraunces | site | The Fraunces Project Authors |
| Inter | panel, site, KARAYS | The Inter Project Authors |
| Playfair Display | site | The Playfair Display Project Authors — ayrılmış ad "Playfair Display" |
| DM Sans | site | The DM Sans Project Authors |
| Lora | site | The Lora Project Authors — ayrılmış ad "Lora" |
| Cormorant Garamond | site | the Cormorant Project Authors |
| Space Grotesk | site | The Space Grotesk Project Authors |
| Outfit | site | The Outfit Project Authors |
| Newsreader | site | The Newsreader Project Authors |
| Poppins | KARAYS | The Poppins Project Authors |
| Geist Mono | KARAYS | The Geist Project Authors |
| DM Serif Display | paylaşım görseli üretimi | Adobe (Source), Google LLC |

OFL'nin özeti: ticari kullanım, gömme ve yeniden dağıtım serbesttir; lisans ve telif bildirimi yazı tipiyle birlikte dağıtılır; yazı tipi tek başına satılamaz; değiştirilmiş sürümde ayrılmış ad kullanılamaz. KARAYS yazı tiplerini değiştirmez (yalnız alt küme ve woff2 paketleme).

## 2. İkonlar
`lucide-react` — ISC.

## 3. sharp / libvips (LGPL-3.0-or-later)
- `sharp` ve `@img/sharp-linux-x64`: Apache-2.0.
- `@img/sharp-libvips-linux-x64`: LGPL-3.0-or-later (libvips ve bağımlılıkları; sürümler paketin `versions.json` dosyasında). Kaynak: `github.com/lovell/sharp-libvips`.
- KARAYS kütüphaneyi değiştirmeden, ayrı paylaşılan kütüphane olarak (dinamik bağlantı) ve yalnız sunucuda kullanır. Yazılım hizmet olarak sunulduğu sürece ikili müşteriye dağıtılmaz. Kurulum paketi olarak dağıtılırsa LGPL metni, telif bildirimleri ve kaynak bağlantısı pakete eklenmelidir. Metinler pakette yoktur; resmî kaynak: https://www.gnu.org/licenses/lgpl-3.0.txt ve https://www.gnu.org/licenses/gpl-3.0.txt (LGPL-3.0 metni GPL-3.0'a gönderme yaptığı için ikisi birlikte verilir).

## 4. Lisans alanı boş paket
`combine-errors@3.0.3` (`tus-js-client` üzerinden): `package.json` içinde lisans alanı ve pakette lisans dosyası yok; paketin `Readme.md` dosyasında "License: MIT" yazıyor. Telif satırı pakette ve resmî deposunda **bulunamadı**.

## 4a. Next.js içindeki derlenmiş parçalar
`next` paketi başka yazılımların derlenmiş kopyalarını taşır (`node_modules/next/dist/compiled`). Bu sürümde (16.5.3) 130 lisans dosyası aynı klasörlerdedir; 23 parçada ayrı lisans dosyası yoktur, lisans adı varsa kendi `package.json` dosyasındadır. Kaynak kod `node_modules` olmadan verildiğinde bunlar pakete girmez; derlenmiş kurulum paketi verilirse metinleri de eklenmelidir.

Next.js 16.5 ile isteğe bağlı görsel işleme paketi de kurulur: `@next/safe-image-optimization` ve 11 platform paketi (0.0.5, hepsi MIT). KARAYS bu kipi açmaz (`experimental.imgOptSafeMode` varsayılan kapalı); görselleri `sharp` işler. Platform paketindeki derlenmiş dosyanın bileşen lisansları kendi `THIRD-PARTY-NOTICES.txt` dosyasındadır: çoğu MIT, Zlib ve BSD; ayrıca MPL-2.0 (`avif-parse`), IJG (`mozjpeg`), Unicode-3.0, 0BSD ve CC0-1.0. Derlenmiş kurulum paketi verilirse bu metinler de eklenmelidir.

## 4b. GSAP (animasyon kütüphanesi)
- Paketler: `gsap` ve `@gsap/react` (sürümler `package.json` ve `package-lock.json` içinde). Kullanım: kaydırmaya bağlı sahneler; yalnız istemcide (bkz. `docs/ui2/KARAYS_DESIGN_SYSTEM.md`).
- Lisans: paketlerin kendi lisans bildirimine göre GreenSock "Standard 'no charge'" lisansı (https://gsap.com/standard-license).
- Depodaki önlem: `scripts/gsap-telif-bildirimi.ts` ve `next.config.ts` kancası, derleme çıktısında telif/lisans başlıklarını korur; `tests/build/gsap-telif-ciktisi.test.mjs` bunu denetler (`npm run test:build`).
- Lisans koşulları için yukarıdaki resmî sayfa esastır; bu belge hukuki sonuç bildirmez.

## 5. Görseller ve medya (kaynağı depodaki kodla gösterilebilenler)
| Varlık | Konum | Kaynak |
|---|---|---|
| Demo ilan görselleri (13 sahne, 65 dosya) | `public/demo` | `scripts/generate-assets.mjs` kodla çizer; betik aynı dosyaları bayt bayt yeniden üretir |
| karays.com örnek görselleri | `src/app/karay/_images/ornek` | demo görsellerinin kopyası |
| Tasarım ailesi ve panel ekran görüntüleri | `src/app/karay/_images` | ürünün kendi ekran görüntüleri |
| Tanıtım videosu (v2; MP4, kapak, altyazı) | `public/brand/karays/video` | dosyalar ürün sahibinden hazır geldi; ekranlar uygulamanın yerel gösterim ofisinden, kişi ve ilan verileri kurgusaldır. İçindeki varlıklar aşağıdaki tablolarda |

Tanıtım videosunun (v2) içindeki varlıklar (kaynak: ürün sahibinin 23.12.2026 tarihli lisans listesi):

| Varlık | Kaynak | Ticari kullanım izni |
|---|---|---|
| Türkçe seslendirme | ElevenLabs Starter planı (`eleven_v4`), 23.12.2026 | Var: ücretli planda üretilen içerik ticari kullanılabilir ([ElevenLabs açıklaması](https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform)) |
| Arka plan müziği (sözsüz) | ElevenLabs Starter planı (`eleven_music_v2_5`), 23.12.2026 | Var; film, TV, radyo, stüdyo oyunları ve müzik yayın platformları hariç ([Music Terms](https://elevenlabs.io/music-terms)) |
| Ses efekti | Yok | — |
| Manrope yazı tipi | [Google Fonts](https://fonts.google.com/specimen/Manrope) | Var: SIL Open Font License 1.1 |
| Örnek ilanlardaki iç mekân fotoğrafları (29 adet) | Unsplash, 23.12.2026'da indirildi; bağlantılar aşağıda | Var: [Unsplash Lisansı](https://unsplash.com/license); atıf zorunlu değildir |

| Fotoğrafçı | Unsplash bağlantıları |
|---|---|
| Point3D Commercial Imaging Ltd. (@3dottawa) | [Cu2xZLKgn10](https://unsplash.com/photos/Cu2xZLKgn10) · [nQlVMCHPysY](https://unsplash.com/photos/nQlVMCHPysY) · [6GruB-1L9kE](https://unsplash.com/photos/6GruB-1L9kE) · [hfXcKWPGxQs](https://unsplash.com/photos/hfXcKWPGxQs) |
| Zac Gudakov (@zacgudakov) | [-TiONiwniJs](https://unsplash.com/photos/-TiONiwniJs) · [pJClFZuRc3c](https://unsplash.com/photos/pJClFZuRc3c) · [Xl4irfaAg5M](https://unsplash.com/photos/Xl4irfaAg5M) · [mIF41cC_H3Q](https://unsplash.com/photos/mIF41cC_H3Q) |
| Francesca Tosolini (@fromitaly) | [tHkJAMcO3QE](https://unsplash.com/photos/tHkJAMcO3QE) · [qnSTxcs0EEs](https://unsplash.com/photos/qnSTxcs0EEs) |
| aes (@aislinns) | [fhJY7RqBPK8](https://unsplash.com/photos/fhJY7RqBPK8) · [LTMPLbMfs08](https://unsplash.com/photos/LTMPLbMfs08) · [reuIAvaxUMk](https://unsplash.com/photos/reuIAvaxUMk) |
| Lotus Design N Print (@lotusdnp) | [wRzBarqn3hs](https://unsplash.com/photos/wRzBarqn3hs) · [Alp8v3dpGh0](https://unsplash.com/photos/Alp8v3dpGh0) · [SkRGMIbmhzA](https://unsplash.com/photos/SkRGMIbmhzA) |
| Nubelson Fernandes (@nublson) | [0h1fzWOzMQU](https://unsplash.com/photos/0h1fzWOzMQU) · [BF1TnemCU0A](https://unsplash.com/photos/BF1TnemCU0A) |
| Danilo Rios (@danrop) | [AgK_XAqSbfk](https://unsplash.com/photos/AgK_XAqSbfk) |
| Huy Nguyen (@huynguyen_pch) | [QGxBeUDkeWk](https://unsplash.com/photos/QGxBeUDkeWk) |
| Collov Home Design (@collovhome) | [SrioT6tdWII](https://unsplash.com/photos/SrioT6tdWII) |
| Bozica Uglesic (@bozica24) | [7MGj75YLNTw](https://unsplash.com/photos/7MGj75YLNTw) |
| Parth Savani (@iparthsavani) | [OhezdWyzXTI](https://unsplash.com/photos/OhezdWyzXTI) |
| Aalo Lens (@aalolens) | [ugIfsN9l_q4](https://unsplash.com/photos/ugIfsN9l_q4) · [otrBpvmVmNk](https://unsplash.com/photos/otrBpvmVmNk) |
| Med Badr Chemmaoui (@medbadrc) | [xtDpXi_a-YQ](https://unsplash.com/photos/xtDpXi_a-YQ) |
| Bohdan Stocek (@bohdans) | [J_pSdNTqncI](https://unsplash.com/photos/J_pSdNTqncI) |
| Craig Lovelidge (@craigology) | [afFpd6TaLhU](https://unsplash.com/photos/afFpd6TaLhU) |
| Brian Wangenheim (@brianwangenheim) | [ohLMHYT25Y0](https://unsplash.com/photos/ohLMHYT25Y0) |

`scripts/media/karays-tanitim-muzik.py` önceki (59 sn) videonun müziğini üretir; v2'de kullanılmaz.

Yeniden üretilebilirlik teknik bir kanıttır; tek başına hukuki mülkiyet kanıtı değildir.

## 6. KARAYS marka varlıkları
Logo ailesi, amblem, maskot, uygulama ikonları ve paylaşım görseli: `public/brand/karays`, `public/karay`, `src/platform/branding/assets`. Kaynak ve hak sahipliği bilgisi bu depoda yer almaz.
