# KARAYS · CHANGELOG

> Önemli değişiklikler, yeniden eskiye. Eski kayıt silinmez. Durum etiketleri MASTER_STATUS ile aynı.
> "Test kanıtı" sütununda yalnız görülmüş sonuç yazılır; görülmemişse "bu belge için doğrulanmadı" denir.
> 12.12.2026 öncesi için ayrıntılı kayıt: `docs/GELISTIRME_GUNLUGU.md` (25.11'e kadar) ve aşama teslim raporları.

## 23.12.2026
| PR / commit | Açıklama | Test kanıtı | Durum |
|---|---|---|---|
| PR #144 | Grup 4: davet penceresi başlığı, 404 süs yazısı, sahte "kaydedilmemiş değişiklik" uyarısı, işlem kaydı etiketleri, EKR-4 testinin süresi | Sonuç PR'dadır | Bu belgeyle birlikte birleşir |
| PR #143 → `3df4ddc` | `20270614000004` başlık yorumu ve iki belgedeki yedek ifadesi (kod değişikliği yok) | Birleştirme öncesi CI #762 6/6 (birim 2632, güvenlik 700, tarayıcı 334 + 121 + 32) | Birleşti |
| PR #142 → `a458777` | Yasal metinlerde yedek ifadesi (K-69), durum belgeleri | Birleştirme öncesi CI #758 6/6; ilk ve 30. dakika temiz | DOĞRULANDI |
| PR #141 → `1734377` | Grup 3: #133–#140. Denemede paket değişikliği tek işlemde (bir bekleyen veritabanı dosyası), bağlantı formu kuralı, site içi yönlendirme kuralı, erişilebilirlik, yerel gösterim ofisi, devir ve durum belgeleri, MR-E02 testi | Birleştirme öncesi CI #755 6/6; sonrası #756 6/6 (birim 2630, güvenlik 700, tarayıcı 334 + 121 + 32); 30. ve 60. dakika temiz | DOĞRULANDI |
| #69, #70, #73–#77, #79 | Eski tasarım PR'ları birleştirilmeden kapatıldı; dalları duruyor | — | Kapatıldı |

## 22.12.2026
| PR / commit | Açıklama | Test kanıtı | Durum |
|---|---|---|---|
| PR #132 → `fd32aa3` | Grup 2: #113, #122, #124, #130. Dört bekleyen veritabanı dosyası ve dövizli / 0 fiyatlı ilanda fiyat düşüşü gösterimi | Birleştirme öncesi CI #735 6/6; sonrası #736 6/6 (birim 2605, güvenlik 690, tarayıcı 331 + 121 + 32); 30. ve 60. dakika temiz | DOĞRULANDI |
| PR #131 → `ba6fb4f` | Grup 1: #109, #114–#118, #120, #121, #123, #125–#129. Türkçe arama, adresi olmayan ofis bağlantıları, konsol abonelik ekranı, alt bilgi kontrastı, fiyat uyarısı, takvim ve form onayı, belgeler | Ana dal CI #734 6/6; 30. ve 60. dakika temiz | DOĞRULANDI |
| PR #108 → `6bcc0eb`, #112 → `8c30f21` | Üyeye şifre belirleme bağlantısı; paylaşım bağlantısı başka ofisin adresini kullanmaz | CI geçti (birleştirme kapısı) | Birleşti |

## 16–21.12.2026 (özet)
| PR | Açıklama |
|---|---|
| #58, #59, #62, #63, #65, #66, #71, #104, #107 | Yetki, davet, oturum çerezi, hata ucu, bağımlılık ve ortam değişkeni düzeltmeleri |
| #72 | P5 Talep Radar |
| #80, #81, #84, #88 | P6 ödeme çekirdeği, abonelik ve konsol ödeme ekranları (çevrimiçi ödeme kapalı) |
| #68, #83, #85–#87, #89–#92 | Tasarım temeli, tanıtım, panel, ofis siteleri; hareket altyapısı ve lisans bildirimleri |
| #82, #93–#95, #97–#103, #105, #106, #110 | Kabul testi, SEO ve ekran düzeltmeleri |
| #55–#57, #60, #61, #64, #67, #96 | Durum belgeleri, CI kararlılığı, test yapısı |

## 15.12.2026
| Saat (UTC) | PR / commit | Açıklama | Test kanıtı | Durum |
|---|---|---|---|---|
| 22:13 | PR #53 → `d629b9b` | P4-2 Akıllı Sunum ziyaretçi sayfası birleşti (güncel ana dalla birleştirilmiş `799b420` üzerinden) | Birleştirme öncesi CI 6/6 PASS: birim 1732, güvenlik + RLS 443, E2E 238 + 118 (5 SKIPPED); birleşen ağaç sınanan ağaçla aynı; Vercel READY; son 1 saatte çalışma zamanı hatası yok. Birleştirme sonrası CI 6/6 PASS (22:51) | VERIFIED |
| 20:28 | yerel ortam / izleme | Yerel test yığını yeniden açıldı; kesinti izleme iş akışı elle koşturuldu | İzleme koşusu PASS | VERIFIED |
| 20:25 | yedek | Zamanlanmış yedek koştu | Koşu PASS (bütünlük ayrıca doğrulanmadı) | VERIFIED |
| 20:18 | PR #54 → `086fdcc` | Yönetici → yönetici hesap devralma düzeltmesi birleşti; migration yok | Birleştirme öncesi CI 6/6 PASS (birim 1717, güvenlik + RLS 443, E2E 228 + 118); birleştirme sonrası CI 6/6 PASS; Vercel READY; çalışma zamanı hatası yok. Canlıda yazma testi NOT RUN | VERIFIED |
| 19:38 | PR #54 `02d1866` | Yönetici → yönetici hesap devralma düzeltmesi PR olarak açıldı: hedef yönetici / sahipse yalnız AAL2 sahip; rol geçmişi kuralı; MFA sıfırlamada şifre de yenilenir; migration yok | Yerel: birim 1717 PASS, güvenlik 8 PASS, E2E 8/8 PASS; MR-E01 düzeltmesiz FAIL. Bağımsız inceleme 0 kritik / 0 yüksek (kod okuması; yerel veritabanı doğrulaması yok) | VERIFIED (20:18'de birleşti) |
| 19:30 | PR #53 `1eb279a` | P4-2: istek zaman aşımı `AbortController` ile (eski tarayıcı uyumu) | CI 6/6 PASS (birim 1714; RLS 438; E2E 230 + 118); sunum testleri masaüstü + telefon projelerinde koştu; eski tarayıcıda NOT RUN | VERIFIED (22:13'te birleşti) |
| ~18:40 | PR #53 `bdf5a34` | P4-2: çift gönderim kilidi, başarı iletisine odak, `/api/sunum` kiracı denetimi kapalı-varsayılan | CI 6/6 PASS (birim 1714; RLS 438; E2E 230 + 118; eski şema 31); yerel tam E2E 348 PASS / 5 SKIPPED | VERIFIED |
| ~18:00 | PR #53 `5abdec2` | P4-2: randevu isteği sürerken pencere kapanmaz (telefonda çift dokunma hatası; CI yakaladı) | CI 6/6 PASS | VERIFIED |
| akşam | Vercel | Sahip, ziyaretçi sunum sayımı için gereken gizli ortam değişkenini ekledi (gizli olarak işaretli, yalnız production ortamında); bir sonraki yayında devreye girer | Tanım ve ortam API ile görüldü; değer görünmez | VERIFIED |
| 17:25–17:50 | canlı · `presentations` | P4-1 veritabanı katmanı canlıya uygulandı (5 parça); yedek #113 önce alındı | 12/12 fonksiyon özeti kodla aynı; kayıt sayımları geçiş öncesiyle birebir aynı; paket matrisi 48 satır; RLS'siz tablo 0 | VERIFIED |
| 17:21 | PR #52 → `d3c0e45` | P4-1 Akıllı Sunum: güvenli bağlantı, ziyaretçi uçları, olaylar | Birleştirme sonrası CI PASS; Vercel READY | VERIFIED |
| 16:31 | PR #50 → `1a4fbb1` | Yazı tipi OFL lisansları + `docs/UCUNCU_TARAF_VARLIKLAR.md` | CI PASS | VERIFIED |
| 16:29 | PR #51 → `5df1b0b` | CI tasarrufu 1/2: taslak PR'da ağır işler koşmaz; KI-23 provası koşullu | CI PASS | VERIFIED |
| ~14:30–16:00 | canlı · `match_events` | P3-2 canlıya uygulandı (6 parça; 1. parça ayrı, 2–6 sahibin Supabase onayıyla) → P3 kapandı | Parça sonu özet kontrolleri; son kontrol ve 02b | VERIFIED |
| 14:16 | PR #49 → `e62fe60` | P3-2: MATCH olayları, bildirim, işaretler | CI PASS | VERIFIED |
| ~13:30 | canlı · `assignment_scope` | Devir kuralı canlıda: kural özeti `1327ffd1…`, üç tetikleyici; yedek #112 (14:12) sonraki geçiş için | 04 satır 1 TAMAM; 02b öncekiyle birebir | VERIFIED |
| 12:56 | PR #47 → `7137746` | Atama yetkisi: görme ≠ devretme | CI PASS | VERIFIED |
| 12:49 | PR #48 → `a9ccdd2` | MN-02 testi saat damgasından bağımsız (CI #418 düşmüştü) | CI PASS | VERIFIED |
| gün içi | canlı · `match_core` | P3-1 eşleştirme fonksiyonları canlıda (4 fonksiyon, invoker) | 04 TAMAM; kayıt sayımları geçiş öncesiyle aynı | VERIFIED |
| gün içi | GitHub | Actions yeniden açıldı; 15 $ harcama limiti (sahip) | İş akışları koşuyor | VERIFIED |
| gün içi | Supabase bağlayıcı | Doğru organizasyona ("gayrimenkul") bağlandı; salt okunur sorgular oturumdan çalışıyor, yıkıcı komutlar sahibe onay soruyor | Proje listesinde göründü | VERIFIED |
| gün içi | bulgu (kod değişmedi) | Yönetici başka yöneticiyi düşürebiliyor / devre dışı bırakabiliyor / çıkarabiliyor | `sec/rol-deney.mjs` yerelde yürütüldü | VERIFIED — #58 ile kapandı |
| gün içi | bulgu (kod değişmedi) | CI kısa yolunda yarış: denetim betiği sınanan ağaçtan çalışıyor | Doğrulayıcı S11'i yerelde üretti | VERIFIED — AÇIK (C-1); yerel dal birleşmedi |

## 13.12.2026
| PR / commit | Açıklama | Test kanıtı | Durum |
|---|---|---|---|
| PR #46 → `b30d736` (19:32) | P3-1: MATCH çekirdeği (yalnız okuma) | CI PASS (birleştirme sonrası CI #418'de MN-02 düştü → PR #48) | VERIFIED |
| canlı · `customer_assign` | `crm_assign_customer` canlıda (özet `e2ea784b…`, invoker) | 04 TAMAM; 02b aynı | VERIFIED |
| PR #45 → `34720e2`, PR #44 → `e63ad27` (16:41) | P2-F: müşteri devri tek işlem; CI süresi, KARAY-29, saat testleri, geri alma koruması | CI #415 altı kontrol PASS (sahip ChatGPT ile teyit etti) | VERIFIED |
| PR #43 → `5ee7025` | KARAY-29 testi kayan öğeleri iletiye yazar | bu belge için doğrulanmadı | UNVERIFIED |
| canlı · `crm_analytics` (B) | Analitik fonksiyonları canlıda (3 parça) | B_04 TAMAM; 48 satır; 02b aynı | VERIFIED |
| canlı · `activity_integrity` (A) | Etkinlik bütünlüğü + devir kaydı tetikleyicisi; yürürlük anı 2026-12-13 13:08:41 UTC | A_04 TAMAM; 02b aynı | VERIFIED |
| PR #42 → `788e696` (11:58) | P2-E: CRM analitik, talep devri kaydı, etkinlik güvenliği | CI #402 PASS; birleştirme sonrası CI #403 beş iş PASS | VERIFIED |
| PR #41 → `f2fef05` (08:31) | DG-06 testi saatten bağımsız (CI #394 düşmüştü) | Birleştirme sonrası CI #399 PASS | VERIFIED |
| canlı · `calendar_digest` | P2-C2 tercih + gönderim kaydı tabloları; `notify.morning_digest` yalnız Pro + Kurumsal; paket satırı 46 → 48 | 04 TAMAM | VERIFIED (tarih 12–13.12) |
| PR #40 → `d1f22c2` | P2-C2: takvim + sabah özeti (özet KAPALI) | Birleştirme sonrası CI #394 FAIL (DG-06, saate bağlı test) → PR #41 ile giderildi | VERIFIED |

## 12.12.2026 ve öncesi (bu oturumda görülen kayıtlar)
| PR / commit | Açıklama | Test kanıtı | Durum |
|---|---|---|---|
| canlı · `tasks_today` | P2-C1 görev / geçmiş / bildirim tabloları | 04 TAMAM; 02b aynı | VERIFIED (gün kesin değil) |
| PR #39 → `568529e` | P2-C1: görevler, Bugün, uygulama içi bildirim | CI #388 PASS; birleştirme sonrası CI #389 beş iş PASS | VERIFIED |
| canlı · `search_criteria` | P2-D kriter tabloları (parçalı uygulandı) | 04 TAMAM; ofis hakları kontrolü | VERIFIED (gün kesin değil) |
| PR #38 → `2605de9` | P2-D: yapılandırılmış talep kriterleri | CI #381 PASS; birleştirme sonrası CI #382 PASS | VERIFIED |
| ~11–12.12 | Depo herkese açıktan Private'a alındı | 15.12 API: private | VERIFIED (geçiş günü kesin değil) |
| PR #1–#37 | P0, P1 (A–D), P2-0, P2-A, P2-B ve öncesi | bu belge için doğrulanmadı; bkz. `docs/GELISTIRME_GUNLUGU.md` ve teslim raporları | UNVERIFIED |
