# KARAYS · DECISIONS (sahip kararları)

> Yalnız sahibin verdiği kararlar. Yeni karar eklenir; eskisi silinmez, değişirse "yerine geçti" diye işaretlenir.
> Kaynak: sahip mesajları (tarih belirtilir). Durum: VERIFIED = sahibin kendi mesajında yazılı.

## A. Onay ve yetki sınırları
| # | Karar | Tarih | Durum |
|---|---|---|---|
| K-01 | Her PR birleştirmesi sahibin ayrı ve açık onayına bağlıdır; CI yeşil olsa da otomatik birleştirme yok | sürekli; son teyit 15.12 | VERIFIED |
| K-02 | Her canlı migration / canlı veritabanı değişikliği ayrı onay ister; öncesinde yedek + 01–02 ön kontrol, sonrasında 04 + 02b | sürekli; son teyit 15.12 | VERIFIED |
| K-03 | Canlı Vercel / Supabase ayarı değiştirilmez; production yayını ve geri alma onaya bağlıdır | 15.12 | VERIFIED |
| K-04 | Depo Private kalır | 15.12 | **Yerine geçti: K-60** |
| K-05 | `enforce_subscription_limits` kapalı kalır; açılmaz, canlıda denenmez | 15.12 | VERIFIED |
| K-06 | Sabah özeti gönderim anahtarı (ortam ayarı) kapalı kalır; gerçek e-posta gönderilmez | 13.12, 15.12 | VERIFIED |
| K-07 | Ücretli servis, abonelik, altyapı satın alınmaz; GitHub Actions harcama limiti değiştirilmez | sürekli | VERIFIED |
| K-08 | GitHub Actions ayarları, depo sırları, dal koruma kuralları değiştirilmez; sır değerleri hiçbir yerde gösterilmez | 15.12 | VERIFIED |
| K-09 | Canlıda gerçek müşteri verisiyle test yapılmaz; canlıda test kaydı oluşturulmaz | sürekli | VERIFIED |
| K-10 | Güvenlik kuralları gevşetilmez; test silinerek / gevşetilerek yeşil üretilmez; gitleaks istisnası eklenmez | sürekli | VERIFIED |
| K-11 | Bir onay başka işleme genişletilemez | 15.12 | VERIFIED |

## B. Sıra ve kapsam
| # | Karar | Tarih | Durum |
|---|---|---|---|
| K-20 | Sıra: P3 → P4 → P5 → P6 → FINAL → EXIT. Önceki kapanmadan sonrakinin kodlamasına geçilmez; tasarım ve araştırma paralel yapılabilir | 15.12 | VERIFIED |
| K-21 | PR #53 ve PR #54 birbirinden bağımsız kalır; birinde çalışırken diğerinin dosyalarına dokunulmaz | 15.12 | Tamamlandı (ikisi de birleşti) |
| K-23 | Kapsam dışı yeni özellik, yeni modül, teknoloji değişimi, gereksiz refactoring yapılmaz; zorunlu olmayan iş BACKLOG'a yazılır | 15.12 | VERIFIED |
| K-24 | AI asistanı ve mobil uygulama kapsam dışındadır | 15.12 (bu belge talebinde belirtildi) | VERIFIED |
| K-26 | Logo / amblem / maskot hak sahipliği hakkında doğrulanmamış beyan yazılmaz; marka tescilli değilse "tescilli" denmez | 13–15.12 | VERIFIED |

