# Platform bilgisi ve marka deposu (PB) runbook'u — `supabase/pending/20270615000004_platform_exposure.sql`

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova eder;
davranış `tests/security/platform-exposure.test.mjs` ile sınanır.

**Ön koşul:** `ops02_limits` (20261025000002) ve `subscription_entitlements` (20261207000001).

## Kural

| Konu | Yeni davranış |
|---|---|
| `org_plan` | Paket, abonelik durumu ve sınırlar yalnız ofis üyesine, süper yöneticiye ve sunucuya döner. Ziyaretçi ve başka ofis `null` / `0` görür; site özellik bayrakları herkese açık kalır. Dönüş şekli aynıdır |
| Kota | Sınır `null` değil `0` döner (`null` "sınırsız" demektir). Tetikleyicideki kota denetimi her zaman gerçek sınırı okur |
| `platform_record_payment_event` | Oturumla çağrılamaz (süper yönetici dahil); yalnız sunucu. Elle uzatma `platform_extend_subscription` ile yapılır |
| Site taslağı (`site_configs`) | İki adımlı doğrulaması tamamlanmamış oturum okuyamaz; yayındaki site etkilenmez |
| `branding` kovası | Yalnız uygulamanın ürettiği yol kalıbı; ofis başına en çok 200 dosya (dosya başına 2 MB). Var olan dosyalara dokunulmaz |

**Bilinen sınırlar:** 200 sınırı yaklaşıktır. Kullanılmayan
eski marka dosyalarının temizliği bu pakette yoktur; 200'e ulaşan ofis yeni görsel yükleyemez, destek temizler.

## Adımlar

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; `DUR` satırı olmamalı |
| Durum kaydı | `02_save_state.sql` | Yalnız okur; çıktıyı saklayın |
| Uygulama | `03_apply.sql` | Tek işlem; kayıt ve dosya değişmez. `site_configs` ve `storage.objects` kurallarını değiştirirken çok kısa kilit alır; 3 sn içinde alınamazsa hiçbir şey değişmez |
| Son kontrol | `04_postflight.sql` | Yalnız okur; 1. satır `TAMAM`, hiçbir satırda `HATA` yok |
| Geri alma | `05_rollback.sql` | `org_plan`, yetki ve iki depolama kuralı önceki hâline döner; dosya silinmez |

**Kod sırası serbest; uygulama değişikliği gerekmez.** Site kiracı bilgisini 5 dakika önbellekler.

`01`'in 6. satırı "zorunluluk KAPALI" derse sahip, platform yöneticisi iki adımlı doğrulama ayarını gözden geçirmelidir.

**Geri alma:** `05` önceki davranışları geri açar; yalnız gerçek bir sorun varsa çalıştırılır. `ops02_limits` geri alınacaksa önce bu paket geri alınır.

**Beklenen fark:** şema denetimi `org_plan` gövdesini, `platform_record_payment_event` yetkisini, yeni kural ve fonksiyonu FARKLI / fazla gösterir.
