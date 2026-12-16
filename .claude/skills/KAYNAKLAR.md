# Tasarım ve animasyon skilleri: kaynaklar

Bu klasördeki aşağıdaki skiller, yayımlandıkları depolardan **değiştirilmeden** kopyalandı. Hepsi yalnızca metin (Markdown) talimatıdır: betik, hook, paket kurulumu ya da dış servis çağrısı içermez. Her klasörde kendi lisans dosyası durur.

| Skill | Kaynak | Commit | Lisans | Ne işe yarar |
| --- | --- | --- | --- | --- |
| `frontend-design` | anthropics/skills | `c82f95b` (2026-12-04) | Apache-2.0 | Sayfanın sanat yönetimi: konuya özgü renk, yazı ve yerleşim kararları; "yapay zekâ yapmış" görünen kalıplardan kaçınma |
| `animate` | emilkowalski/skills | `2f93ed7` (2026-12-16) | MIT | Tek bir animasyonu doğru kurmak: animasyon gerekli mi, hangi araç, hangi eğri ve süre, azaltılmış hareket desteği |
| `choreograph` | emilkowalski/skills | `2f93ed7` | MIT | Birden çok öğenin birlikte hareketi: hero girişi, sıralı (stagger) girişler, görünüm geçişleri |
| `gsap-core` | greensock/gsap-skills (resmî) | `aed9cfd` (2026-04-21) | MIT | GSAP temel API'si, easing, `gsap.matchMedia()` ile azaltılmış hareket |
| `gsap-react` | greensock/gsap-skills (resmî) | `aed9cfd` | MIT | Next.js/React içinde GSAP: `useGSAP`, temizleme, SSR'da çalışmama |
| `gsap-scrolltrigger` | greensock/gsap-skills (resmî) | `aed9cfd` | MIT | Kaydırmaya bağlı animasyon, sabitleme (pin), parallax |
| `better-colors` | jakubkrehel/skills | `f8457b0` (2026-12-12) | MIT | Tema renk sistemi: OKLCH rampalar, anlamsal token adları, açık/koyu tema, kontrast ölçümü |
| `better-typography` | jakubkrehel/skills | `f8457b0` | MIT | Yazı ölçeği, satır aralığı, satır uzunluğu, sayılar ve noktalama |

## Hangisi ne zaman

- Yeni bir tema ya da sayfa tasarlanırken önce `frontend-design`, renkler için `better-colors`, yazı için `better-typography`.
- Buton, menü, modal gibi arayüz hareketlerinde `animate` (önce CSS, kütüphane gerekiyorsa sonra). Birden çok öğe birlikte hareket ediyorsa `choreograph`.
- Tanıtım ve vitrin sayfalarında kaydırmaya bağlı sahneler için GSAP skilleri. Panel gibi her gün kullanılan ekranlarda kaydırma efekti kullanılmaz (`animate` ve `choreograph` bunu da söyler).

## Kurulan kütüphaneler

- `gsap` 3.15.1 ve `@gsap/react` 2.1.2 (`elvankent-gayrimenkul/package.json`): GSAP skillerinin kullandığı resmî paketler. Lisans: GreenSock "Standard no-charge" lisansı (https://gsap.com/standard-license), ticari kullanım ücretsiz.

## Henüz kurulmayanlar (sonraki adım)

- `motion` (motion.dev): yay (spring), çıkış ve düzen animasyonları için. Gerekirse ayrı bir PR ile.

`animate` skili `../pick-ui-library/SKILL.md` dosyasına, renk ve yazı skilleri de `better-accessibility`, `better-ui` gibi aynı ailenin başka skillerine atıf yapar. Bunlar bilerek kurulmadı; atıflar yalnızca bilgi amaçlıdır.

## Elenenler

- `Leonxlnx/taste-skill`: popüler, ancak her oturum sonunda kendi Node betiğini çalıştıran bir hook kuruyor, tarayıcı açıyor ve fotoğraf indiriyor. Bu projede bunu istemediğimiz için alınmadı.
