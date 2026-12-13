# Müşteri devri tek işlemde (P2-F, CA)

`supabase/pending/20270201000001_customer_assign.sql` — `crm_assign_customer(p_customer, p_expected, p_assignee)`.

Müşteri sorumlusu, önceki sorumlunun bu müşterideki **açık talepleri** ve **bekleyen randevuları** tek veritabanı işleminde yeni
sorumluya geçer. Herhangi bir adım hata verirse hiçbiri kalmaz. Fonksiyon **çağıran yetkisiyle** (security invoker) çalışır:
RLS, rol kuralı (danışman devredemez), üyelik kuralı, abonelik kuralları ve devir kaydı (P2-E) aynen geçerlidir. Beklenen sorumlu
artık geçerli değilse (eski ekran, eşzamanlı istek) `assignment_conflict` döner ve hiçbir şey değişmez.

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; DUR satırı olmamalı (P2-A ve P2-E canlıda olmalı) |
| Durum kaydı | `02_save_state.sql` | Yalnız okur; çıktıyı saklayın |
| Uygulama | `03_apply.sql` | Tek işlem, tek fonksiyon (4,4 KB, telefonda tek parça); tablo kilidi yok; veri değişmez |
| Son kontrol | `04_postflight.sql` | 1. satır TAMAM; 2–3 = 02 ile aynı |
| Geri alma | `05_rollback.sql` | Yalnız fonksiyonu kaldırır; veri silmez; uygulama önceki üç adımlı yola döner |

Uygulama kodu fonksiyon yokken (eski şema) önceki yolu kullanır; geçiş sırası serbesttir. Testler: `tests/security/customer-assign.test.mjs` (CA-01…08).
