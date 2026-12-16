# KARAYS · OPEN ISSUES

> Kapatılmamış sorunlar. Kapanan satır silinmez; "KAPANDI + tarih + kanıt" yazılıp CHANGELOG'a işlenir.
> Öncelik: Y (yüksek) · O (orta) · D (düşük). Sorumlu: Sahip = karar / panel işlemi; Claude = hazırlık, kod, test.
> Son güncelleme: 16.12.2026 akşam (G-3 / G-6 canlıda; G-4 ve G-5 yerelde hazır, PR açılmadı).

## Güvenlik
| # | Sorun | Önc. | Etki | Bağımlılık | Sorumlu | Doğrulama yöntemi | Kapanış kriteri |
|---|---|---|---|---|---|---|---|
| S-1 | Yönetici → yönetici hesap devralma (şifre / MFA sıfırlama) — **KAPANDI 15.12.2026**: PR #54 birleşti (`086fdcc`), birleştirme sonrası CI 6/6 PASS, Vercel READY | Y | — | — | — | MR-E01 düzeltmesiz FAIL, düzeltmeli PASS; CI | Kriter sağlandı. Kalan: canlıda reddin yazma testiyle gösterilmesi NOT RUN (S-18) |
| S-2 | YK-A: yönetici başka yöneticinin rolünü değiştirebiliyor — **KAPANDI 16.12.2026** (G-3): PR #58 birleşti (`f0878ed`), `member_admin_guard` canlıya uygulandı, 04 TAMAM | Y | — | — | — | MG testleri; birleştirme sonrası CI 6/6 PASS | Kriter sağlandı |
| S-3 | YK-B: yönetici başka yöneticiyi devre dışı bırakabiliyor / çıkarabiliyor — **KAPANDI 16.12.2026** (G-3, S-2 ile aynı) | Y | — | — | — | S-2 ile aynı | Kriter sağlandı |
| S-4 | YK-C: eski erişim jetonu süresi dolana kadar API'de geçerli | O | Sıfırlanan hesap jetonu bir süre çalışır | Canlı jeton süresi bilinmiyor | Sahip (ayarı okur / karar) | MR-S02, MR-E05 | Süre belgelendi ve sahip kabul etti ya da kısalttı |
| S-5 | YK-D (G-5): fazla tablo yetkileri — **yerelde HAZIR 16.12.2026**: dal `claude/karays-g5-yetki-temizligi` (`d144fde`); kaldırılan: istemci rollerinde TRUNCATE / REFERENCES / TRIGGER, ziyaretçinin platform tablosu ve sıra yetkileri, üyenin `platform_leads` yazma yetkileri; kullanılan yetkiler değişmedi. PR açılmadı, canlıya uygulanmadı | D | Yalnız doğrudan SQL erişimiyle anlamlı | PR (CI bütçesi), sahip onayı, canlı migration onayı | Claude, Sahip | PV-01…07 (önce 1/5/1, sonra 7/7); tam E2E 357 PASS / 0 FAIL / 5 SKIPPED; runbook provası; canlı ön durum yerelle aynı (md5) | PR CI PASS + birleşme + canlı 04 TAMAM |
| S-6 | PR #54 M1: üyelik geçmişi 730 günde temizlenince üye "ayrıcalıklı" sayılır; yönetici düşür-yükselt ile bir danışmanı "yalnız sahip sıfırlar" yapabilir | O | Kullanılabilirlik (istismar değil) | Migration (temizlikten `member.*` hariç) ya da belge | Claude, Sahip | Kod: `media-cleanup/route.ts:164`, `member-reset.ts` | Karar: belgele ya da temizlikten hariç tut |
| S-7 | PR #54 L1: denetim kaydı yazılamazsa yalnız uyarı; sıfırlama kayıtsız tamamlanabilir | D | İz eksikliği | — (migration yok) | Claude | `src/platform/audit.ts:37` | Kayıt hatasında işlem hata verir ya da önce "deneme" kaydı; test |
| S-17 | PR #54 incelemesinin eksik veritabanı doğrulaması — **yerelde KAPANDI 15.12.2026**: tetikleyici, denetim kaydı yetkileri, temizlik fonksiyonu yetkileri ve üyelik politikaları yerel katalogdan doğrulandı; CI RLS 443 PASS | O | Canlı katalogda yinelenmedi | Canlıda salt okunur sorgu | Claude | Aynı katalog sorguları canlıda | Canlı katalog sonuçları yerelle aynı |
| S-18 | Hesap sıfırlama düzeltmesinin canlıdaki davranışı (ret, oturum iptali) yazma testi olmadan kanıtlanamıyor | O | Canlı kimlik sunucusu sürümü yerelden farklı olabilir | Sahip onayı; sentetik ofis ve kullanıcılar | Sahip, Claude | Tek yazma testi (sentetik veri) | Test sonucu kayıtlı ya da sahip "yapılmayacak" dedi |
| S-19 | Üye eklerken hesap varlığı sızıntısı ve rızasız bağlama (G-4) — **yerelde HAZIR 16.12.2026**: dal `claude/karays-g4-uye-ekleme-sizinti`; üye ekleme yalnız davet açar, üyelik yalnız kabulle oluşur; kapalı başarısızlık; gönderim sınırları ve koltuk kuralı veritabanında; iki adımlı doğrulamalı hesap kodla kabul eder. Bağımsız inceleme 3 tur: son turda kritik / yüksek / orta yok | O | Platform genelinde e-posta yoklama | PR (CI bütçesi), sahip onayı, canlı migration onayı | Claude, Sahip | MI-01…16, MIE-1…5, MIU; son kod tam tur sonuçları G-4 raporunda | PR CI PASS + birleşme + canlı 04 TAMAM |
| S-8 | PR #54 L3: bazı birim testleri kaynak metnini regex ile sınıyor; eksik senaryolar (ofis taşı-geri taşı, faktörsüz sahip, reddin denetim kaydı) | D | Test gücü | — | Claude | Test dosyaları | Davranış testleri eklendi |
| S-9 | A1 (15.12'de daraltıldı): sıfırlama bağlantısı ham adres başlığından üretilmiyor; kalan zayıflık: IP adresleri, önizleme alan adları ve yerel adresler canlıda da güvenilir sayılıyor | D | Barındırma katmanı böyle bir isteği geçirirse jeton sızabilir (sınanmadı) | — | Claude | Kod okuması (ikinci ajan); test yok | Canlıda bu adresler reddedilir + birim testi |
| S-10 | A2: hız sınırı `x-forwarded-for` sırası üç dosyada farklı | D | Vercel dışında atlatma | — | Claude | Test yok | Tek yardımcı + test |
| S-11 | A3: `/api/monitoring/client-error` kimliksiz | D | Günlük / kota tüketimi (sınırlı) | — | Claude | Test yok | Karar + test |
| S-12 | A4: önizleme jetonu imza anahtarı = servis anahtarı | D | Anahtar ayrışması yok | Yeni ortam değişkeni (sahip) | Claude, Sahip | Kod okuması | Ayrı anahtar ya da kabul |
| S-13 | B4: üyelik satırı ofisler arası taşınabiliyor (ön koşul zor) | D | Kaynak ofisin son sahibi | Migration | Claude | Yazma testi yok | Test + kural |
| S-14 | B5, B6, C3, D2, D3, D4: 15.12'de ikinci okumayla doğrulandı (yürütülmedi). B6 bilinçli tasarım görünüyor (kısıtlı abonelikte mevcut ilanın düzenlenmesi serbest) — sahip kararı. C3 → S-19 | D | Saklama süresi yok; eşleşme hataları okunmuyor; temizlik rotası hata olsa da başarılı dönüyor; plan ön denetimi hata olursa atlanıyor | — | Claude, Sahip (B6) | Kod okuması | Her biri için test ya da kabul kararı |
| S-15 | Bağımsız (üçüncü taraf) güvenlik denetimi yapılmadı | O | Satışta güven | FINAL aşaması; ücret kararı | Sahip | — | Denetim raporu ya da "yapılmadı" beyanı devir dosyasında |
| S-16 | Geri yükleme provası bayrağı, eski R2 geri yükleme anahtarı, kısmen görünen S3/R2 anahtar rotasyonu | O | Eski anahtar geçerli kalabilir | GitHub / Cloudflare paneli | Sahip | Panel | Sahip teyidi |

## CI
| # | Sorun | Önc. | Etki | Bağımlılık | Sorumlu | Doğrulama yöntemi | Kapanış kriteri |
|---|---|---|---|---|---|---|---|
| C-1 | CI kısa yolu yarışı: denetim betiği sınanan ağaçtan çalışıp kendini onaylayabiliyor | Y (tasarruf 2/2'yi engeller) | Sınanmamış ağaç kısa yoldan geçebilir | Yeniden tasarım | Claude | S11 yerelde üretildi | Gönderim tarafı doğrulama + S11 regresyon testi + bağımsız doğrulama + sahip onayı |
| C-2 | GitHub Actions dakika bütçesi (15 $ limit; tur ≈ 72,7 dk) | O | Limit dolarsa CI durur | C-1; güvenli optimizasyonlar (≈ 6,3 dk/tur, PROJEKSİYON) | Claude, Sahip | `scratchpad/meas` ölçümleri | Aylık kullanım limitin altında ölçüldü |
| C-3 | PO-7 zaman aşımı kök nedeni | D | Aralıklı test | — | Claude | — | Kök neden belgelendi |
| C-4 | Saate bağımlı testlerin genel denetimi; KARAY-29 aralıklı düzen kayması | D | Aralıklı kırmızı | — | Claude | — | P2-F raporundaki durum yeniden doğrulandı (bu belge için UNVERIFIED) |
| C-5 | Sürekli çalışma: 16.12'de günlük salt okunur durum kontrolü kuruldu (depoya bağlı ayrı oturum, her sabah; ilk çalıştırma doğrulandı). Hâlâ yok: görev kuyruğu, sürekli worker, otomatik yeniden deneme; CI bekçileri oturumla ölüyor | D | Kontrol günde bir; kota doluysa çalışmaz ve bunu ancak ertesi gün bildirir | Sahip kararı (daha fazlası için) | Claude | Günlük rapor oturumu | Sahip mevcut düzeyi yeterli buldu ya da genişletme onaylandı |
| C-6 | Ana dal birleştirme sonrası CI #443 (`fb86b22`) kırmızı: DC-02 "hareket 5 sn içinde durur" testi `kurumsal-zincir` ailesinde düştü (237 geçti, 1 düştü). PR #55 yalnız belge ekledi. Mekanizma ölçüldü (animasyon `load` olayından sonraki ilk çizimde başlar; eski testin payı 0,4 sn), tetikleyen duraksama yeniden üretilemedi (CPU 20 kat yavaşlatmada hata oluşmadı) | O | Ana dal kırmızı görünür; canlı etkilenmedi | PR #56 (yalnız test): CI 6/6 PASS (16.12 05:48 UTC, bir yeniden denemeyle); sahip onayı bekliyor | Claude | CI #443 günlüğü; yerel ölçümler | PR #56 birleşti ve ana dalda DC-02 dahil 6/6 PASS |
| C-7 | CI altyapısı: Docker imaj çekme sınırı (`toomanyrequests`) bir işi testler başlamadan düşürebiliyor (PR #56, ilk deneme, `database (2/2)`) | D | Fazladan CI süresi; yanlış kırmızı | — | Claude | Koşu 49721928176 günlüğü | Tekrarlarsa imaj önbelleği ya da kimlikli çekme değerlendirilir (sahip kararı) |
| C-8 | MS-12 (match-events) yerel tam turda zaman aşımıyla düşüyor; CI'da geçiyor. Kök neden: önceki dosyanın (match-core) bıraktığı ölü satırlar ve eski istatistik → müşteri devri tetikleyici zincirinde yavaş plan | D | Yerel tam turda yanlış kırmızı | — | Claude | Tek başına PASS; araya `VACUUM ANALYZE` konunca PASS | Düzeltme dalı `claude/karays-ms12-test-kararlilik` (test başında tablo bakımı; beklentiler değişmez) yerelde doğrulandı + CI PASS |

## Teknik
| # | Sorun | Önc. | Etki | Bağımlılık | Sorumlu | Doğrulama yöntemi | Kapanış kriteri |
|---|---|---|---|---|---|---|---|
| T-1 | Son doğrulanmış gerçek geri yükleme 01.11 yedeğinden; pending modül tabloları kapsanmıyor | Y | Geri yükleme güvencesi eski | `restore-drill` iş akışı; sahip onayı | Claude, Sahip | Son drill koşusu 06.12 (success; kapsamı bu belgede doğrulanmadı) | Güncel yedekle prova + tablo sayımı kanıtı |
| T-2 | Yıllık analitik sorgusu 500 ms hedefinin üstünde (≈ 2,4 sn, 100 bin talep) | D | Büyük ofiste yavaşlık | 20.000 talep eşiği | Claude | P2-E ölçümleri | İzleme eşiği aşılınca optimizasyon |
| T-3 | Geri alma (05_rollback) sırasında veri kaybı koruması | D | Yanlış geri almada veri silinir | — | Claude | P2-F raporu | Bu belge için UNVERIFIED; yeniden doğrulanacak |
| T-4 | Viresta hakkı `full` → `restricted` (13.12 → 15.12) nedeni bilinmiyor | D | Demo ofisi kısıtlı | Salt okunur sorgu (sahip bir kez reddetti) | Sahip | 02b çıktıları | Neden belgelendi |
| T-5 | Örnek ortam dosyasında dört ortam değişkeni eksik (sabah özeti, medya temizliği, e-posta servisi tabanı, harita atfı); adlar için kod taraması raporuna bakılır | D | Kurulum hatası | — | Claude | doc-updater taraması | Dosya güncellendi |
| T-6 | UptimeRobot etkin mi | D | Kesinti fark edilmez | Sahip paneli | Sahip | — | Sahip teyidi |
| T-8 | Test borcu: ~45 dosyada kaynak metnini regex ile sınayan testler; 20 güvenlik ve 52 E2E dosyasında koşullu atlama (anahtar / veritabanı / pending migration yoksa sessizce atlanır); üye ekleme ve parola sıfırlama isteği için davranış testi yok | O | Yeşil sonuç gerçek davranışı göstermeyebilir | — | Claude | Ajan sayımı (üst sınır; yürütülmedi) | Kritik yollar için davranış testleri; atlanan test sayısı CI'da raporlanır |
| T-9 | Kesinti izleme 30 dakikada bir tanımlı ama günde bir-iki kez koşuyor | O | Kesinti geç fark edilir | Harici izleme teyidi (T-6) | Sahip, Claude | İş akışı koşu geçmişi | Neden bulundu ya da harici izleme teyit edildi |
| T-10 | Geliştirme bağımlılıklarında 8 açık (1 kritik, dolaylı); canlı bağımlılıklarda 0 | D | Yalnız geliştirme / CI ortamı | — | Claude | `npm audit` 15.12 | Güncelleme PR'ı + CI PASS |
| T-11 | DC-02 hareket testinin ölçüm sınırları: yalnız CSS / Web Animations ile tanımlı zaman tabanlı animasyonların kendi toplam süresi ölçülür. ÖLÇÜLMEZ: JavaScript ile sürülen hareket (zamanlayıcı, kare döngüsü), CSS geçişleri, betikle tekrar tekrar yeniden başlatılan kısa animasyonlar. Kapsam yalnız dokuz yeni kiracı tasarımının ana sayfası ve yalnız masaüstü Chromium | D | Bu yollarla eklenecek sürekli hareket testten geçer | — | Claude | Test dosyası; kod taraması 16.12 (kiracı tasarımlarında betikle yeniden başlatma bulunmadı) | Karar: kabul ya da ek ölçüm (ör. sayfa genelinde hareket taraması) |
| T-12 | Ürün politikası değerlendirmesi (DC-02 kapsamı DIŞINDA): kodda üç sonsuz animasyon var — tanıtım sitesindeki kayan şerit ve iki "yükleniyor" parıltısı. "Hareket 5 sn içinde durur" kuralının bunlara uygulanıp uygulanmayacağı tanımlı değil | D | Erişilebilirlik (sürekli hareket) | Sahip kararı | Sahip, Claude | Kod taraması 16.12 | Politika yazıldı; gerekiyorsa test eklendi |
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
| D-5 | PR #53 açıklamasına test kanıtları — **KAPANDI 15.12.2026** (açıklama güncellendi; PR birleşti) | D | — | — | Claude | PR açıklaması | Sağlandı |
