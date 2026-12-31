# Olay planı

Telefonda açılacak sayfa. Önce **saati yazın**, sonra ilk adımı yapın. Kayıtları silmeyin.

| Belirti | İlk adım | Süre | Kim |
| --- | --- | --- | --- |
| **Bütün siteler ya da panel açılmıyor** | `/api/health` açın. 503 ise veritabanı: Supabase durum sayfası ve proje paneli. 200 ise son dağıtım: Vercel › önceki dağıtıma dönün | Hemen; 15 dakikada düzelmezse ofislere ileti | [işletme sorumlusu] |
| **Kişisel veri sızdı ya da başkasına göründü** | Etkilenen ofisi askıya alın, oturumları kapatın, sızan anahtarı yenileyin. Ne, ne zaman, kaç kişi: yazın | Ofise en geç **24 saat** (iç kural). Veri sorumlusunun Kurula bildirimi en geç **72 saat** | [işletme sorumlusu]; Kurula: veri sorumlusu |
| **Bir hesap çalındı** (Vercel, Supabase, GitHub, Cloudflare, e-posta, alan adı) | **Başka, temiz bir cihazdan** şifreyi değiştirin, bütün oturumları kapatın, iki adımlı doğrulamayı yeniden kurun. Önce e-posta hesabı: öbürlerinin şifresi oradan sıfırlanır. Sonra o hesaptaki anahtarları yenileyin, üye listesine ve son işlemlere bakın | Hemen; anahtarlar aynı gün | [hesabın sahibi] |
| **Gece yedeği düştü** | GitHub › Actions › `elvankent-backup` günlüğündeki kırmızı adımı okuyun, **Run workflow** ile yeniden başlatın. İkinci kez düşerse nedeni bulunana kadar veritabanına yeni paket uygulamayın, kayıt silmeyin | Aynı gün; iki gece üst üste yedeksiz kalmayın | [işletme sorumlusu] |
| **Kota doldu** (yükleme ya da kayıt hatası, sağlayıcı uyarısı) | Sağlayıcı panelinde hangi sınır: veritabanı, dosya, trafik, e-posta. Dosyaysa yeni yüklemeyi durdurun, plan yükseltmeye karar verin. Yer açmak için müşteri dosyası silmeyin | 4 saat | [işletme sorumlusu] |
| **Alan adı açılmıyor** (site öbür adreste açık) | Kayıt firması paneli: süresi bitti mi, alan adı kilitli mi, DNS kaydı değişti mi? Vercel › Domains uyarısı. Tek ofisse ofisin kendi firmasına yazdırın ([domain-connection.md](domain-connection.md)) | 4 saat; süre bittiyse hemen yenileyin | KARAYS alan adı: [alan adı sahibi]. Ofisinki: ofis |
| **Sağlayıcı hesabı kapattı ya da askıya aldı** | Gelen iletiyi ve ekranı saklayın, destek kaydı açın, gerekçeyi sorun. En son yedeğin elinizde olduğunu doğrulayın. **Yeni hesap açıp aynı işi sürdürmeyin**; yanıt gelmezse yedekten başka hesaba kurulum ayrı bir karardır ([backup-restore.md](backup-restore.md)) | Hemen yazın; ofislere aynı gün ileti | [hesabın sahibi] |
| **İçerik şikâyeti** (bu ilan benim, fotoğraf izinsiz, bilgi yanlış) | Şikâyetin geldiği saati, adresi ve isteneni yazın; "Şikâyetinizi aldık" iletisini gönderin; aynı gün ofise iletin. İçerik ofisindir: düzeltmeyi ya da yayından kaldırmayı ofis yapar. Resmî bir karar ya da yazı geldiyse aslını saklayın, bir uzmana sorun | Yanıt 1 iş günü; resmî yazıda **yazıdaki süre** | [işletme sorumlusu], ofis sahibi |

**Kişi ve telefonlar (doldurun; bu depoya yazmayın, çıktısını alın):** işletme sorumlusu · hesapların sahibi · alan adı sahibi · ofislerin iletişim listesi. Liste ayrıca telefonda durmalı: panel kapalıyken panelden okunamaz.

### Hazır iletiler

> **Kesinti başladı:** "Merhaba. [saat] itibarıyla [siteler / yönetim paneli] açılmıyor. Nedenini araştırıyoruz; kayıtlarınızda bir kayıp görmedik [bilinmiyorsa bu cümleyi çıkarın]. Sizin bir şey yapmanız gerekmiyor. Yeni bilgiyi en geç [saat]'te yazacağız. KARAYS"

> **Kesinti bitti:** "Merhaba. [saat]'te başlayan kesinti [saat]'te bitti; site ve panel açılıyor. Neden: [bir cümle]. Bu arada gönderilen ziyaretçi formları [kaydedildi / kaydedilmedi]. Bir eksik görürseniz bu iletiye yanıt verin. KARAYS"

> **Şikâyetinizi aldık:** "Merhaba. [adres] hakkındaki iletinizi [tarih, saat]'te aldık. Bu içeriği [ofis adı] yayımlıyor; bildiriminizi bugün o ofise ilettik. Gelişmeyi en geç [tarih] size yazacağız. KARAYS"

Veri ihlalinde ofise gidecek iletide şunlar bulunur: ne oldu, ne zaman, hangi veri, yaklaşık kaç kişi, alınan önlem, henüz bilinmeyenler, bir sonraki bilginin saati.

Bu plan bir tatbikatla **denenmedi**. Hukuki görüş değildir.

