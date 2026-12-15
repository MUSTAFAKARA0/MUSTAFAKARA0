# KARAYS · OPEN ISSUES

> Kapatılmamış sorunlar. Kapanan satır silinmez; "KAPANDI + tarih + kanıt" yazılıp CHANGELOG'a işlenir.
> Öncelik: Y (yüksek) · O (orta) · D (düşük). Sorumlu: Sahip = karar / panel işlemi; Claude = hazırlık, kod, test.
> Son güncelleme: 15.12.2026 19:45 UTC.

## Güvenlik
| # | Sorun | Önc. | Etki | Bağımlılık | Sorumlu | Doğrulama yöntemi | Kapanış kriteri |
|---|---|---|---|---|---|---|---|
| S-1 | Yönetici → yönetici hesap devralma (şifre / MFA sıfırlama) canlıda açık | Y | Yönetici, başka yöneticinin hesabına girebilir | PR #54 CI + sahip birleştirme onayı | Claude (PR), Sahip (onay) | MR-E01 düzeltmesiz FAIL, düzeltmeli PASS; CI | PR #54 birleşti + birleştirme sonrası CI PASS + Vercel READY |
| S-2 | YK-A: yönetici başka yöneticinin rolünü değiştirebiliyor | Y | Ofis içi yetki düşürme | Sahip kararı; migration | Claude (tasarım), Sahip | `sec/rol-deney.mjs` adım 1 (yerel KABUL) | DB kuralı + önce düşen sonra geçen test + canlı 04 |
| S-3 | YK-B: yönetici başka yöneticiyi devre dışı bırakabiliyor / çıkarabiliyor | Y | Yönetici erişimini kaybeder | S-2 ile aynı migration | Claude, Sahip | `rol-deney.mjs` adım 2, 3, 5 | S-2 ile aynı |
| S-4 | YK-C: eski erişim jetonu süresi dolana kadar API'de geçerli | O | Sıfırlanan hesap jetonu bir süre çalışır | Canlı jeton süresi bilinmiyor | Sahip (ayarı okur / karar) | MR-S02, MR-E05 | Süre belgelendi ve sahip kabul etti ya da kısalttı |
| S-5 | YK-D: fazla tablo yetkileri (anon INSERT `platform_leads`; authenticated TRUNCATE) | D | Yalnız doğrudan SQL erişimiyle anlamlı | Migration | Claude, Sahip | Canlı `has_table_privilege` sorgusu | Yetkiler geri alındı + katalog testi |
| S-6 | PR #54 M1: üyelik geçmişi 730 günde temizlenince üye "ayrıcalıklı" sayılır; yönetici düşür-yükselt ile bir danışmanı "yalnız sahip sıfırlar" yapabilir | O | Kullanılabilirlik (istismar değil) | Migration (temizlikten `member.*` hariç) ya da belge | Claude, Sahip | Kod: `media-cleanup/route.ts:164`, `member-reset.ts` | Karar: belgele ya da temizlikten hariç tut |
| S-7 | PR #54 L1: denetim kaydı yazılamazsa yalnız uyarı; sıfırlama kayıtsız tamamlanabilir | D | İz eksikliği | — (migration yok) | Claude | `src/platform/audit.ts:37` | Kayıt hatasında işlem hata verir ya da önce "deneme" kaydı; test |
| S-17 | PR #54 bağımsız incelemesi yerel veritabanı doğrulaması içermiyor (S2–S5 yalnız migration metninden) | O | İnceleme sonucu katalogla teyit edilmedi | Yerel yığın (kapalı) ya da CI RLS sonucu | Claude | Yerel katalog sorguları + CI güvenlik işi | Tetikleyici, RLS ve yetkiler katalogdan doğrulandı; CI RLS PASS |
| S-8 | PR #54 L3: bazı birim testleri kaynak metnini regex ile sınıyor; eksik senaryolar (ofis taşı-geri taşı, faktörsüz sahip, reddin denetim kaydı) | D | Test gücü | — | Claude | Test dosyaları | Davranış testleri eklendi |
| S-9 | A1: parola sıfırlama bağlantısı ham `Host` başlığından | O | Vercel dışı kurulumda jeton sızabilir | — | Claude | Test yok | Sabit taban adres + test |
| S-10 | A2: hız sınırı `x-forwarded-for` sırası üç dosyada farklı | D | Vercel dışında atlatma | — | Claude | Test yok | Tek yardımcı + test |
| S-11 | A3: `/api/monitoring/client-error` kimliksiz | D | Günlük / kota tüketimi (sınırlı) | — | Claude | Test yok | Karar + test |
| S-12 | A4: önizleme jetonu imza anahtarı = servis anahtarı | D | Anahtar ayrışması yok | Yeni ortam değişkeni (sahip) | Claude, Sahip | Kod okuması | Ayrı anahtar ya da kabul |
| S-13 | B4: üyelik satırı ofisler arası taşınabiliyor (ön koşul zor) | D | Kaynak ofisin son sahibi | Migration | Claude | Yazma testi yok | Test + kural |
| S-14 | Doğrulanmamış iddialar: B5, B6, C3, D2, D3, D4 | D | Bilinmiyor | — | Claude | İkinci ajan / test yok | Her biri doğrulandı ya da yanlış pozitif diye kaydedildi |
| S-15 | Bağımsız (üçüncü taraf) güvenlik denetimi yapılmadı | O | Satışta güven | FINAL aşaması; ücret kararı | Sahip | — | Denetim raporu ya da "yapılmadı" beyanı devir dosyasında |
| S-16 | Geri yükleme provası bayrağı, eski R2 geri yükleme anahtarı, kısmen görünen S3/R2 anahtar rotasyonu | O | Eski anahtar geçerli kalabilir | GitHub / Cloudflare paneli | Sahip | Panel | Sahip teyidi |

