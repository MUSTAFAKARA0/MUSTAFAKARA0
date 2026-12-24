# CRM ve üyelik bütünlüğü (CB) runbook'u — `supabase/pending/20270615000003_crm_integrity.sql`

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova eder;
davranış `tests/security/crm-integrity.test.mjs` ile sınanır.

**Ön koşul:** `tenant_member_guard` (20261108000002) ve `customer_management` (20261209000001).

## Kural

| Konu | Yeni davranış |
|---|---|
| Havuzdan üstlenme | Talebin müşterisi başka **etkin** üyeye atanmışsa ve üstlenen danışman onu zaten göremiyorsa reddedilir (`customer_assigned`). Talep havuzda sahipsiz kalır; sahip ya da yönetici atar. Yalnız `own_pool` kipini etkiler |
| Kalıcı silme | `customers`, `leads`, `appointments` oturumla doğrudan silinemez (sahip dahil). Tek yol `crm_purge_customer`: sahip, onay metni, silme defteri |
| Sistem alanları | Oluşturma zamanı / kişisi, KVKK ve ticari ileti onay tarihi, talebin istemci izi, seçki sayaçları oturumla yazılamaz; istek hata vermez, değer yok sayılır |
| Oluşturan | İlan, müşteri, talep, randevu ve seçki eklemede her zaman oturum sahibidir |
| Üyelik | Üyelik satırı başka ofise taşınamaz (`member_organization_immutable`) |

Sunucu anahtarı, formlar ve SECURITY DEFINER işlemler (birleştirme, anonimleştirme, kalıcı silme) etkilenmez.

## Adımlar

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; `DUR` satırı olmamalı |
| Durum kaydı | `02_save_state.sql` | Yalnız okur; çıktıyı saklayın |
| Uygulama | `03_apply.sql` | Tek işlem; kayıt değişmez. Tetikleyici kurulumu beş tabloda yazmayı kısa süre bekletir; 3 sn içinde kilit alınamazsa hiçbir şey değişmez |
| Son kontrol | `04_postflight.sql` | Yalnız okur; 1. satır `TAMAM`, hiçbir satırda `HATA` yok |
| Geri alma | `05_rollback.sql` | Üç fonksiyon, üyelik tetikleyicisi ve silme yetkisi önceki hâline döner; kayıt değişmez |

**Kod sırası serbest; uygulama değişikliği gerekmez.** Uygulamada bu üç tabloyu oturumla silen yer yoktur.

`01`'in 9. satırı 0 değilse, havuz kipindeki ofislerde o talepler artık danışmanlarca üstlenilemez: ofis sahibine atama yapması söylenmelidir.
7. ve 8. satır yalnız bilgidir.

**Geri alma:** `05` önceki davranışları geri açar; yalnız gerçek bir sorun varsa çalıştırılır. `tenant_member_guard` ya da `customer_management` geri alınacaksa önce bu paket geri alınır.

**Beklenen fark:** şema denetimi üç fonksiyonu, üyelik tetikleyicisini, dört yeni tetikleyiciyi ve üç tablonun yetkisini FARKLI gösterir.
