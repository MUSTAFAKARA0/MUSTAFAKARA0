# Ödeme sağlayıcısı çekirdeği runbook'u — `supabase/pending/20270531000001_payment_provider.sql` (P6-1, PP)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor). CI `scripts/rehearse-runbooks.sh` ile prova eder;
davranış `tests/security/payment-provider.test.mjs` (PP-01…08) ve `tests/unit/payment-*.test.mjs` ile sınanır.

**Ne yapar:** Ödemeye hazır ürünün veritabanı çekirdeğini kurar. **Gerçek tahsilat yoktur**; çevrimiçi ödeme kilidi
(`platform_settings.accept_online_payments`) **kapalı** gelir ve kapalıyken uygulamadaki webhook ucu 404 döner.

| Nesne | Ne için | Erişim |
|---|---|---|
| `subscriptions.billing_provider / provider_customer_ref / provider_subscription_ref / billing_period` | Abonelik ↔ sağlayıcı eşlemesi; (sağlayıcı, ref) tekil | Mevcut okuma kuralı (kurum üyesi); istemci yazamaz |
| `subscription_payment_events.kind / occurred_at / payload_sha256` | Olay türü (abonelik iptali ≠ ödeme iptali, iade ayrı), sağlayıcıdaki olay zamanı, ham gövdenin özeti (gövde saklanmaz) | Mevcut kural (değişmedi) |
| `org_billing_profiles` | Fatura bilgisi (ünvan, VKN/TCKN, vergi dairesi, adres, fatura e-postası; kart YOK) | Yalnız `billing.manage` (ofis sahibi) ve aal2 oturumlu süper yönetici; anon yok; denetim kaydına yalnız alan adları |
| `plan_provider_refs` | Plan ↔ sağlayıcı plan kimliği | Yalnız aal2 oturumlu süper yönetici (MFA zorunluluğu kapalı olsa bile) |
| `platform_settings.accept_online_payments` | Çevrimiçi ödemenin ikinci kilidi (varsayılan `false`) | Yalnız **aal2 oturumlu** süper yönetici (`is_super_admin()` **ve** `session_aal() = 'aal2'`; MFA zorunluluğu kapalı olsa bile aal1 açamaz) ya da SQL Editor (veritabanı sahibi, SET ROLE yok). service_role ve API rolleri değiştiremez. Kilit UPDATE, INSERT (kilit açık satır), DELETE ve TRUNCATE yollarında uygulanır; satır silinemez / tablo boşaltılamaz (yalnız veritabanı sahibi). Her değişiklik denetim kaydında |
| `payment_unmatched_events` | Bizde eşlemesi olmayan sağlayıcı referansıyla gelen olay (kişisel veri yok: sağlayıcı, olay kimliği, tür, zaman, gövde özeti, referansın SHA-256 özeti); tekil, tekrar gelişte deneme sayısı artar; referans bağlanıp olay yeniden gelince uygulanır ve "çözüldü" işaretlenir. Uygulama bu durumda 503 döner (sağlayıcı yeniden dener) | Yalnız aal2 oturumlu süper yönetici okur; istemci yazamaz |
| `platform_apply_payment_event()` | Olay uygulama: kurum bizim eşlememizden bulunur; tekrar → `duplicate`; sırasız eski başarısızlık → `stale` (past_due YAPMAZ); abonelik iptali → `cancelled_at`, dönem sonunda iptal; iade ve bekleyen → yalnız kayıt | Yalnız service_role ve aal2 oturumlu süper yönetici (MFA zorunluluğu kapalı olsa bile) |

| Konu | Durum |
|---|---|
| Bağımlılık | L (subscription_entitlements) **ve ST (subscription_term)** canlıda olmalı: 01 (5. ve 8. satır) ve 03 DUR verir. ST, ödeme olayı okuma kuralını aal2 süper yönetici + `billing.manage` yapar; PP'nin genişlettiği olay alanları (tür, tutar, gövde özeti) bu kurala bırakılır. ST'nin 05'i PP kuruluysa DUR verir (sıra: payment_extension/05 → payment_provider/05 → subscription_term/05) |
| Değişmeyen | `platform_record_payment_event`, `platform_set_org_plan`, ödeme olayı okuma kuralı, `enforce_subscription_policy`, `enforce_feature_matrix`, `enforce_subscription_limits` |
| Mevcut veri | Güncellenmez. `billing_provider` sütunu sabit varsayılanla (`manual`) eklenir: tablo yeniden yazılmaz, denetim tetikleyicisi çalışmaz |
| Kod sırası | Serbest: uygulama sağlayıcı `manual` iken (varsayılan) veritabanına hiç gitmez; webhook ucu 404 |
| Geri alma | `05_rollback.sql`. Şunlardan biri varsa **DURUR** (zorla geçiş yok): türlü ödeme olayı (**manual dahil**: tür, olay zamanı ve gövde özeti sessizce silinmez), eşleşmeyen olay kaydı, sağlayıcıya bağlı abonelik, fatura profili, plan eşlemesi, açık ödeme kilidi |

**Sıra:**
1. Taze yedek → 01 (DUR yok) → 02 (sakla) → 03 → 04 (1–9 TAMAM; 1. satır "kapalı"; 10. satır 02 ile aynı sayılar).
2. Kilidi **açma** bu runbook'un parçası DEĞİLDİR. Açma; sağlayıcı sürücüsü, sandbox kontrol listesi, yasal metinler ve
   sahibin ayrı yazılı onayı sonrası devir belgesindeki adımla yapılır.
3. **Acil kapatma:** SQL Editor: `update public.platform_settings set accept_online_payments = false where id;` (etki anında; veri değişmez).

**Bilinen sınırlar:** Eşleşmeyen olay kurumsuz `payment_unmatched_events` kaydında bekler; sağlayıcı yeniden göndermeyi
bırakırsa (deneme sınırı) elle mutabakat gerekir (konsol ekranı sonraki aşama). Sağlayıcı referansları kurum üyelerine okunur (mevcut `subscriptions`
okuma kuralı); bunlar sır değildir. Süresi bitmiş / iptal edilmiş aboneliğe gelen başarılı ödeme yalnız kaydedilir
(`inactive_subscription`; elle yenileme gerekir).
