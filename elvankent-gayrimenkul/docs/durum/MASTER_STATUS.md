# KARAYS · MASTER STATUS

> Tek merkezi durum belgesi. Son güncelleme: **23.12.2026**, ana dal `45f53ec` (PR #119 sonrası).
> Etiketler: **DOĞRULANDI** (belirtilen gün komut, API ya da CI ile görüldü) · **SÜRÜYOR** · **AÇIK** · **BİLİNMİYOR**.
> Bu depo herkese açıktır. Buraya sır, kişisel veri, canlı kayıt sayısı, açık güvenlik ayrıntısı, canlı veritabanının hangi geçişte
> olduğu, hak sahipliği ya da hukuki değerlendirme **yazılmaz**; bunlar sahibin depo dışındaki kayıtlarındadır.

## 1. Proje
| Madde | Durum |
|---|---|
| KARAYS: emlak ofisleri için çok kiracılı SaaS. Ofis web siteleri, ofis yönetim paneli, CRM, platform konsolu | DOĞRULANDI (kod) |
| Hedef: güvenli, sınanmış, belgelenmiş, devredilebilir teknoloji varlığı. Yeni özellik dönemi kapalıdır (K-22) | Sahip kararı |
| Uygulama `elvankent-gayrimenkul/` klasöründe. Ana ve production dalı `claude/elvankent-real-estate-platform-vxq9dj` (`main` yoktur). Bu dala her birleştirme canlı yayını başlatır | DOĞRULANDI 22.12 |
| Depo herkese açık; LICENSE dosyası yok | DOĞRULANDI 22.12 (GitHub API) |

## 2. Teknik yapı
| Madde | Durum |
|---|---|
| Next.js 16.4.6 (App Router), React 19.2.8, TypeScript, Supabase / PostgreSQL 17 (RLS, roller, iki adımlı doğrulama), Vercel, GitHub Actions, Playwright 1.63 | DOĞRULANDI 22.12 (`package.json`) |
| Veritabanı: `supabase/migrations` 31 dosya, `supabase/pending` 47 dosya | DOĞRULANDI 23.12 |
| Bekleyen dosya canlıya **kendiliğinden uygulanmaz**. Her biri `supabase/ops/<modül>/01–05` runbook'uyla, yedek ve sahibin ayrı onayıyla elle uygulanır. PR birleştirmek veritabanını değiştirmez | DOĞRULANDI 22.12 (iş akışları ve derleme günlüğü incelendi) |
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
| Grup 4: alıcının göreceği küçük hatalar (veritabanı değişikliği yok) | #144 → `f184104` |
| Grup 5: sunumdan gelen randevu isteğinin ataması (bir bekleyen dosya), konsolda örnek ofis etiketi | #145 → `f617229` |
| Kişisel veri dosyasında eksik alanlar | #119 → `45f53ec` |

Ayrıntı: [CHANGELOG.md](CHANGELOG.md).

## 4. Test ve yayın
| Madde | Durum |
|---|---|
| CI #775 (#119 dalı, `45f53ec` ile aynı içerik): 6/6. Birim 2674, güvenlik 714, tarayıcı 334 + 121 + 32; başarısız 0, atlanan 5 | DOĞRULANDI 23.12 |
| Atlanan 5 tarayıcı testi bilinçli koşullara bağlıdır (ölçüm testi yalnız istenince, biri yalnız eski şemada, üçü yalnız masaüstünde) | DOĞRULANDI 22.12 (kod) |
| Yayın sonrası 30. ve 60. dakika kontrolleri: sağlık, sayfalar, arama, ilan, hata kayıtları temiz | DOĞRULANDI 23.12 |
| Temiz klonda yalnız belgeler izlenerek kurulum, yerel veritabanı, testler ve derleme (#139) | DOĞRULANDI 23.12 (yerel); yeni barındırılan hesaplarla uçtan uca kurulum denenmedi |
| CI'da birim ve güvenlik testleri sessizce atlanamaz (#96) | DOĞRULANDI |
| Canlıda uygulanmış geçişlerin birebir bileşimi CI'da sınanmaz: CI "hepsi" ve "hiçbiri" uçlarını sınar | Bilinen sınır |
| Bağımsız (üçüncü taraf) güvenlik denetimi yapılmadı | AÇIK |

## 5. Süren işler
| İş | PR |
|---|---|
| Denemedeki ofiste paket değişikliği: kod birleşti (#133); bir bekleyen dosya gerektirir, uygulama durumu depo dışında izlenir | — |
| Tanıtım videosunun yeni sürümü (taslak; yeni ses dosyası bekleniyor) | #146 |
| Platform konsolu görünümü (saklanıyor; karar bekliyor) | #78 |
| Lisans bildirimi (taslak; sahip kararı bekliyor) | #111 |

Kural: sahip iş bitti diyene kadar **denemedeki ofisin paketi değiştirilmez**. Veritabanı işlevi yoksa konsol, denemede kalan ofiste paket değişikliğini kapalı gösterir; ofisi "Aktif" ya da "Ödeme gecikmiş" yapan atama bu kapsamda değildir.

## 6. Değiştirilmeyecek ayarlar
- `enforce_subscription_limits` kapalı kalır (K-05). Sabah özeti gönderim anahtarı kapalı kalır (K-06).
- GitHub Actions ayarları, depo sırları, dal koruma kuralları, gitleaks kuralları, Vercel ve Supabase ayarları onaysız değişmez (K-03, K-08, K-10).
- KARAYS logosu ve `.claude/` klasörü değiştirilmez.

## 7. Bilinen çelişkiler
| Eski kayıt | Güncel durum |
|---|---|
| `docs/KALAN_ISLER.md` (24.11) ve `docs/GELISTIRME_GUNLUGU.md` (25.11) güncel görünür | Tarihsel kayıttır; güncel durum bu klasördedir |
| Eski belgelerdeki test sayıları ve migration sayıları | §2 ve §4 geçerlidir |
