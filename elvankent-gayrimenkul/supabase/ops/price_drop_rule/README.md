# Fiyat düşüşü kuralı runbook'u — `supabase/pending/20270614000006_price_drop_rule.sql` (PD)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova
eder; davranış `tests/security/price-drop-rule.test.mjs` (FDK-01…14) ile sınanır.

**Sorun:** `properties_before_write` taslakta, yayından kaldırılmışken ve para birimi değişirken yapılan değişikliği de "fiyat düştü"
sayıyordu; önceki fiyatın para birimi saklanmıyordu. Uygulama yanıltıcı indirimi gizliyor, ama dövizli ilanda gerçek indirimi de
gösteremiyordu.

## Kural

`price_previous`, `price_previous_currency` ve `price_dropped_at` birlikte dolar ya da birlikte boşalır. Dayanak
`property_public_prices` tablosudur: yalnız **yayındayken** görülen fiyat dönemleri. **Karşılaştırma fiyatı:**
son 30 günde, aynı para birimi ve türde yayında görülen **en düşük** fiyat.

| Olay | Sonuç |
|---|---|
| Yayındaki fiyat karşılaştırma fiyatının altına iner | Düşüş yazılır; önceki fiyat = karşılaştırma fiyatı |
| Fiyat, ilan yayında değilken (taslak, onay, arşiv, satıldı / kiralandı) ya da durumla aynı anda değişir | Boşalır; yayına dönünce indirim görünmez |
| Fiyat değişmeden yayından kaldırılıp yeniden yayınlanır | Var olan düşüş korunur; tarihi yenilenmez |
| Fiyat artar | Boşalır |
| İndirim geri çekilir | Boşalır; 30 gün içinde aynı indirim yeniden yapılırsa düşüş sayılmaz |
| Önce artırılıp eski fiyata dönülür | Düşüş sayılmaz |
| Para birimi (₺ → $) ya da satılık ↔ kiralık değişir | Boşalır; başka birimin / türün fiyatı karşılaştırılmaz, günler sonra eski birime dönmek de değişimdir. Yeni birimde bir fiyat 24 saat yayında kalmadan düşüş yazılmaz |
| Yayındayken girilen yanlış fiyat, boş alan, yanlış birim ya da tür **1 saat içinde** değiştirilir ya da ilan yayından kaldırılır | Hiç olmamış sayılır; yayındayken eski değere dönülürse var olan düşüş kendi tarihiyle geri gelir (yayından kaldırıp düzeltilirse gelmez) |
| İlk yayının üzerinden 24 saat geçmeden fiyat iner (birim ve tür hiç değişmediyse) | Düşüş yazılır (ziyaretçi yüksek fiyatı gördü) |
| Kesintisiz yayında 24 saat kalmış fiyatı olmayan başka ilan (yeniden yayınlanan, içe aktarılan) | Yeni düşüş yazılmaz; fiyat daha da indiyse bu kuralla yazılmış düşüş kalır |
| Fiyat boşaltılır ya da 0 yapılır ("Fiyat için arayın") | Boşalır; boş ve 0 fiyat karşılaştırmaya girmez |
| Panel ya da API'den bu alanlara yazma | Yok sayılır |

**Bilinen sınırlar:** fazla sıfırla **yayınlanıp** ilk 24 saatte düzeltilen ilan düşüş gösterir (o fiyatla gerçekten yayınlanmıştır; form
uyarısı bunu önlemek içindir). Yanlış birim ya da tür 24 saatten uzun yayında kalırsa o fiyat gerçek sayılır. Yanlış düşük
fiyatla yayına giren (ya da 1 saatten uzun kalan) ilan 30 gün boyunca o fiyata göre karşılaştırılır (indirimi gizleme yönünde).

## Mevcut kayıtlar

**Toplu düzeltme yapılmaz.** Dövizli ilandaki eski önceki fiyatın birimi hiç saklanmadığı için kesin ayırt edilemez. Kesin ayırt
edilebilen tek grubu (düşüş ilk yayından önce) uygulama zaten göstermiyor; silmek görünür bir şey değiştirmez, geri de alınamaz.
Eski kayıtlarda `price_previous_currency` boş kalır ve uygulama dar kuralı kullanır: yalnız ₺ ilan, düşüş ilk yayından sonra. Bu kayıtlar
30 günde kendiliğinden gösterimden düşer. `01` ve `04` salt okunur sayıları verir: kesin hatalı, denetim kaydına göre hatalı görünen,
ayırt edilemeyen (dövizli), bugün gösterilebilen.

**Uygulama anında** yayındaki ilanların yürürlükteki fiyatı tabloya yazılır ve "şimdi başladı" sayılır: ilk 24 saatte hiçbir ilanda yeni düşüş
yazılmaz; eski bir "Fiyat düştü" bilgisi, fiyat bu sürede yeniden inerse kalkar. Daha önce yayınlanmış
her ilanın son 30 gündeki fiyatları `property_price_history`'den yaklaşık olarak eklenir; yalnız karşılaştırma fiyatını aşağı çekebilir
(indirimi gizleme yönünde), indirim üretemez.

"Denetim kaydına göre hatalı görünen" sayısı 0 değilse bu ilanlar ₺ ise 30 gün dolana dek "Fiyat düştü" gösterebilir; ilanın fiyatı
bir sonraki değişiklikte yeni kurala göre yeniden hesaplanır.

## Adımlar

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; 2–4 TAMAM, 5. satır false; 6–10 mevcut kayıt sayıları; 11. satır 0 değilse ilanlar düzenleniyordur, bir saat sonra yinelemek iyi olur |
| Durum kaydı | `02_save_state.sql` | Yalnız okur; gövde özetleri, sayılar |
| Uygulama | `03_apply.sql` | Tek işlem; bir boş sütun, bir istemciye kapalı tablo, iki fonksiyon tanımı; ilan satırı değişmez; tutmazsa geri alır |
| Son kontrol | `04_postflight.sql` | 1–2 TAMAM; 3–4, 02 ile aynı; 10. satırda iki sayı eşit |
| Geri alma | `05_rollback.sql` | İki fonksiyon önceki tanımına birebir döner, sütun ve tablo kaldırılır |

**Kod sırası serbest.** Uygulama sütun yokken de çalışır (dövizli ilanda düşüş göstermez). Dövizli ilanda gerçek indirim, hem bu
migration hem uygulama sürümü canlıdayken görünür. Site önbelleği nedeniyle 5 dakikaya kadar gecikebilir.

**Bağımlılık:** Yalnız 20260926000003 ve 20260926000006. `privilege_cleanup` ile sırası serbesttir. Başka bekleyen dosya bu iki fonksiyonu değiştirmez (LR-14 denetler).

**Beklenen fark:** 04 sonrasında `canli_sema_denetimi.sql` ve `canli_fonksiyon_teshis.sql`, `properties_before_write` ve
`audit_changed_fields` gövdelerini, yeni sütunu ve tabloyu FARKLI gösterir; bu migration'ın amacıdır.
