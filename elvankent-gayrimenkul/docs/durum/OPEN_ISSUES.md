# KARAYS · OPEN ISSUES

> Kapatılmamış işler. Son güncelleme: **23.12.2026** (`45f53ec`). Depo herkese açık olduğu için **açık güvenlik bulgularının ayrıntısı burada
> yazılmaz**; sahibin depo dışındaki kayıtlarındadır. Güvenlik bildirimi için depo sahibine özel kanaldan ulaşın, issue açmayın.
> Öncelik: Y (yüksek) · O (orta) · D (düşük).

## Açık
| # | Sorun | Önc. | Kapanış kriteri |
|---|---|---|---|
| GV-1 | Güvenlik kayıtları depo dışında tutulur; eski S-4, S-6, S-8, S-12, S-13, S-14 (kalanı), S-16, S-18 orada izlenir | O | Her kayıt için kapanış kanıtı ya da sahip kabulü |
| GV-2 | Bağımsız (üçüncü taraf) güvenlik denetimi yapılmadı | O | Rapor ya da devir dosyasında açık beyan |
| AB-1 | Denemedeki ofisin paketi değişince süre 14 güne dönebilir. Kod düzeltmesi birleşti (#133); bir bekleyen dosya gerektirir | O | Sahip kapanışı onaylar (durum depo dışında izlenir) |
| AB-2 | Bitmiş denemeyi yenileme ile deneme bitişi uzatma aynı ana denk gelirse son yazan geçerli olur | D | Kabul ya da ayrı düzeltme |
| FY-1 | Düşüşü olan dövizli ilanın yalnız para birimi TL'ye çevrilirse eski veritabanı kuralı yanlış "Fiyat düştü" gösterebilir | D | `price_drop_rule` uygulanır (durum depo dışında izlenir) |
| C-1 | CI kısa yolu (aynı kodun yeniden sınanmaması) kullanılmıyor; yeniden tasarım gerekir | D | Karar |
| T-9 | Kesinti izleme iş akışı 30 dakikada bir tanımlı ama daha seyrek koşuyor | O | Neden bulunur ya da harici izleme teyit edilir |
| T-1 | Geri yükleme provası güncel yedek ve yeni modül tablolarıyla yinelenmedi | Y | Prova ve tablo sayımı kanıtı |
| T-2 | Yıllık analitik sorgusu çok büyük veride hedefin üstünde | D | Eşik aşılırsa iyileştirme |
| T-3 | Geri alma betiklerinde veri kaybı koruması: her pakette yeniden doğrulanacak | D | Prova kanıtı |
| T-7 | Büyük veriyle performans ölçümü yapılmadı | D | Sentetik ölçek verisiyle ölçüm |
| T-8 | Bazı birim testleri kaynak metnini sınıyor; kritik yollarda davranış testi artırılmalı | D | Davranış testleri |
| C-3, C-4 | Aralıklı test düşmelerinin (PO-7, saate bağlı testler) kök neden kaydı | D | Kök neden ya da belirgin süre temiz koşu |
| C-5 | Kalıcı salt okunur CI / durum otomasyonu | D | Sahip kararı |
| D-2 | Teknik devir belgeleri tamamlanacak (yerel kurulum ve testler #139 ile denendi; mimari ve panel kılavuzu eski) | Y | Belgeler ve kanıt düzeyi |
| OD-1 | Çevrimiçi ödeme kapalı; sağlayıcı seçilmedi | O | Sahip kararı |
| LS-1 | Lisans dosyası yok | O | Sahip kararı |

## 15.12.2026'dan sonra kapananlar (numaralar eski listeye aittir)
| Eski # | Konu | Kapatan |
|---|---|---|
| S-2, S-3 | Yönetici başka yöneticiyi yönetemez | #58 |
| S-5 | Gereksiz tablo ve sıra yetkileri (kod birleşti) | #63 |
| S-7, S-9, S-11; S-14 (kısmen) | Denetim kaydı, bağlantı kökü, hata ucu sınırları, kapalı varsayılan | #71 |
| S-10, T-5 | İstemci adresi tek yardımcıdan; örnek ortam dosyası | #66 |
| S-19 | Ekip daveti yanıtı ve rızalı üyelik | #62 |
| T-8 (atlanan test) | Birim ve güvenlik testleri CI'da sessizce atlanamaz | #96 |
| T-10 | Bağımlılık açıkları | #107; `npm audit` 0 (22.12) |
| — | Bağlantı formu kuralı yayın kuralından farklıydı | #134 |
| — | Türkçe harfli yönlendirme hedefi 500 veriyordu | #136 |
| — | MR-E02 testinde yanıt yakalama yarışı | #140 |
| BL-1 | `20270614000004` başlık yorumunda `password_flag` ön koşulu | #143 |
| T-11 | EKR-4 testi süre sınırına yakın çalışıyordu (CI'da 4,3 dk → 1,4 dk; sınır ve denetimler aynı) | #144 |
| UX-1 | Davet e-postası gidemeyince pencere başlığı "Davet gönderildi" diyordu | #144 |
| — | Site yönetiminde sahte "kaydedilmemiş değişiklik" uyarısı; işlem kayıtlarında ham eylem kodları | #144 |
| — | Sunumdan gelen randevu talebini danışman açamıyordu | #145 (bir bekleyen dosya gerektirir) |
| — | Kişisel veri dosyasında eksik alanlar | #119 |
| D-1, D-3 (eski) | Modül, veritabanı yayın süreci ve test belgeleri | #67, #109 |
