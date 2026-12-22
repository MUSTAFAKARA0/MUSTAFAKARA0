# KARAYS · MASTER STATUS

> Tek merkezi durum belgesi. Her görevden önce okunur; görev sonunda yalnız değişen satırlar güncellenir.
> Durum etiketleri: **VERIFIED** (belirtilen tarihte komut / sorgu / CI ile doğrulandı) · **IN PROGRESS** · **BLOCKED** · **UNVERIFIED** (kanıt yok ya da eski) · **DEPRECATED**.
> Bu belgeye sır, anahtar değeri, müşteri verisi yazılmaz.

## 0. Düzeltme notu (21.12.2026, ana dal `c6fc043`)
Bu belgenin gövdesi 15.12.2026 durumudur. Aşağıdaki maddeler 21.12.2026'da devir provası sonrası düzeltilmiştir; çelişirse bu bölüm geçerlidir.

| Madde | Durum |
|---|---|
| Canlı migration durumu: koordinatörün 21.12.2026'daki **salt okunur** kontrolüne göre `supabase/pending/` içinde canlıda **eksik** olan yalnız 2 dosya var: `20270329000001_privilege_cleanup.sql` ve `20270607000001_payment_manual_extension.sql`. Diğer pending dosyaları canlıda uygulanmış durumdadır. (Bu belgeyi yazan oturum canlıya bakmadı; kaynak koordinatörün kontrolüdür.) | VERIFIED 21.12 (koordinatör, salt okunur); belge yazarı doğrulamadı |
| `supabase/pending` dosya sayısı 29 değil, depoda **39** (`supabase/migrations`: 31) | VERIFIED 21.12 (depo) |
| Depo görünürlüğü: **herkese açık (lisans kararı bekliyor)**. Depoda LICENSE dosyası yok; lisans seçimi ürün sahibinin kararıdır. Bölüm 1, bölüm 11 ve Ç-1 bu nedenle eskimiştir ("Private" yazan yerler yanlıştır). | VERIFIED 21.12 (GitHub API: `visibility=public`, `license=null`) |
| Üretim bağımlılığında **1 orta düzey** açık: `semver`, `sharp` üzerinden. Bölüm 8 "canlı bağımlılıklarda 0" artık yanlıştır. Geliştirme zincirinde ek olarak 1 kritik, dolaylı (`cross-spawn`) bulgu vardır. | VERIFIED 21.12 (`npm audit`) |

## 13. Son güncelleme
15.12.2026 22:55 UTC (16.12 01:55 TSİ) · ana dal `d629b9b` · hazırlayan: Claude oturumu (GitHub API, Vercel API, yerel depo, canlıda salt okunur sorgular).

## 1. Projenin kısa tanımı
| Madde | Durum |
|---|---|
| KARAYS: emlak ofisleri için çok kiracılı (multi-tenant) SaaS. Bölümler: ofis web siteleri, ofis yönetim paneli, CRM, platform yönetimi | VERIFIED (kod) |
| Hedef: 5 Şubat 2027'ye kadar güvenli, test edilmiş, belgelenmiş, devredilebilir teknoloji varlığı | VERIFIED (sahip kararı) |
| Depo `MUSTAFAKARA0/MUSTAFAKARA0`, herkese açık (lisans kararı bekliyor; bkz. bölüm 0); uygulama `elvankent-gayrimenkul/` klasöründe; ana (production) dal `claude/elvankent-real-estate-platform-vxq9dj` | VERIFIED 21.12 (GitHub API) |