## C. Ürün kararları (özet; ayrıntı ilgili teslim raporlarında)
| # | Karar | Tarih | Durum |
|---|---|---|---|
| K-30 | Sabah özeti: Profesyonel + Kurumsal; varsayılan kapalı | 12.12 | VERIFIED |
| K-31 | P2-E: Ekip sekmesi yalnız Kurumsal + sahip/yönetici; küçük örneklem eşiği 5; ilk yanıt yalnız kaydedilmiş müşteri teması; `expected_value` gelir diye gösterilmez | 13.12 | VERIFIED |
| K-32 | Talep sorumlusu değişince otomatik devir kaydı (mevcut etkinlik altyapısında) | 13.12 | VERIFIED |
| K-33 | Yıllık analitik: ofis başına 20.000 talep izleme eşiği (kota değil) | 13.12 | VERIFIED |
| K-34 | P3 MATCH: ±%10 bütçe ayrı bölüm; kur çevrimi yok; müşteriye otomatik mesaj yok; yalnız Profesyonel + Kurumsal; ilk kurulumda toplu bildirim yok; kısıtlı abonelikte yalnız okuma | 13.12 | VERIFIED |
| K-35 | Devir kuralı: görme ≠ devretme ("Tümü" görünürlüğündeki danışman başkasının kaydını devredemez) | 13–14.12 (gün kesin değil) | VERIFIED |
| K-36 | P4 Akıllı Sunum: beş kararın hepsinde B seçeneği + ek şartlar (tahmin edilemeyen anahtar, özetli saklama, iptal, bot sayılmaz, mükerrer bildirim yok, otomatik ticari mesaj yok) | 13–14.12 (gün kesin değil) | VERIFIED — beş kararın içerikleri bu belgede açılmadı (P4 teknik tasarım V2'de) |
| K-37 | Hesap sıfırlama: hedef yönetici / sahip ise yalnız sahip, güncel AAL2 oturumla; MFA sıfırlamada A yöntemi (faktörler silinir, sonra geçici şifre yenilenir); migration yok | 15.12 | VERIFIED |
| K-38 | Yönetici rol düşürme / devre dışı bırakma / çıkarma yetkileri PR #54 kapsamına alınmaz; ayrı güvenlik işi | 15.12 | VERIFIED |
| K-39 | Eski erişim jetonu sınırı gizlenmez; RLS'e oturum denetimi eklenmez | 15.12 | VERIFIED |
| K-40 | CI: taslak PR optimizasyonu, önbellek, yerel tam test desteklenir; kısa yol yalnız aynı kodun güvenilir tam testi varsa, belirsizlikte tam CI | 13–15.12 | VERIFIED |
| K-41 | UptimeRobot etkinse GitHub kesinti izleme 6 saatte bire indirilebilir | 13–14.12 (gün kesin değil) | VERIFIED (koşul teyit edilmedi) |
| K-42 | Sürekli çalışma: ilk aşamada yalnız iki salt okunur otomasyon tasarlanır; hiçbiri kurulmaz; otomatik birleştirme / yayın / migration / ücretli işlem / canlı veri değişikliği kalıcı olarak yasak | 15.12 | VERIFIED |
| K-43 | P6: sağlayıcı ve komisyon araştırılmadan entegrasyon yapılmaz; ağ izni isteyen araştırma onaysız başlatılmaz; doğrulanmamış ücret yazılmaz | 15.12 | VERIFIED |
| D-05 | İptalde dönem sonundan sonra 14 gün salt okunur erişim, ardından askı | 01.11 | **GEÇERSİZ; yerine 06.12.2026 kararı: K-72** |
| K-72 | Abonelik bitince: ödenmiş dönemden sonra ek süre, sonra kısıtlı panel, sonra ziyaretçi sitesi kapalı; denemede ek süre yok. Süreler `paid_grace_days` ve `site_suspend_after_days` ayarındadır. `enforce_subscription_policy` kapalıyken panel kısıtlama söylemez (D-05'in yerine geçer) | 06.12; son teyit 27.12 | VERIFIED |

## D. Çalışma yöntemi
| # | Karar | Tarih | Durum |
|---|---|---|---|
| K-50 | Bağımsız işler paralel; aynı dosyaya / aynı yerel veritabanına eşzamanlı yazma yok; önemli bulgu farklı ajanla doğrulanır | 15.12 | VERIFIED |
| K-51 | Bir bulgu test kanıtı olmadan kapatılmaz; ajan kendi bulgusunu tek başına doğrulanmış sayamaz | 15.12 | VERIFIED |
| K-52 | Rapor biçimi: Görev / Yürüten / Bağımlılık / Dokunulan kaynak / Durum / Entegre mi / Kanıt; sonuçlar PASS / FAIL / SKIPPED / NOT RUN | 15.12 | VERIFIED |
| K-53 | Her görevde önce MASTER_STATUS.md okunur; görev sonunda yalnız değişen bilgi güncellenir; güncel olmayan bilgi VERIFIED yazılmaz | 15.12 | VERIFIED |
| K-54 | Firecrawl araçları kullanılmaz | 13–14.12 (gün kesin değil) | VERIFIED |

## E. 22.12.2026 kararları
| # | Karar | Tarih | Durum |
|---|---|---|---|
| K-60 | Depo, işler bitene kadar herkese açık kalır | 22.12 | VERIFIED |
| K-61 | PR'lar gruplar hâlinde sınanır ve yayımlanır; birleştirme yalnız "Create a merge commit" ile yapılır | 22.12 | VERIFIED |
| K-62 | Denemede paket değişikliği tek veritabanı işleminde olur; iki ayrı bağlantıyla yarış testi yazılır; bekleyen dosya uygulanmadıysa hiçbir veri yazılmaz | 22.12 | VERIFIED |
| K-63 | Her canlı geçiş ayrı onay, taze yedek ve runbook sırasıyla yapılır; bir geçişin onayı diğerini kapsamaz | 22.12 | VERIFIED |
| K-64 | `supabase/demo/` altındaki hiçbir dosya canlıda çalıştırılmaz | 22.12 | VERIFIED |
| K-65 | Denemedeki ofisin paketi, K-62 düzeltmesi tamamlanana kadar değiştirilmez | 22.12 | VERIFIED |
| K-66 | Kişisel veri dosyası (#119) kendi ön koşulu tamamlanana kadar gruplara katılmaz | 22.12 | Tamamlandı: K-70 |

## F. 23.12.2026 kararları
| # | Karar | Tarih | Durum |
|---|---|---|---|
| K-67 | #69, #70, #73–#77 ve #79 birleştirilmeden kapatılır, dalları silinmez; #78, #1, #111 ve #119 açık kalır (#119 için K-70) | 23.12 | VERIFIED |
| K-68 | `trial_plan_change` ayrı onayla ve sahibin belirlediği sırayla uygulanır | 23.12 | VERIFIED |
| K-69 | Yasal metinlerde yedek için "şifreli yedek" denmez; şifrelemeyi depolama sağlayıcısının yaptığı yazılır | 23.12 | VERIFIED |
| K-70 | #119 ön koşulu tamamlandıktan sonra birleştirilir (K-66 ve K-67'nin #119 bölümünün yerine geçer) | 23.12 | VERIFIED |
| K-71 | Sunumu oluşturan danışman müşteriyi göremiyorsa, sunumdan gelen talep ona atanmaz; ofis sahibinde kalır | 23.12 | VERIFIED |
