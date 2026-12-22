# KARAYS · OPEN ISSUES

> Kapatılmamış işler. Son güncelleme: **22.12.2026** (`fd32aa3`). Depo herkese açık olduğu için **açık güvenlik bulgularının ayrıntısı burada
> yazılmaz**; sahibin depo dışındaki kayıtlarındadır. Güvenlik bildirimi için depo sahibine özel kanaldan ulaşın, issue açmayın.
> Öncelik: Y (yüksek) · O (orta) · D (düşük).

## Açık
| # | Sorun | Önc. | Kapanış kriteri |
|---|---|---|---|
| G-1 | Güvenlik: bekleyen veritabanı geçişleri sahibin onayıyla, tek tek uygulanacak | Y | Her runbook'un `04` adımı temiz |
| G-2 | Bağımsız (üçüncü taraf) güvenlik denetimi yapılmadı | O | Rapor ya da devir dosyasında açık beyan |
| A-1 | Denemedeki ofisin paketi değişince süre 14 güne dönebilir (#120 boşluğu daralttı) | O | #133 birleşir ve bekleyen dosyası uygulanır |
| A-2 | Bitmiş denemeyi yenileme ile deneme bitişi uzatma aynı ana denk gelirse son yazan geçerli olur | D | Kabul ya da ayrı düzeltme |
| F-1 | Düşüşü olan dövizli ilanın yalnız para birimi TL'ye çevrilirse eski veritabanı kuralı yanlış "Fiyat düştü" gösterebilir | D | `price_drop_rule` uygulanır |
| B-1 | `20270614000004` dosyasının başlık yorumu "başka bekleyen dosyaya bağlı değildir" diyor; doğrusu: `password_flag` ön koşuldur (runbook doğru denetler) | D | Yorum düzeltilir |
| C-1 | CI kısa yolu (aynı kodun yeniden sınanmaması) kullanılmıyor; yeniden tasarım gerekir | D | Karar |
| C-2 | Kesinti izleme iş akışı 30 dakikada bir tanımlı ama daha seyrek koşuyor | O | Neden bulunur ya da harici izleme teyit edilir |
| T-1 | Geri yükleme provası güncel yedek ve yeni modül tablolarıyla yinelenmedi | Y | Prova ve tablo sayımı kanıtı |
| T-2 | Yıllık analitik sorgusu çok büyük veride hedefin üstünde | D | Eşik aşılırsa iyileştirme |
| P-1 | Çevrimiçi ödeme kapalı; sağlayıcı seçilmedi | O | Sahip kararı |
| D-1 | Lisans dosyası yok | O | Sahip kararı |

## 15.12.2026'dan sonra kapananlar
| Eski # | Konu | Kapatan |
|---|---|---|
| S-2, S-3 | Yönetici başka yöneticiyi yönetemez | #58 |
| S-5 | Gereksiz tablo ve sıra yetkileri (kod ve bekleyen geçiş hazır) | #63 |
| S-7, S-9, S-11, S-14 | Denetim kaydı, bağlantı kökü, hata ucu sınırları, kapalı varsayılan | #71 |
| S-10, T-5 | İstemci adresi tek yardımcıdan; örnek ortam dosyası | #66 |
| S-19 | Ekip daveti yanıtı ve rızalı üyelik | #62 |
| T-8 (atlanan test) | Birim ve güvenlik testleri CI'da sessizce atlanamaz | #96 |
| T-10 | Bağımlılık açıkları | #107, #118; `npm audit` 0 (22.12) |
| D-1, D-3 (eski) | Modül, veritabanı yayın süreci ve test belgeleri | #67, #109 |

Eski listenin tamamı git geçmişindedir (`463c8e0`).