## CI
| # | Sorun | Önc. | Etki | Bağımlılık | Sorumlu | Doğrulama yöntemi | Kapanış kriteri |
|---|---|---|---|---|---|---|---|
| C-1 | CI kısa yolu yarışı: denetim betiği sınanan ağaçtan çalışıp kendini onaylayabiliyor | Y (tasarruf 2/2'yi engeller) | Sınanmamış ağaç kısa yoldan geçebilir | Yeniden tasarım | Claude | S11 yerelde üretildi | Gönderim tarafı doğrulama + S11 regresyon testi + bağımsız doğrulama + sahip onayı |
| C-2 | GitHub Actions dakika bütçesi (15 $ limit; tur ≈ 72,7 dk) | O | Limit dolarsa CI durur | C-1; güvenli optimizasyonlar (≈ 6,3 dk/tur, PROJEKSİYON) | Claude, Sahip | `scratchpad/meas` ölçümleri | Aylık kullanım limitin altında ölçüldü |
| C-3 | PO-7 zaman aşımı kök nedeni | D | Aralıklı test | — | Claude | — | Kök neden belgelendi |
| C-4 | Saate bağımlı testlerin genel denetimi; KARAY-29 aralıklı düzen kayması | D | Aralıklı kırmızı | — | Claude | — | P2-F raporundaki durum yeniden doğrulandı (bu belge için UNVERIFIED) |
| C-5 | Kalıcı otomasyon yok: CI bekçisi oturumla ölüyor | D | Sonuç geç fark edilir | Sahip onayı | Claude | — | İki salt okunur otomasyon onaylandı ve kuruldu ya da reddedildi |

## Teknik
| # | Sorun | Önc. | Etki | Bağımlılık | Sorumlu | Doğrulama yöntemi | Kapanış kriteri |
|---|---|---|---|---|---|---|---|
| T-1 | Son doğrulanmış gerçek geri yükleme 01.11 yedeğinden; pending modül tabloları kapsanmıyor | Y | Geri yükleme güvencesi eski | `restore-drill` iş akışı; sahip onayı | Claude, Sahip | Son drill koşusu 06.12 (success; kapsamı bu belgede doğrulanmadı) | Güncel yedekle prova + tablo sayımı kanıtı |
| T-2 | Yıllık analitik sorgusu 500 ms hedefinin üstünde (≈ 2,4 sn, 100 bin talep) | D | Büyük ofiste yavaşlık | 20.000 talep eşiği | Claude | P2-E ölçümleri | İzleme eşiği aşılınca optimizasyon |
| T-3 | Geri alma (05_rollback) sırasında veri kaybı koruması | D | Yanlış geri almada veri silinir | — | Claude | P2-F raporu | Bu belge için UNVERIFIED; yeniden doğrulanacak |
| T-4 | Viresta hakkı `full` → `restricted` (13.12 → 15.12) nedeni bilinmiyor | D | Demo ofisi kısıtlı | Salt okunur sorgu (sahip bir kez reddetti) | Sahip | 02b çıktıları | Neden belgelendi |
| T-5 | Örnek ortam dosyasında dört ortam değişkeni eksik (sabah özeti, medya temizliği, e-posta servisi tabanı, harita atfı); adlar için kod taraması raporuna bakılır | D | Kurulum hatası | — | Claude | doc-updater taraması | Dosya güncellendi |
| T-6 | UptimeRobot etkin mi | D | Kesinti fark edilmez | Sahip paneli | Sahip | — | Sahip teyidi |
| T-7 | Performans önerileri ölçülmedi (yerel veri çok küçük) | D | — | Sentetik ölçek verisi | Claude | — | FINAL'de ölçüm |

## Ticari
| # | Sorun | Önc. | Etki | Bağımlılık | Sorumlu | Doğrulama yöntemi | Kapanış kriteri |
|---|---|---|---|---|---|---|---|
| B-1 | Ödeme sağlayıcı seçimi; ücretler resmî kaynaktan doğrulanmadı (yalnız "Stripe Türkiye'de işletmelere açık değil" doğrulandı) | Y (P6) | P6 başlayamaz | Ağ izni; P5 kapanışı | Sahip (izin, karar), Claude | Resmî sayfalar | Karşılaştırma tablosu kaynaklı + sahip seçimi |
| B-2 | Şirket yok / belirsiz; pilot kullanım ile ücretli faaliyet ayrımı | Y | Ödeme alma, fatura | Sahip kararı; mali müşavir | Sahip | — | Karar kaydı |
| B-3 | Marka tescili, logo / amblem / maskot hak sahipliği, alan adı kaydı belgesi | Y (devir) | Devredilebilirlik | Sahip belgeleri | Sahip | Belge | Belgeler devir dosyasında ya da "yok" beyanı |
| B-4 | KVKK ve faturalandırma bağımlılıkları P6 tasarımına işlenmedi | O | Uyum | B-1 | Claude | — | P6 teknik tasarımda bölüm |

## Dokümantasyon
| # | Sorun | Önc. | Etki | Bağımlılık | Sorumlu | Doğrulama yöntemi | Kapanış kriteri |
|---|---|---|---|---|---|---|---|
| D-1 | Üst düzey belgeler eski (MATCH, Sunum, görevler, analitik yok; `supabase/pending` uygulama adımı anlatılmıyor) | O | Devralan ekip kuramaz | — | Claude | doc-updater taraması 15.12 | Belgeler kodla tutarlı + ikinci gözle kontrol |
| D-2 | 12 teknik devir belgesi yazılmadı | Y (EXIT) | Satış / devir | D-1, B-3 | Claude | — | 12 belge + kanıt düzeyi |
| D-3 | `GELISTIRME_GUNLUGU.md` "depo herkese açıktır" diyor (Ç-1); `KALAN_ISLER.md` 24.11'de kalmış (Ç-2) | D | Yanıltıcı | Sahip kararı (güncelle / arşivle) | Sahip, Claude | Dosya başlıkları | Güncellendi ya da DEPRECATED işaretlendi |
| D-4 | Deponun ~11–12.12'ye kadar herkese açık olduğu devir dosyasına yazılmadı | D | Alıcıya şeffaflık | — | Claude | Önceki API sorgusu | Not eklendi |
| D-5 | PR #53 açıklamasına son test kanıtları ve "hangi tarayıcı / cihaz projesi" bilgisi | D | PR kaydı | PR #53 CI | Claude | CI günlükleri | Açıklama güncellendi |
