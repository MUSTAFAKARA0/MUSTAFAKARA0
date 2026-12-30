# KARAYS · MASTER STATUS

> Tek güncel durum belgesi. Son güncelleme: **30.12.2026**, ana dal `fd961ac` (PR #186 sonrası). Aynı klasördeki `OPEN_ISSUES.md` ve
> `NEW_CHAT_CONTEXT.md` 23.12.2026'nın **tarihî kaydıdır**; sayı ve durum için bu sayfa geçerlidir.
> Etiketler: **DOĞRULANDI** (belirtilen gün komut, API ya da CI ile görüldü) · **SÜRÜYOR** · **AÇIK** · **BİLİNMİYOR**.
> Bu depo herkese açıktır. Buraya sır, kişisel veri, canlı kayıt sayısı, açık güvenlik ayrıntısı, canlı veritabanının hangi geçişte
> olduğu, hak sahipliği ya da hukuki değerlendirme **yazılmaz**; bunlar sahibin depo dışındaki kayıtlarındadır.

## 1. Proje
| Madde | Durum |
|---|---|
| KARAYS: emlak ofisleri için çok kiracılı SaaS. Ofis web siteleri, ofis yönetim paneli, CRM, platform konsolu | DOĞRULANDI (kod) |
| Hedef: güvenli, sınanmış ve belgelenmiş ürün. Yeni özellik dönemi kapalıdır | Sahip kararı |
| Uygulama `elvankent-gayrimenkul/` klasöründe. Ana ve production dalı `claude/elvankent-real-estate-platform-vxq9dj` (`main` yoktur). Bu dala her birleştirme canlı yayını başlatır | DOĞRULANDI 22.12 |
| Depo herkese açık; kök `LICENSE`: açık kaynak değildir, kullanım izni verilmemiştir | DOĞRULANDI 26.12 |

## 2. Teknik yapı
| Madde | Durum |
|---|---|
| Next.js 16.4.6 (App Router), React 19.2.8, TypeScript, Supabase / PostgreSQL 17 (RLS, roller, iki adımlı doğrulama), Vercel, GitHub Actions, Playwright 1.63 | DOĞRULANDI 22.12 (`package.json`) |
| Veritabanı: `supabase/migrations` 31 dosya, `supabase/pending` 63 dosya; hepsi kuruluyken 91 tablo, 335 işlev ([bugünkü şema](../../supabase/schema/bugunku_sema.sql)) | DOĞRULANDI 30.12 (yerel, taze kurulum) |
| `supabase/pending` dosyası kurulu bir veritabanına **kendiliğinden uygulanmaz**; klasörde durması uygulanmadığı anlamına da gelmez. Her biri `supabase/ops/<modül>/01–05` runbook'uyla, yedek ve sahibin ayrı onayıyla elle uygulanır. PR birleştirmek veritabanını değiştirmez | DOĞRULANDI 22.12 (iş akışları ve derleme günlüğü incelendi) |
| Bağımlılık denetimi: üretimde 0, bütün zincirde 0 bilinen açık | DOĞRULANDI 22.12 (`npm audit`) |

## 3. Tamamlanan aşamalar
| Aşama | PR |
|---|---|
| P0–P3 (temel, abonelik, CRM, görevler, takvim, analitik, MATCH) | #49'a kadar (#1 KARAYS ile ilgisiz, açık) |
| P4 Akıllı Sunum | #52, #53 |
| P5 Talep Radar | #72 |
| P6 ödeme çekirdeği ve abonelik ekranları (çevrimiçi ödeme **kapalı**; sağlayıcı seçilmedi) | #80, #81, #84, #88 |
| Tasarım yenilemesi: ortak temel, tanıtım sayfası, panel, ofis siteleri | #83, #85, #86, #87 |
| Yetki ve oturum düzeltmeleri | #54, #58, #59, #62, #63, #66, #71, #104, #107, #108 |
| Kabul testi düzeltmeleri | #95, #97, #98, #99, #100, #101, #102, #105, #106 |
| Grup 1: 14 PR'ın birleşik yayını | #131 → `ba6fb4f` |
| Grup 2: 4 PR'ın birleşik yayını | #132 → `fd32aa3` |
| Grup 3: 8 PR'ın birleşik yayını | #141 → `1734377` |
| Yasal metinlerde yedek ifadesi, durum belgeleri, SQL başlık yorumu | #142 → `a458777`, #143 → `3df4ddc` |
| Grup 4: küçük arayüz hataları (veritabanı değişikliği yok) | #144 → `f184104` |
| Grup 5: sunumdan gelen randevu isteğinin ataması (bir bekleyen dosya), konsolda örnek ofis etiketi | #145 → `f617229` |
| Kişisel veri dosyasında eksik alanlar | #119 → `45f53ec` |
| 24–29.12: konum gizliliği, form ve kayıt güvenliği, Excel aktarma, "yalnız site ve ilan" kipi, ilan ek alanları, iade kaydı, mahalle verisi, gerçek harita, test ve iş akışı düzenlemeleri | #154–#186 |

Ayrıntı: [CHANGELOG.md](CHANGELOG.md).

## 4. Test ve yayın
| Madde | Durum |
|---|---|
| Son okunan tam ana dal koşusu CI #931: 6/6. Birim 3197, güvenlik 862, tarayıcı 625; başarısız 0, atlanan 7 | DOĞRULANDI 29.12 |
| 23.12'de atlanan 5 tarayıcı testi bilinçli koşullara bağlıdır (ölçüm testi yalnız istenince, biri yalnız eski şemada, üçü yalnız masaüstünde) | DOĞRULANDI 22.12 (kod) |
| Yayın sonrası 30. ve 60. dakika kontrolleri: sağlık, sayfalar, arama, ilan, hata kayıtları temiz | DOĞRULANDI 23.12 |
| Temiz klonda yalnız belgeler izlenerek kurulum, yerel veritabanı, testler ve derleme (#139); 30.12'den beri tek komut: `npm run yerel:kur` | DOĞRULANDI 30.12 (yerel); yeni barındırılan hesaplarla uçtan uca kurulum denenmedi |
| CI'da birim ve güvenlik testleri sessizce atlanamaz (#96) | DOĞRULANDI |
| Canlıda uygulanmış geçişlerin birebir bileşimi CI'da sınanmaz: CI "hepsi" ve "hiçbiri" uçlarını sınar | Bilinen sınır |
| Bağımsız (üçüncü taraf) güvenlik denetimi yapılmadı | AÇIK |
| Eski güvenlik kayıtları (GV-1) tek tek kodla eşleştirildi; sonuç depo dışındadır | 30.12 |

## 5. Süren işler
| İş | PR |
|---|---|
| Denemedeki ofiste paket değişikliği: kod birleşti (#133); bir ek veritabanı paketi gerektirir, uygulama durumu depo dışında izlenir | — |
| Platform konsolu görünümü (saklanıyor; karar bekliyor) | #78 |

Kural: sahip iş bitti diyene kadar **denemedeki ofisin paketi değiştirilmez**. Veritabanı işlevi yoksa konsol, denemede kalan ofiste paket değişikliğini kapalı gösterir; ofisi "Aktif" ya da "Ödeme gecikmiş" yapan atama bu kapsamda değildir.

## 6. Değiştirilmeyecek ayarlar
- `enforce_subscription_limits` kapalı kalır (K-05). Sabah özeti gönderim anahtarı kapalı kalır (K-06).
- GitHub Actions ayarları, depo sırları, dal koruma kuralları, gitleaks kuralları, Vercel ve Supabase ayarları onaysız değişmez (K-03, K-08, K-10).
- KARAYS logosu ve `.claude/` klasörü değiştirilmez.

## 7. Bilinen çelişkiler
| Eski kayıt | Güncel durum |
|---|---|
| Eski belgelerdeki test sayıları ve migration sayıları | §2 ve §4 geçerlidir |