## 2. Güncel teknik mimari
| Madde | Durum |
|---|---|
| Next.js 16.4.6 (App Router), React 19.2.8, TypeScript 5, `@supabase/supabase-js` 2.x, Playwright 1.63 | VERIFIED (`package.json`, `d3c0e45`) |
| Supabase / PostgreSQL 17.6; RLS, rol tabanlı erişim, `agent_scope` görünürlüğü, MFA | VERIFIED (canlı salt okunur sorgu 13–15.12) |
| Barındırma Vercel (production = ana dal); yedekler GitHub Actions `elvankent-backup` ile | VERIFIED 15.12 |
| Veritabanı değişiklikleri: `supabase/migrations` (31 dosya) + `supabase/pending` (29 dosya; 21.12'de 39 — bkz. bölüm 0); canlıya `supabase/ops/<modül>/01–05` runbook'larıyla, elle ve onayla uygulanır | VERIFIED (depo) |
| Canlı şema sürümü `karay_schema_version()` = `20261018000001`; pending modüller sürümü değiştirmez | VERIFIED 15.12 |
| Envanter: 70 tablo, 246 fonksiyon, 22 API yolu | UNVERIFIED (önceki rapor; bu oturumda yeniden sayılmadı) |
| Sunucu işlemi sayısı 150 (yetki envanteri tam okundu) | VERIFIED 15.12 (ajan envanteri; bağımsız sayım yok) |
| Üst düzey belgeler (`ARCHITECTURE`, `SETUP`, `ADMIN_GUIDE`, `GELISTIRME_GUNLUGU`, `KALAN_ISLER`) MATCH / Sunum / görev / analitik modüllerini anlatmıyor | VERIFIED 15.12 (doc-updater taraması) → OPEN_ISSUES D-1 |

## 3. Tamamlanan işler (ayrıntı: CHANGELOG.md)
| Madde | Durum |
|---|---|
| P0, P1 (A–D), P2-0, P2-A, P2-B: birleşti ve canlıda | UNVERIFIED (önceki oturum raporları; bu belge için yeniden doğrulanmadı) |
| P2-D kriterler, P2-C1 görevler/Bugün, P2-C2 takvim/sabah özeti, P2-E analitik + etkinlik güvenliği, P2-F müşteri devri: birleşti ve canlıda | VERIFIED (sahip 04 / 02b çıktıları 12–13.12) |
| P3-1 MATCH çekirdeği, devir kuralı (assignment_scope), P3-2 eşleşme olayları: birleşti ve canlıda → P3 kapandı | VERIFIED 15.12 |
| P4-1 Akıllı Sunum veritabanı katmanı: PR #52 birleşti (`d3c0e45`), canlıda; 12/12 fonksiyon özeti kodla aynı | VERIFIED 15.12 |
| Yazı tipi lisansları (PR #50), CI tasarrufu 1/2 (PR #51) | VERIFIED 15.12 |

## 4. Devam eden işler
| Madde | Durum |
|---|---|
| P4-2 ziyaretçi sayfası — PR #53 birleşti (`d629b9b`, 15.12 22:13 UTC); birleştirme sonrası CI 6/6 PASS (22:51 UTC) | VERIFIED 15.12 |
| Yönetici → yönetici hesap devralma düzeltmesi — PR #54 birleşti (`086fdcc`, 15.12 20:18 UTC); birleştirme sonrası CI 6/6 PASS | VERIFIED 15.12 |
| CI kısa yolu (tasarruf 2/2): yarış durumu açık; yeniden tasarım aşamasında, yerel dal `claude/karays-ci-shortpath`, PR yok | IN PROGRESS |
| Teknik devir dosyası (12 belge) | IN PROGRESS (envanter ve kanıt toplandı; belgeler yazılmadı) |
| P5 Talep Radar mimari taslağı, P6 ödeme sağlayıcı ön araştırması | IN PROGRESS (yalnız tasarım; kodlama yasak) |
| Sürekli çalışma mimarisi (iki salt okunur otomasyon) | IN PROGRESS (öneri yazıldı; kurulum yok) |

## 5. Açık PR'lar
| PR | Dal · commit | Durum |
|---|---|---|
| #53 P4-2 Akıllı Sunum | birleşti → `d629b9b` | VERIFIED 15.12 — birleştirme öncesi CI (`799b420`, güncel ana dalla) 6/6 PASS; Vercel production READY; son 1 saatte çalışma zamanı hatası yok. Birleştirme sonrası CI 6/6 PASS |
| #54 hesap devralma düzeltmesi | birleşti → `086fdcc` | VERIFIED 15.12 — birleştirme öncesi ve sonrası CI 6/6 PASS; Vercel READY. Bağımsız inceleme (kod okuması): 0 kritik / 0 yüksek / 1 orta / 3 düşük; ilk inceleme veritabanına bağlanamadı, eksik katalog doğrulaması sonradan YEREL veritabanında yapıldı (canlıda yinelenmedi). Migration yok |
| #1 BREAKLINE (Godot oyunu) | `claude/breakline-android-game-5d5qgz` | UNVERIFIED — KARAYS ile ilgisi yok; kapsam dışı, dokunulmadı |

## 6. Güvenlik durumu (ayrıntı: OPEN_ISSUES.md)
| Madde | Durum |
|---|---|
| Canlıda RLS'si kapalı tablo 0; paket matrisi 48 satır; koruma tetikleyicisi 16 | VERIFIED 15.12 (02b) |
| `enforce_subscription_policy=true`, `enforce_feature_matrix=true`, `enforce_subscription_limits=false`, `require_platform_admin_mfa=true` | VERIFIED 15.12 (canlı salt okunur) |
| Yönetici → yönetici hesap devralma: düzeltme canlı kodda (`086fdcc` yayında) | VERIFIED 15.12 (yayın + CI). Canlıda reddin gerçekleştiği yazma testiyle sınanmadı: NOT RUN (sentetik ofisle tek test, sahip onayı ister) |
| Yönetici, başka yöneticiyi düşürebiliyor / devre dışı bırakabiliyor / çıkarabiliyor | VERIFIED (yerelde yürütüldü) — AÇIK, migration ister |
| Eski erişim jetonu süresi dolana kadar API'de çalışıyor | VERIFIED (yerel) — kabul edilmiş sınır; canlı jeton süresi UNVERIFIED |
| Canlıda fazla tablo yetkileri (anon INSERT `platform_leads`; authenticated TRUNCATE) | VERIFIED 15.12 — düşük |
| Bulgu doğrulama tablosu: 4 yürütülerek doğrulandı, 4 kısmen, 6 doğrulanmadı, 5 yanlış pozitif / düzeltilmiş | VERIFIED (tablo `bulgu-dogrulama-tablosu.md`) |
| Üye eklerken dönen sonuç, girilen e-postanın platformda kayıtlı olup olmadığını ekip yöneticisine ele veriyor | VERIFIED 15.12 (iki ajan, kod okuması; yürütülmedi) — AÇIK |
| Yerel katalogda ziyaretçi rolünün `platform_leads` üzerinde yazma / silme / boşaltma ve `platform_settings` üzerinde güncelleme yetkisi; üye rolünün 18 tabloda boşaltma yetkisi (RLS satır yazımını engelliyor) | VERIFIED 15.12 (yerel katalog); canlıda tam liste UNVERIFIED |
| Bağımsız (üçüncü taraf) güvenlik denetimi | UNVERIFIED — yapılmadı; ajan incelemeleri bağımsız denetim değildir |

## 7. Test ve CI durumu
| Madde | Durum |
|---|---|
| Ana dal birleştirme sonrası CI: `086fdcc` 6/6 PASS; `d629b9b` 6/6 PASS (ağaç, PR'da sınanan `799b420` ağacıyla birebir aynı) | VERIFIED 15.12 |
| Son tam CI sayıları (PR #53 `799b420`, iki PR birleşik): birim 1732 PASS / 0 FAIL / 0 SKIPPED; güvenlik + RLS 443 PASS; E2E 238 + 118 PASS (4 + 1 SKIPPED); eski şema PASS | VERIFIED 15.12 (CI günlükleri) |
| PR #54 CI (`02d1866`): birim 1717; güvenlik + RLS 443; E2E 228 + 118 PASS; hesap sıfırlama E2E 8 ve güvenlik 5 testi CI'da koştu | VERIFIED 15.12 |
| CI işleri: changes, quality, database (1/2), database (2/2), database-legacy-schema, ci-gate (zorunlu). Tam tur ortalama 72,7 faturalı dakika (10 koşu ölçümü) | VERIFIED 15.12 |
| GitHub Actions: 15 $ harcama limiti; 15.12 akşamına dek yaklaşık 776 dk kullanıldı (sonraki koşular hariç) | UNVERIFIED (kısmi ölçüm; güncel toplam hesaplanmadı) |
| Yerel yığın (Docker / Supabase): 19:43 UTC'de kapalıydı (kapsayıcı yeniden başlamış); 20:28 UTC'de yeniden açıldı | VERIFIED 15.12 |

## 8. Açık riskler
| Risk | Durum |
|---|---|
| CI kısa yolundaki yarış (denetim betiği sınanan ağaçtan çalışıyor) — tasarruf 2/2 bu kapanmadan birleşemez | VERIFIED (S11 yerelde üretildi) |
| GitHub dakika bütçesi: limit dolarsa CI ay başına kadar durur | VERIFIED (13–15.12'de yaşandı) |
| Canlı geri yükleme provası en son 01.11 yedeğiyle doğrulandı; pending modül tabloları o yedekte yok | VERIFIED 15.12 (belge taraması) |
| Geri yükleme provası bayrağının ve eski depolama (R2) geri yükleme anahtarının durumu okunamıyor (GitHub sır / değişken uçları kapalı) | BLOCKED (sahip paneli) |
| Denetim kayıtları 730 günde temizleniyor (`media-cleanup` rotası); PR #54 kuralında geçmişi silinen üye "ayrıcalıklı" sayılır → 2 yıl sonra sıfırlamalar yalnız sahibe kalır | VERIFIED 15.12 (kod) — kullanılabilirlik riski |
| Kesinti izleme iş akışı 30 dakikada bir tanımlı, ama kayıtlarda günde bir-iki koşu var; 14–15.12 koşuları harcama limiti nedeniyle başlamadı, 15.12 20:27 elle koşu PASS | VERIFIED 15.12 (koşu geçmişi); seyrek çalışmanın nedeni UNVERIFIED |
| Geliştirme bağımlılıklarında 8 açık (1 kritik, dolaylı); üretim bağımlılığında 1 orta (`semver`, `sharp` üzerinden) | VERIFIED 21.12 (`npm audit`; 15.12'de canlıda 0 yazıyordu) |
| Viresta ofisinin hakkı 13.12'de `full`, 15.12'de `restricted` göründü; nedeni araştırılmadı | UNVERIFIED |
| UptimeRobot'un etkin olduğu | UNVERIFIED (sahip teyidi bekleniyor) |
| Ödeme sağlayıcı ücretleri: hiçbir Türk sağlayıcı rakamı resmî kaynaktan doğrulanmadı | UNVERIFIED |

## 9. Yol haritası ve bağımlılıklar
| Adım | Durum |
|---|---|
| P0–P3 | VERIFIED (tamam; P0–P2-B için bkz. bölüm 3 notu) |
| P4 Akıllı Sunum: P4-1 canlıda; P4-2 birleşti ve yayında (`d629b9b`). Birleştirme sonrası CI PASS. Kapanış için kalan: sahibin panel kontrolü ve kapanış onayı | IN PROGRESS |
| CI tasarrufu 2/2 → P4 kapanışından sonra, yarış kapanmadan olmaz | BLOCKED (tasarım) |
| P5 Talep Radar → P4 kapanmadan kodlanmaz; teknik tasarım + sahip onayı gerekir | BLOCKED (sıra) |
| P6 Ticari Hazırlık → P5 kapanmadan kodlanmaz; sağlayıcı araştırması ağ izni ister | BLOCKED (sıra + izin) |
| FINAL teknik denetim → P6 sonrası; yeni özellik dönemi kapanır | BLOCKED (sıra) |
| EXIT satış ve devir hazırlığı | BLOCKED (sıra; hazırlık belgeleri IN PROGRESS) |

## 10. Kullanıcı kararları
Bkz. DECISIONS.md (tek kaynak).

## 11. Kesinlikle değiştirilmemesi gereken ayarlar
| Ayar | Durum |
|---|---|
| Depo görünürlüğü: herkese açık (lisans kararı bekliyor) | VERIFIED 21.12 |
| `enforce_subscription_limits` = kapalı (açılmayacak, denenmeyecek) | VERIFIED 15.12 |
| Sabah özeti gönderim anahtarı (ortam ayarı): eklenmeyecek / kapalı; otomatik e-posta gönderimi yok | UNVERIFIED (15.12 akşamı yeniden bakılmadı; son kontrol P2-C2 kapanışı) |
| GitHub Actions ayarları, depo sırları, dal koruma kuralları: değiştirilmez | VERIFIED (sahip kararı K-08; ayarların güncel değeri okunmadı) |
| Vercel production ayarları; ziyaretçi sunum sayımının gizli anahtarı tanımlı (gizli işaretli, yalnız production) — değiştirilmez | VERIFIED 15.12 (tanım ve ortam; değer görünmez) |
| Gitleaks kuralları ve `.gitleaksignore`: değiştirilmez | VERIFIED (sahip kararı K-10) |
| KARAYS logosu; `.claude/` klasörü: değiştirilmez | VERIFIED (sahip kararı) |

## 12. Satış ve devir hazırlığı
| Madde | Durum |
|---|---|
| Kod ölçümü: 143.595 satır; kopyalar hariç 134.928 (eski 137.503 değeri geçersiz) | VERIFIED (önceki ölçüm, commit ve yöntem Ek 2/3'te) |
| 14 yazı tipi ailesi OFL lisans dosyaları depoda (PR #50); `docs/UCUNCU_TARAF_VARLIKLAR.md` | VERIFIED 15.12 |
| 27 npm paketi lisans araştırması, sharp/libvips LGPL yükümlülüğü, combine-errors MIT kanıtı | UNVERIFIED (araştırma yapıldı; devir dosyasına işlenmesi bu oturumda doğrulanmadı) |
| Logo, amblem, maskot hak sahipliği | UNVERIFIED — sahip beyanı / belge yok; devredilebilir diye işaretlenmez |
| Marka tescili | UNVERIFIED — tescil kaydı görülmedi; "tescilli" yazılmaz |
| Şirket | UNVERIFIED — kurulu şirket bilgisi yok; kuruluş kararı sahibe ait |
| Alan adı sahipliği (karays.com) | UNVERIFIED — kayıt belgesi görülmedi |
| Depo ~11–12.12.2026'ya kadar herkese açıktı (çatal 0, yıldız 0 ölçülmüştü) | VERIFIED (önceki sorgu) — devir dosyasına not düşülmeli |
| 12 devir belgesi | IN PROGRESS (yazılmadı) |

## 14. Bir sonraki yapılacak işler
1. P4 kapanışı: sahibin panel kontrolü ve kapanış onayı.
2. Durum belgeleri için ayrı PR (sahip onayı) → ana dalda doğrulama → günlük salt okunur durum kontrolü görevi.
3. YK-A / YK-B (yönetici → yönetici rol / üyelik) için migration tasarımı + test hazırlığı (sahip kararı gerekir).
4. CI kısa yolu yeniden tasarımı: gönderim tarafında doğrulama + izole test + rapor (PR yok).
5. Uygulama katmanı A1–A4 bulguları için eksik testler.
6. Teknik devir belgeleri; P6 sağlayıcı araştırması için ağ izni talebi.

## Çelişki kayıtları (karar verilmedi; sahibe sunulur)
| # | Eski kayıt | Yeni kayıt |
|---|---|---|
| Ç-1 | `docs/GELISTIRME_GUNLUGU.md` başlığı: "Depo herkese açıktır" (25.11) | GitHub API 15.12: `visibility=private`; 21.12: `visibility=public`, `license=null` (güncel durum: herkese açık) |
| Ç-2 | `docs/KALAN_ISLER.md` (24.11): production `6d84bae`, çalışma dalı `claude/karays-refocus-…` | 15.12: production `d3c0e45`, dal `claude/elvankent-real-estate-platform-vxq9dj` |
| Ç-3 | `docs/KARAYS_GELISTIRME_PLANI.md` (08.11): "canlı DB 39 migration" | Depoda 31 migration + 29 pending dosyası; canlıdaki uygulanmış sayı bu oturumda sayılmadı |
| Ç-4 | 15.12 master prompt: "birim 1.655, güvenlik 413/413" | Son CI: birim 1714, güvenlik + RLS 438 |
| Ç-5 | bulgu tablosu B5: "`purge_old_audit_logs` cron rotasından çağrılıyor" | Bağımsız inceleme: "çağıran cron yok". Kod: `src/app/api/cron/media-cleanup/route.ts:164` çağırıyor (730 gün) |
| Ç-6 | 13.12 02b: Viresta `full / yazma=true` | 15.12 02b: Viresta `restricted / yazma=false` |