---

## Ayrıntı: teknik adımlar

**Health 503 (veritabanı).** Supabase durum sayfası ve proje panelini kontrol edin (duraklatılmış
proje, bağlantı sınırı, bakım). Uygulama tarafında yapılacak değişiklik yoktur. Uzun sürerse
ofislere "Kesinti başladı" iletisini gönderin. Veri kaybı şüphesi → [backup-restore.md](backup-restore.md).

**Health 200 ama site açılmıyor.** Vercel › Deployments (son dağıtım hatalı mı → önceki dağıtıma
*Promote*), Vercel › Logs (`"level":"error"`). Tek müşteride: organizasyon askıda mı, site durumu
"Yayında değil / Bakım" mı, alan adı *Aktif* mi ([domain-connection.md](domain-connection.md)).

**E-postalar gitmiyor.** `npm run prelaunch -- --production` (EMAIL_PROVIDER, gönderici); sağlayıcı
panelinde (Resend) gönderim logları ve alan adı (SPF/DKIM) durumu. Davetler kaybolmaz: e-posta
gönderilemezse davet "gönderilmedi" kalır, düzeldikten sonra *Daveti tekrar gönder*.

**Şüpheli erişim / kiracı sızıntısı (S1).**
1. Etkilenen ofisi KARAY konsolundan **Askıya al** (site ve panel kapanır, veri silinmez).
2. Gerekirse ilgili kullanıcıyı devre dışı bırakın; Supabase › Auth'ta oturumları sonlandırın.
3. Anahtar sızıntısı şüphesinde Supabase anahtarlarını yenileyin (service role önce), Vercel ortam
   değişkenlerini güncelleyip yeniden dağıtın.
4. Sistem kayıtları (KARAY konsolu › Sistem kayıtları) ve Supabase loglarından kapsamı belirleyin.
5. Kişisel veri etkilendiyse yukarıdaki "Kişisel veri sızdı" satırını uygulayın; saat, öğrendiğiniz andan sayılır.

**Hatalı dağıtım / migration.** Uygulama: Vercel'de önceki dağıtıma dönün. Veritabanı:
docs/PRODUCTION_MIGRATION.md › Geri dönüş (her migration dosyasının başındaki geri dönüş SQL'i).

## Önem dereceleri

| Seviye | Örnek | Hedef ilk yanıt |
| --- | --- | --- |
| S1 | Tüm siteler / paneller kapalı; kiracı verisi başka kiracıya görünüyor; anahtar sızıntısı | Hemen |
| S2 | Tek müşterinin sitesi veya paneli kapalı; e-postalar (davet / şifre sıfırlama) gitmiyor | 4 saat |
| S3 | Tek özellik bozuk (önizleme, bir form); görsel sorun | 1 iş günü |

## İzleme değerleri

Hata kayıtları, Sentry/webhook iletimi ve Speed Insights: [OPERATIONS.md](../OPERATIONS.md) §2.

| | Değer |
| --- | --- |
| Health endpoint | `GET https://{KARAY alan adı}/api/health` (her müşteri alan adında da aynı yanıt) |
| Beklenen durum | **200** `{"status":"ok","db":"ok","latencyMs":…,"time":…}`, `Cache-Control: no-store` |
| Hata durumu | **503** `{"status":"degraded","db":"error",…}` — veritabanına 3 sn içinde ulaşılamadı veya Supabase yapılandırılmamış |
| Ne kontrol eder | Uygulama sunucusu ayakta + veritabanı (PostgREST) anonim sorguya yanıt veriyor. Gizli bilgi, sürüm, kiracı bilgisi DÖNDÜRMEZ |
| Ne kontrol ETMEZ | E-posta sağlayıcısı, alan adı / sertifika, Storage, tek bir müşterinin sitesi. Sunucu anahtarı, dosya deposu ve e-posta ayarı: `GET /api/health/ayrinti` (`Authorization: Bearer CRON_SECRET`) |
| İzleme aracı | UptimeRobot / Better Stack (harici; KARAY hesabıyla kurulur — anahtar uydurulmadı) |
| Aralık | 5 dakika |
| Alarm eşiği | **Art arda 2 başarısız kontrol** (≈10 dk) veya yanıt süresi > 5 sn → alarm. Tek seferlik 503 alarm değildir (geçici ağ) |
| Ek kontroller (önerilen) | Her yayındaki müşteri sitesinin ana sayfası (200, anahtar kelime: firma adı) — 15 dk; sertifika bitiş uyarısı (alan adı başına) |

Yerel doğrulama kaydı (FAZ 1): sunucu + veritabanı açıkken 200 / `db: ok`; veritabanı ağ geçidi
durdurulunca 503 / `db: error`; yanıtta anahtar, URL, sürüm yok.

## Güvenlik bildirimi

Dışarıdan bildirim adresi `/.well-known/security.txt` dosyasında yazar (`public/.well-known/security.txt`; bütün alan adlarında aynıdır).
Dosyanın bitiş tarihi (`Expires`) en çok bir yıl ileri olabilir: her yıl Aralık başında yenileyin. İletişim adresi değişirse
`src/modules/karay/legal.ts` › `KARAYS_COMPANY` ile birlikte değiştirin.

## Kayıt

Her olay için organizasyon sayfasındaki **KARAY notları**na (müşteriye özelse) ya da işletme defterine: başlangıç / bitiş saati, etki, kök neden, alınan önlem, kime ne zaman haber verildi.
