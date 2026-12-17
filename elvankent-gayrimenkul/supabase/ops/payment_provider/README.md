# Ödeme sağlayıcısı çekirdeği runbook'u — `supabase/pending/20270419000001_payment_provider.sql` (P6-1, PP)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor). CI `scripts/rehearse-runbooks.sh` ile prova eder;
davranış `tests/security/payment-provider.test.mjs` (PP-01…08) ve `tests/unit/payment-*.test.mjs` ile sınanır.

**Ne yapar:** Ödemeye hazır ürünün veritabanı çekirdeğini kurar. **Gerçek tahsilat yoktur**; çevrimiçi ödeme kilidi
(`platform_settings.accept_online_payments`) **kapalı** gelir ve kapalıyken uygulamadaki webhook ucu 404 döner.

| Nesne | Ne için | Erişim |
|---|---|---|
| `subscriptions.billing_provider / provider_customer_ref / provider_subscription_ref / billing_period` | Abonelik ↔ sağlayıcı eşlemesi; (sağlayıcı, ref) tekil | Mevcut okuma kuralı (kurum üyesi); istemci yazamaz |
| `subscription_payment_events.kind / occurred_at / payload_sha256` | Olay türü (abonelik iptali ≠ ödeme iptali, iade ayrı), sağlayıcıdaki olay zamanı, ham gövdenin özeti (gövde saklanmaz) | Mevcut kural (değişmedi) |
| `org_billing_profiles` | Fatura bilgisi (ünvan, VKN/TCKN, vergi dairesi, adres, fatura e-postası; kart YOK) | Yalnız `billing.manage` (ofis sahibi) ve süper yönetici; anon yok; denetim kaydına yalnız alan adları |
| `plan_provider_refs` | Plan ↔ sağlayıcı plan kimliği | Yalnız süper yönetici |
| `platform_settings.accept_online_payments` | Çevrimiçi ödemenin ikinci kilidi (varsayılan `false`) | Yalnız süper yönetici (aal2) ya da SQL Editor; service_role değiştiremez; her değişiklik denetim kaydında |
| `platform_apply_payment_event()` | Olay uygulama: kurum bizim eşlememizden bulunur; tekrar → `duplicate`; sırasız eski başarısızlık → `stale` (past_due YAPMAZ); abonelik iptali → `cancelled_at`, dönem sonunda iptal; iade ve bekleyen → yalnız kayıt | Yalnız service_role ve süper yönetici |

| Konu | Durum |
|---|---|
| Bağımlılık | L (subscription_entitlements) canlıda olmalı (01 DUR verir) |
| Değişmeyen | `platform_record_payment_event`, `platform_set_org_plan`, ödeme olayı okuma kuralı, `enforce_subscription_policy`, `enforce_feature_matrix`, `enforce_subscription_limits` |
| Mevcut veri | Güncellenmez. `billing_provider` sütunu sabit varsayılanla (`manual`) eklenir: tablo yeniden yazılmaz, denetim tetikleyicisi çalışmaz |
| Kod sırası | Serbest: uygulama sağlayıcı `manual` iken (varsayılan) veritabanına hiç gitmez; webhook ucu 404 |
| Geri alma | `05_rollback.sql`. Şunlardan biri varsa **DURUR** (zorla geçiş yok): manual dışı türlü olay, sağlayıcıya bağlı abonelik, fatura profili, plan eşlemesi, açık ödeme kilidi |

**Sıra:**
1. Taze yedek → 01 (DUR yok) → 02 (sakla) → 03 → 04 (1–9 TAMAM; 1. satır "kapalı"; 10. satır 02 ile aynı sayılar).
2. Kilidi **açma** bu runbook'un parçası DEĞİLDİR. Açma; sağlayıcı sürücüsü, sandbox kontrol listesi, yasal metinler ve
   sahibin ayrı yazılı onayı sonrası devir belgesindeki adımla yapılır.
3. **Acil kapatma:** SQL Editor: `update public.platform_settings set accept_online_payments = false where id;` (etki anında; veri değişmez).

**Bilinen sınırlar:** Eşleşmeyen sağlayıcı referansıyla gelen olay satır yazmaz (kurum bilinmez); yalnız platform
denetim kaydına "subscription.payment_unmatched" düşer. Sağlayıcı referansları kurum üyelerine okunur (mevcut `subscriptions`
okuma kuralı); bunlar sır değildir. Süresi bitmiş / iptal edilmiş aboneliğe gelen başarılı ödeme yalnız kaydedilir
(`inactive_subscription`; elle yenileme gerekir).
