# Operasyon belgeleri (KARAY ekibi)

İlk 10–20 müşteri için elle yürütülen işler. Her belge tek bir işi anlatır; ortam değişkenleri,
migration ve dağıtım ayrıntıları kopyalanmaz, ilgili ana belgeye bağlantı verilir.

| Belge | Ne zaman |
| --- | --- |
| [customer-onboarding.md](customer-onboarding.md) | Satıştan sonra yeni müşteri (emlak ofisi) açarken |
| [domain-connection.md](domain-connection.md) | Müşterinin sitesine adres verirken (KARAY alt alan adı veya kendi alan adı) |
| [customer-handoff.md](customer-handoff.md) | Kurulum bitince siteyi ziyaretçiye açıp müşteriye teslim ederken |
| [incident-response.md](incident-response.md) | **Bir sorun çıkınca ilk açılacak sayfa:** belirti, ilk adım, süre, kişi; hazır iletiler. Altında teknik adımlar ve izleme eşikleri |
| [backup-restore.md](backup-restore.md) | Yedek, geri yükleme, tek müşteri verisinin kurtarılması |
| [ofis-teslim-silme.md](ofis-teslim-silme.md) | Deneme bitince ofisin verisini teslim ederken ve silerken |
| [calisan-silme.md](calisan-silme.md) | Ofisten ayrılan tek çalışan hesabının silinmesini isteyince |
| [fotograf-konum-bilgisi.md](fotograf-konum-bilgisi.md) | Fotoğraflardaki konum bilgisi sorulduğunda; eski dosyalar için seçenekler |

Müşteri durumu (KARAY konsolu › Ofisler) mevcut kayıtlardan hesaplanır, ayrı bir durum alanı yoktur:

| Durum | Anlamı | KARAY ne yapar |
| --- | --- | --- |
| Davet bekliyor | Sahip hesabını henüz etkinleştirmedi | Gerekirse daveti tekrar gönder, müşteriyi ara |
| Kurulumda | Sahip giriş yaptı; kurulum adımları eksik | Müşteriye destek; adımlar organizasyon sayfasında |
| Yayına hazır | Zorunlu adımlar tamam, site ziyaretçiye kapalı | [Teslim](customer-handoff.md) |
| Yayında | Site açık ve yayınlanmış | Rutin takip |
| Dikkat | Süresi dolan / gönderilmemiş davet, ödeme gecikmesi, deneme bitti, abonelik yok, 3 günden uzun bekleyen alan adı | Nedeni satırda yazar; çöz |
| Askıda | Organizasyon askıda veya kapatılmış | — |

## Süre dolunca ne olur

