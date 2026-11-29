# Konsept D · Giriş ekranları (Gün Işığı + Ofis)

Açılış: `index.html`. İki aile, her biri bölünmüş yerleşim (masaüstünde form + plan paftası paneli, 960 px altında tek sütun).

| Aile | Sayfalar |
|---|---|
| Ofis (beyaz etiket, ofis rengi; `ofis-theme.js` türetmesi + krem kuralı) | `ofis-giris`, `ofis-sifremi-unuttum`, `ofis-sifre-yenile`, `ofis-davet`, `ofis-dogrulama` |
| KARAYS platform (gerçek logo, Gün Işığı) | `platform-giris`, `platform-sifremi-unuttum`, `platform-sifre-yenile`, `platform-dogrulama` (platformda davet akışı kodda yok) |

Üst çubuktan durum seçilir (ya da `?durum=hata`); ofis sayfalarında 4 ofis rengi (`?renk=zumrut|lacivert|bordo|sari`), her sayfada hareket seviyesi 0–3. Formlar çalışır gibi davranır (gerçek hata metinleriyle doğrulama, 1,3 sn yükleme, örnek sonuç) ama gönderim kapalıdır.

## Durumlar
- giris: varsayılan, hata (“E-posta veya şifre hatalı.”), çok deneme, yükleniyor, açık oturum notu.
- sifremi-unuttum: varsayılan, geçersiz e-posta, çok istek, süresi dolmuş bağlantı (`?hata=gecersiz`), yükleniyor, gönderildi.
- sifre-yenile: varsayılan, güç Orta/Güçlü, kısa şifre, eşleşmiyor, oturum doldu, yükleniyor, başarılı, geçersiz bağlantı.
- davet (yalnız ofis): kontrol ediliyor, form, kısa şifre, eşleşmiyor, yükleniyor, geçersiz davet, çok deneme, kullanılamıyor.
- dogrulama: kod, hatalı kod, çok deneme, yükleniyor, kurulum girişi, kurulum QR, kurulum hatası.

## Gerçek uygulamadan birebir korunanlar
Kaynak: `src/app/admin/*`, `src/app/platform/*`, `components/panel/{auth-card,platform-auth-card,login-form,password-form,reset-request-form,activation-form}.tsx`, `components/admin/mfa/mfa-forms.tsx`, `app/actions/{auth,invitation,mfa}.ts`, `platform/auth/password-policy.ts`.
- Sayfa başlıkları (`<title>`), h1 ve açıklamalar: “Yönetim paneli / Devam etmek için hesabınızla giriş yapın.”, “Platform yönetimi / Platform yöneticisi hesabınızla giriş yapın.”, “Şifrenizi mi unuttunuz?”, “Yeni şifre belirleyin”, “Hesabınızı etkinleştirin / Yönetim paneli için şifrenizi belirleyin.”, “Doğrulama kodu”, “İki adımlı doğrulama” ve açıklamaları.
- Etiketler: E-posta, Şifre, Yeni şifre, Yeni şifre (tekrar), Doğrulama kodu, Uygulamadaki kod. Alan `id`/`name`/`autocomplete` (username, current-password, email, new-password, one-time-code), `minlength`, ipuçları (“En az 10 karakter; harf ve rakam içermeli.”, 30 saniye ipucu).
- Düğme/bağlantılar: Giriş yap, Şifremi unuttum, Bağlantı gönder, Giriş sayfasına dön, Şifreyi kaydet, Panele devam et / Platform girişine git, Yeni bağlantı iste, Hesabımı etkinleştir, Giriş sayfasına git, Doğrula ve devam et, Kuruluma başla, Kurulumu tamamla, QR kodunu tarayamıyorum, Anahtarı kopyala, Farklı hesapla giriş yap, ← Siteye dön, Şifreyi göster/gizle (`aria-label`).
- Tüm hata/durum metinleri (alert, status, uyarı, bilgi, başarı, davet geçersiz/çok deneme/kullanılamıyor, MFA hataları, şifre politikası mesajları, RESET_SENT) ve `role="alert"`/`role="status"`, `data-testid` (invitation-invalid, activation-form, invitation-email). Şifre gücü puanlaması `password-form.tsx` ile aynı (Zayıf/Orta/Güçlü).
- Ofis çerçevesi: ofis adı + logo yoksa baş harfler (`Monogram`/`initials` kuralı); “KARAYS altyapısıyla çalışır” yalnız küçük sönük metin. Platform: `PlatformWordmark` gerçek logo, ofis markası yok.

## Önce / sonra (sunucu kapalıydı: http://localhost:3000 yanıt vermedi, kod üzerinden)
- Önce: ortalanmış tek 26 rem kart (rounded-3xl/2xl), üstte logo, altında ← Siteye dön; platformda KARO maskotu yalnız `lg` ekranda kartın solunda. Ofis markası yalnız logo/monogram; ofis rengi yalnız düğme ve odak halkasında.
- Sonra: bölünmüş yerleşim. Ofis: sağda ofis renginin derin tonunda panel (kesik köşeli büyük monogram, ofis adı, plan çizgileri, pencere ışığı); mobilde ofis renkli üst bant. Platform: gökyüzü paftası, konsolun gerçek bölümleri (Organizasyonlar, Siteler, Kullanıcılar, Planlar, Talepler, Kayıtlar, Ayarlar) kesik köşeli parsel olarak, gerçek amblem beyaz plakada. Form tarafında plan köşe işaretleri, 48 px alanlar, kayan yükleme çubuğu (dönen simge yok), alan altı/uyarı kutusu `aria-describedby` ile bağlı.
- Uydurma sayı/yorum yok; plan paftasında yalnız harf etiketleri (A–F, K) var.

