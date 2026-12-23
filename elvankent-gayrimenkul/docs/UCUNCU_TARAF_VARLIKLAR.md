# Üçüncü taraf varlıklar ve lisanslar

Bu belge, depoda bulunan ve KARAYS'ın kendi kodu olmayan varlıkları (yazı tipleri, ikonlar, ikili kütüphaneler) ve kaynağı kodla kanıtlanabilen görselleri listeler. Hukuki değerlendirme değildir; lisans yükümlülüklerinin yorumu için hukuk danışmanına başvurulmalıdır.

## 1. Yazı tipleri — SIL Open Font License 1.1

Lisans metinleri: `assets/fonts/OFL-<Aile>.txt`. Site yazı tiplerinde lisans ayrıca yazı tipinin yanında dağıtılır: `public/fonts/site/<aile>/OFL.txt`. Metinlerin kaynağı: `github.com/google/fonts` › `ofl/<aile>/OFL.txt`. `tests/unit/font-licenses.test.mjs` her ailenin lisansını denetler; `scripts/fonts/build-site-fonts.mjs` lisansı olmayan aileyi paketlemez.

| Aile | Kullanım | Telif bildirimi |
|---|---|---|
| Manrope | panel, site | The Manrope Project Authors |
| Fraunces | panel, site | The Fraunces Project Authors |
| Inter | site | The Inter Project Authors |
| Playfair Display | site | The Playfair Display Project Authors — ayrılmış ad "Playfair Display" |
| DM Sans | site, KARAYS | The DM Sans Project Authors |
| Lora | site | The Lora Project Authors — ayrılmış ad "Lora" |
| Cormorant Garamond | site | the Cormorant Project Authors |
| Space Grotesk | site | The Space Grotesk Project Authors |
| Outfit | site | The Outfit Project Authors |
| Newsreader | site | The Newsreader Project Authors |
| Poppins | KARAYS | The Poppins Project Authors |
| Plus Jakarta Sans | KARAYS | The Plus Jakarta Sans Project Authors |
| Geist Mono | KARAYS | The Geist Project Authors |
| DM Serif Display | paylaşım görseli üretimi | Adobe (Source), Google LLC |

OFL'nin özeti: ticari kullanım, gömme ve yeniden dağıtım serbesttir; lisans ve telif bildirimi yazı tipiyle birlikte dağıtılır; yazı tipi tek başına satılamaz; değiştirilmiş sürümde ayrılmış ad kullanılamaz. KARAYS yazı tiplerini değiştirmez (yalnız alt küme ve woff2 paketleme).

## 2. İkonlar
`lucide-react` — ISC.

## 3. sharp / libvips (LGPL-3.0-or-later)
- `sharp` ve `@img/sharp-linux-x64`: Apache-2.0.
- `@img/sharp-libvips-linux-x64`: LGPL-3.0-or-later (libvips ve bağımlılıkları; sürümler paketin `versions.json` dosyasında). Kaynak: `github.com/lovell/sharp-libvips`.
- KARAYS kütüphaneyi değiştirmeden, ayrı paylaşılan kütüphane olarak (dinamik bağlantı) ve yalnız sunucuda kullanır. Yazılım hizmet olarak sunulduğu sürece ikili müşteriye dağıtılmaz. Kurulum paketi olarak dağıtılırsa LGPL metni, telif bildirimleri ve kaynak bağlantısı pakete eklenmelidir.

## 4. Lisans alanı boş paket
`combine-errors@3.0.3` (`tus-js-client` üzerinden): `package.json` içinde lisans alanı ve pakette lisans dosyası yok; paketin `Readme.md` dosyasında "License: MIT" yazıyor.

## 4b. GSAP (animasyon kütüphanesi)
- Paketler: `gsap` ve `@gsap/react` (sürümler `package.json` ve `package-lock.json` içinde). Kullanım: kaydırmaya bağlı sahneler; yalnız istemcide (bkz. `docs/ui2/KARAYS_DESIGN_SYSTEM.md`).
- Lisans: paketlerin kendi lisans bildirimine göre GreenSock "Standard 'no charge'" lisansı (https://gsap.com/standard-license).
- Depodaki önlem: `scripts/gsap-telif-bildirimi.ts` ve `next.config.ts` kancası, derleme çıktısında telif/lisans başlıklarını korur; `tests/build/gsap-telif-ciktisi.test.mjs` bunu denetler (`npm run test:build`).
- **Durum: yazılı teyit yok, karar bekliyor.** Lisans koşullarının KARAYS'ın kullanım biçimine (ticari SaaS, üçüncü kişilere hizmet) uygunluğu hiçbir yazılı kaynakla (lisans sahibinden teyit, hukuk görüşü) doğrulanmadı. Bu belge bir sonuç bildirmez; karar ürün sahibine ve hukuk danışmanına aittir.

## 5. Görseller ve medya (kaynağı depodaki kodla gösterilebilenler)
| Varlık | Konum | Kaynak |
|---|---|---|
| Demo ilan görselleri (13 sahne, 65 dosya) | `public/demo` | `scripts/generate-assets.mjs` kodla çizer; betik aynı dosyaları bayt bayt yeniden üretir |
| karays.com örnek görselleri | `src/app/karay/_images/ornek` | demo görsellerinin kopyası |
| Tasarım ailesi ve panel ekran görüntüleri | `src/app/karay/_images` | ürünün kendi ekran görüntüleri (`scripts/capture-family-shots.mjs`) |
| Tanıtım videosu (v2; kapak ve altyazı, MP4 yeni sesle eklenecek) | `public/brand/karays/video` | videodaki nota göre ekranlar gerçek uygulamadan, kişi ve ilan verileri örnektir; ses ve fotoğraflar için aşağıdaki tabloya bakın |

Tanıtım videosunun (v2) içindeki varlıklar:

| Varlık | Kaynak | Ticari kullanım izni |
|---|---|---|
| Türkçe seslendirme | ElevenLabs ile üretildi | ilk sürümün ticari kullanım izni belgelenmedi; ses yenilenecek ([ElevenLabs açıklaması](https://elevenlabs.io/docs/help-center/legal/can-i-publish-the-content-i-generate-on-the-platform)) |
| Ses efektleri | bilinmiyor | bilinmiyor |
| Örnek ilanlarda görünen iç mekân fotoğrafları | bilinmiyor | bilinmiyor |

Arka plan müziği: ölçümde cümle araları sessizdir, müzik duyulmuyor. Seslendirme yenilenene kadar v2 MP4 dosyası depoya eklenmez. `scripts/media/karays-tanitim-muzik.py` önceki (59 sn) videonun müziğini üretir.

Yeniden üretilebilirlik teknik bir kanıttır; tek başına hukuki mülkiyet kanıtı değildir.

## 6. Açık konu — hak sahipliği belgelenecek
KARAYS logo ailesi, amblem, maskot, uygulama ikonları ve paylaşım görseli (`public/brand/karays`, `public/karay`, `src/platform/branding/assets`): tasarımcı, sözleşme ve hak devri bilgisi depoda yoktur. **Hak sahipliği belgesi ürün sahibi tarafından sağlanacaktır.**