Kural veritabanındadır (`org_entitlement_core`, [abonelik hakları](../../supabase/pending/20261207000001_subscription_entitlements.sql)); elle
adım gerekmez. Uygulanıp uygulanmadığını `platform_settings.enforce_subscription_policy` bayrağı belirler. Bayrağın o ortamdaki durumunu
varsaymayın: konsolda organizasyon sayfasındaki tarih alanlarının açıklaması ya da ofisin Abonelik sayfası ("Abonelik kısıtlamaları şu anda
uygulanmıyor" yazıyorsa kapalı) gösterir.

| Durum | Politika **açık** | Politika **kapalı** |
| --- | --- | --- |
| Deneme / pilot süresi içinde, ödenmiş dönem içinde | Tam kullanım | Tam kullanım |
| Deneme / pilot bitti | **Ek süre yok:** hemen kısıtlı | Kısıtlama yok; panelde uyarı, konsolda **Dikkat** |
| Ödenmiş dönem bitti | 7 gün ek süre (tam kullanım), sonra kısıtlı | Kısıtlama yok; dönem sonu geçmiş görünür |
| Bitişten 30 gün sonra (deneme ya da ödenmiş dönem) | Ziyaretçi sitesi de kapanır | Site açık kalır |
| Aktif, dönem sonu yok (süresiz) | Tam kullanım; konsol uyarır | Tam kullanım; konsol uyarır |

- **Kısıtlı:** yeni ilan, kullanıcı, medya ve müşteri kaydı açılamaz, ilan yayına alınamaz, sitedeki talep formları kapalıdır. Okuma,
  düzenleme, yayından kaldırma, dışa aktarma ve silme açıktır.
  Ayrı bir bayrak olan `platform_settings.restricted_edit_lock` açıksa kısıtlı ofiste içerik düzenleme de kapanır.
- 7 ve 30 gün varsayılan değerlerdir (`paid_grace_days`, `site_suspend_after_days`).
- Yenilenince haklar hemen, site önbelleği nedeniyle birkaç dakika içinde geri gelir. **Hiçbir aşamada otomatik veri silme yoktur.**
- `enforce_subscription_limits` (OPS-02) ayrı bir bayraktır: yalnız etkin aboneliği olmayan ofisin kotalarını belirler, bu tabloyu değiştirmez.
- Süre bitmeden hatırlatma otomatik gönderilmez; elle yapılır ve KARAY notuna yazılır.

## Ödeme gecikmesi ve iptal (sahip kararları: D-04, 01.11.2026; aşamalar, 06.12.2026)

> **D-05 (01.11.2026): GEÇERSİZ; yerine 06.12.2026 kararı.** Eski karar, iptalde dönem sonundan sonra 14 gün salt okunur erişim ve ardından
> askı diyordu. Geçerli kural yukarıdaki tablodur. Süreler ayardan gelir ve yalnız politika açıkken işler; kapalıyken panel kısıtlama yazmaz.

Teknik tasarım: [OPS02_ABONELIK_DURUMLARI.md §2](../OPS02_ABONELIK_DURUMLARI.md). Yukarıdaki tablo sistemin uyguladığı politikadır.

Abonelik KARAY konsolunda **"iptal" ya da "sona erdi" yapılmaz** (konsol seçtirmez; doğrudan SQL ile de yapılmaz): OPS-02 bayrağı
kapalıyken böyle bir ofisin kullanıcı, ilan ve depolama kotaları kalkar.

### Yenileme ve ödeme gecikmesi (D-04)
1. Ödeme gelince: organizasyon › Plan ve abonelik › aynı paket, durum **Aktif**, yeni dönem sonu. Yeni dönem sonu = mevcut bitiş (geçmişse
   bugün) + ödenen süre; uygulamadan önce tarihi okuyun. "Ödemeler › Dönemi uzat" PX ve `extension_type` geçişleri uygulanmış
   ortamda açılır; "Ücretsiz" ya da "Havaleyle ödendi" seçilir, havalede KDV dahil tutar ve ödeme tarihi zorunludur. Yanlış girilen kayıt aynı
   bölümde "Düzelt" ile düzeltilir. "Plan ve abonelik" ve "Deneme / pilot bitişi" de dönemi ileri alırken aynı seçimi ister ve aynı kaydı
   yazar; geri alırken ya da yalnız paket değişirken sormaz. `payment_refund` geçişi uygulanana kadar bu iki yoldan ileri almak kapalıdır.
   - **İade:** parayı bankadan gönderdikten sonra "Ödemeler" bölümünde o havalenin altında "İade ekle". Tutar ve tarih zorunlu; toplam iade
     ödenen tutarı aşamaz. İade dönemi **değiştirmez**; dönem de kısalacaksa "Plan ve abonelik" bölümünden ayrıca yapılır. Yanlış iade
     "İadeyi düzelt" ile düzeltilir ya da geçersiz sayılır.
2. Ödeme gecikince durumu değiştirmeyin: dönem sonu geçince ek süre kendiliğinden başlar. **Ödeme gecikmiş** seçeneği 7 günlük
   ek süreyi aynı dönem için bir kez verir: dönem sonu geçmişse ya da ofis zaten gecikmedeyse ilk başlangıç korunur, yeniden seçmek uzatmaz.
   Süren dönemde seçilirse kalan günler silinir ve ek süre o gün başlar. `payment_refund` geçişi uygulanana kadar ek süresi işleyen ofiste kapalıdır.
3. Politika açıksa sonraki aşamalar (kısıtlama, site kapanışı) tabloya göre kendiliğinden işler; elle askıya alma gerekmez. Kapalıysa
   kısıtlama uygulanmaz; ne yapılacağı sahibin yazılı talimatıyla belirlenir.
4. Hatırlatmanın sayısı, gün/saati ve kanalı **açık karar**; o zamana kadar elle ve KARAY notuna kayıtla.

### Denemede paket değiştirme
Süren denemede yalnız paket değiştirilince deneme bitişi aynı kalır (tek veritabanı işlemi: `supabase/ops/trial_plan_change/`). Bu migration
uygulanmamış ortamda konsol paket değişikliğini **kapalı** gösterir ve hiçbir şey yazmaz.

### İptal (06.12.2026 kararı; eski D-05 geçersiz)
1. Müşteri iptal bildirince **ödenmiş dönemin sonuna kadar hiçbir şey değiştirmeyin** (tam erişim). İptal ve dönem sonu tarihini KARAY
   notuna yazın (konsol `cancelled_at` alanını doldurmaz).
2. Müşteriden dönem sonuna kadar verisini **dışa aktarması** istenir: ofis panelinden ilanlar, müşteriler ve talepler. Görseller dahil
   değildir (talep üzerine elle; yöntem açık karar). Dışa aktarma kısıtlı aşamada da açıktır; organizasyon askıya alınınca kapanır.
3. Politika açıkken dönem sonundan sonra tablodaki süreler kendiliğinden işler (varsayılan: 7 gün ek süre, 30. günden sonra site kapanır; geçerli sayılar ayardadır); müşteriye
   başka süre vaat etmeyin.
4. Politika kapalıysa dönem sonunda hiçbir şey kendiliğinden kapanmaz ve panel de kapanma söylemez; ne yapılacağı sahibin yazılı talimatıyla
   belirlenir. Tarihi KARAY notuna yazın. ~~Dönem sonundan 14 gün sonra organizasyonu konsoldan **Askıya alın**. Site ve panel kapanır, **veri
   silinmez**.~~ (D-05: GEÇERSİZ; yerine 06.12.2026 kararı.)
5. Askıdaki verinin saklama süresi ve nihai silme **hukuki değerlendirmeye bağlı** (D-10); silme yalnız sahibin yazılı talimatıyla, elle ve
   kayıtla yapılır.
