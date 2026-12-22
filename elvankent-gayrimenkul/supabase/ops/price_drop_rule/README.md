# Fiyat düşüşü kuralı runbook'u — `supabase/pending/20270614000006_price_drop_rule.sql` (PD)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova
eder; davranış `tests/security/price-drop-rule.test.mjs` (FDK-01…12) ile sınanır.

**Sorun:** `properties_before_write` taslakta, yayından kaldırılmışken ve para birimi değişirken yapılan değişikliği de "fiyat düştü"
sayıyordu; önceki fiyatın para birimi saklanmıyordu. Uygulama yanıltıcı indirimi gizliyor, ama dövizli ilanda gerçek indirimi de
gösteremiyordu.

## Kural

`price_previous`, `price_previous_currency` ve `price_dropped_at` birlikte dolar ya da birlikte boşalır. **Karşılaştırma fiyatı:** son
30 günde, ilan yayınlandıktan sonra, en az 24 saat geçerli kalmış **en düşük** fiyat.

| Olay | Sonuç |
|---|---|
| Yayındaki ilanın fiyatı, aynı para birimi ve türde karşılaştırma fiyatının altına iner | Düşüş yazılır; önceki fiyat = karşılaştırma fiyatı |
| Taslak, onay, arşiv, satıldı / kiralandı durumunda ya da durumla aynı anda fiyat değişir | Boşalır; yayına dönünce indirim görünmez |
| Fiyat değişmeden yayından kaldırılıp yeniden yayınlanır | Var olan (yayındaki) düşüş korunur, 30 günlük süresi yeniden başlamaz |
| Fiyat artar | Boşalır |
| Geri alma: indirim geri çekilir ya da önce artırılıp eski fiyata dönülür | Boşalır / düşüş sayılmaz (son 30 günün en düşüğü eski fiyattır) |
| Para birimi değişir (₺ → $) | Boşalır; önceki birimin fiyatları bir daha karşılaştırılmaz. Yeni birimde bir fiyat 24 saat kalmadan düşüş yazılmaz |
| Satılık ↔ kiralık değişir | Para birimiyle aynı |
| Kısa süreli ara değer (otomatik kayıtta eksik / fazla sıfır) | 24 saatten kısa olduğu için karşılaştırmaya girmez |
| Yeni yayınlanan ilanda 24 saat dolmadan fiyat iner | Düşüş yazılır; önceki fiyat = yayından beri görülen en düşük fiyat |
| Kopyalanan ya da panelden / API'den yazılan ilan | Bu alanlar istemciden yazılamaz |

**Bilinen sınırlar (hep göstermeme yönünde, biri hariç):** yayından kaldırılmışken girilen düşük fiyat 24 saatten uzun kaldıysa 30 gün boyunca
karşılaştırmaya girer (fiyat geçmişi ilanın o anki durumunu saklamaz). Tersi yöndeki tek durum: fazla sıfırla **yayınlanıp** ilk 24 saatte
düzeltilen ilan düşüş gösterir; ilan o fiyatla gerçekten yayınlanmıştır (form uyarısı bunu önlemek içindir).

## Mevcut kayıtlar

**Toplu düzeltme yapılmaz.** Dövizli ilandaki eski önceki fiyatın birimi hiç saklanmadığı için kesin ayırt edilemez. Kesin ayırt
edilebilen tek grubu (düşüş ilk yayından önce) uygulama zaten göstermiyor; silmek görünür bir şey değiştirmez, geri de alınamaz.
Eski kayıtlarda `price_previous_currency` boş kalır ve uygulama dar kuralı kullanır: yalnız ₺ ilan, düşüş ilk yayından sonra. Bu kayıtlar
30 günde kendiliğinden gösterimden düşer. `01` ve `04` salt okunur sayıları verir: kesin hatalı, denetim kaydına göre hatalı görünen,
ayırt edilemeyen (dövizli), bugün gösterilebilen.

"Denetim kaydına göre hatalı görünen" sayısı 0 değilse bu ilanlar ₺ ise 30 gün dolana dek "Fiyat düştü" gösterebilir; ilanın fiyatı
bir sonraki değişiklikte yeni kurala göre yeniden hesaplanır.

## Adımlar

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; 2–4 TAMAM, 5. satır 0; 6–10 mevcut kayıt sayıları |
| Durum kaydı | `02_save_state.sql` | Yalnız okur; gövde özetleri, sayılar |
| Uygulama | `03_apply.sql` | Tek işlem; iki boş sütun, iki fonksiyon tanımı; ilan satırı değişmez; tutmazsa geri alır |
| Son kontrol | `04_postflight.sql` | 1–2 TAMAM; 3–4, 02 ile aynı |
| Geri alma | `05_rollback.sql` | İki fonksiyon önceki tanımına birebir döner, iki sütun kaldırılır |

**Kod sırası serbest.** Uygulama sütun yokken de çalışır (dövizli ilanda düşüş göstermez). Dövizli ilanda gerçek indirim, hem bu
migration hem uygulama sürümü canlıdayken görünür. Site önbelleği nedeniyle 5 dakikaya kadar gecikebilir.

**Bağımlılık:** Yalnız 20260926000003 ve 20260926000006. Başka bekleyen dosya bu iki fonksiyonu değiştirmez (LR-14 denetler).

**Beklenen fark:** 04 sonrasında `canli_sema_denetimi.sql` ve `canli_fonksiyon_teshis.sql`, `properties_before_write` ve
`audit_changed_fields` gövdelerini ve iki yeni sütunu FARKLI gösterir; bu migration'ın amacıdır.