## Tasarım kararları
- `tokens.css`: ham renkler yalnız burada. Platform: KARAYS #004cfa (düğme, beyaz yazı 6,1:1; gradyan yalnız üst şeritte, #017bfa üstünde beyaz yazı 4,0:1 olacağından düğmede kullanılmadı), lacivert #022368. Ofis: aynı adlı belirteçleri `ofis-theme.js` satır içi ezer (krem kuralı: Sarı ofiste panel krem, işaret koyulaştırılmış, yazı koyu).
- Tipografi: Plus Jakarta Sans başlık, DM Sans gövde, Geist Mono etiket (yerel).
- Hareket (`html[data-motion]`): 0 kapalı; 1 yalnız opaklık; 2 giriş + plan çizgisi çizimi + ışık huzmesi; 3 + parsellerin belirmesi ve panelde imleç paralaksı. `prefers-reduced-motion` → 0 (seçici etkin seviyeyi söyler); < 768 px veya ≤ 4 çekirdek → en çok 2. Tüm animasyonlar sonlu.
- Erişilebilirlik: şifre göster/gizle düğmesi `aria-pressed` + gerçek `aria-label`; hata `role="alert"`, alan `aria-invalid` + `aria-describedby`; yükleme `aria-busy` + gizli `role="status"`; 44 px hedefler; `:focus-visible` 3 px halka; hata sonrası ilk geçersiz alana odak.

## Doğrulama
- `node ../tools/shoot.mjs .` 6 genişlik (320, 390, 768, 1024, 1440, 1920): yatay taşma 0, JS hatası 0. Çıktı `shots/`.
- `node check.mjs shots`: 9 sayfa × tüm durumlar × (ofiste 4 renk) = 6895 metin düğümünde hesaplanan renk kontrastı (AA 4,5 / büyük metin 3), en kötü 4,73:1 oranlı eşik üstü; 44 px hedef denetimi; taşma; dış istek 0; JS hatası 0. Sonuç `check-sonuc.txt`, durum görüntüleri `shots/durumlar/` (1440 ve 390; ofiste zümrüt ve sarı, 1440'ta).
- JS: `giris.js` 9,0 KB + `ofis-theme.js` 7,8 KB + `ofis-pick.js` 0,9 KB = 17,7 KB (platform sayfalarında yalnız 9,0 KB). Dış istek yok.
- `build.cjs` sayfaları üretir (`node build.cjs`); teslim JS'i değildir.

## Bilinen sınırlar / belirsizler
- Gerçek formlar tarayıcının yerel doğrulamasını kullanır; prototip `novalidate` ile sunucu mesajlarını gösterir (uygulamaya taşırken `novalidate` gerekmez).
- Şifre göster/gizle düğmesi hem değişen `aria-label` (E2E uyumu için gerçek hâliyle) hem `aria-pressed` taşır; bazı ekran okuyucular iki kez duyurabilir. Uygulamaya taşırken yalnız biri seçilmeli.
- Dekoratif plan harfleri (A–F, K) ve çizgiler `aria-hidden` panelde, kontrast hedefi dışı; panel metinleri ise ölçüldü.
- Yeni şifre için canlı kural listesi eklenmedi (yalnız gerçek ipucu + güç ölçer); kod politikası: min 10, harf+rakam, tek karakter tekrarı yok.
- Bulunamayan akışlar: platformda davet sayfası yok; `/admin/kurulum` bir giriş ekranı değil (ilk kurulum sihirbazı, `SetupFlow`) olduğu için kapsam dışı bırakıldı; `erisim-yok` ve `yetkisiz` sayfaları okunmadı/yapılmadı. Platformda `/platform/sifremi-unuttum` sayfası var, yapıldı.
- Ofis panelinde parlak renklerde (Sarı) işaret kutusu koyu zeytin görünür; bu `ofis-theme.js` türetmesinin sonucudur.
- QR yalnız taranamaz yer tutucudur.

## Düzeltme turu (değerlendirme 87 → hedef ≥ 90)
- Açık ofis renkleri: `ofis-theme.js` kopyasına türetilmiş `--pl` (panel çizgisi, panel zeminlerine ≥ 3:1), `--mark`/`--on-mark` (parlak ofis rengi dolgu + `fgFor` yazı) eklendi; renk başına elle ayar yok. Sarıda çizgiler koyu altın, işaret parlak sarı.
- Yerleşim: üst başlık, form ve alt bilgi aynı sol x'te; form sütunu ~%19 genişledi (31 rem), alanlar 52 px, form dikeyde ortalı. Platform logosu 170 px (gerçek dosya, oran korunur).
- Ofis paneli artık platformdan ayrı: “Sizin ofisiniz” damgalı, kesik köşeli kadastro parseli içinde monogram plakası + ofis adı (platformda konsol bölümleri parseli). Baş harf/ad yedeği için “Ofis adı yok” anahtarı (AuthCard yedeği “Yönetim Paneli”, YP).
- Şifre göster/gizle: `aria-pressed` kaldırıldı, değişen `aria-label` kaldı. `role="alert"` yalnız hata oluştuğunda oluşturulan öğeye verilir.
- Panel harfleri A–F SVG'de ve ≥ 3:1 (`--pl`); büyük ofis adı filigranı kaldırıldı (ad artık ≥ AA gerçek metin).
- MFA başarı durumu “İki adımlı doğrulama açıldı.” (`kurulum-tamam`). `index.html` durum bağlantıları Türkçe.
- Yeniden ölçüm: `check.mjs` 7465 metin düğümü, AA hatası 0, 44 px hedef hatası 0, taşma 0, JS hatası 0 (9 sayfa, tüm durumlar, ofiste 4 renk); `shoot.mjs` 6 genişlikte taşma 0.
