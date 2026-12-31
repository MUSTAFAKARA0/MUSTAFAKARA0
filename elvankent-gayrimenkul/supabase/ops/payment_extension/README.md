# Elle dönem uzatma runbook'u — `supabase/pending/20270607000001_payment_manual_extension.sql` (P6-2, PX)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor). CI `scripts/rehearse-runbooks.sh` ile prova eder;
davranış `tests/security/payment-extension.test.mjs` (PX-01…18) ile sınanır.

**Ne yapar:** Konsoldaki "Dönem uzat" formunun veritabanı fonksiyonunu ekler: `platform_extend_subscription(org, period_end, note)`.
Havale / EFT ile alınan ödemenin konsoldaki karşılığıdır. **Gerçek tahsilat yoktur**, sağlayıcıya bağlanılmaz, tutar alınmaz.

| Konu | Kural |
|---|---|
| Kim çağırır | Yalnız **aal2 oturumlu süper yönetici** (`is_super_admin()` **ve** `session_aal() = 'aal2'`; MFA zorunluluğu kapalı olsa bile aal1 reddedilir). service_role, SQL Editor ve ofis kullanıcıları çağıramaz |
| Olay | Olay kimliğini sunucu üretir (`manual-ext-<uuid>`); `platform_apply_payment_event('manual', …, 'payment_succeeded', now(), …)` ile uygulanır (PP ile aynı tekillik, kurum kilidi ve durum kuralları) |
| Tarih | Yalnız ileri: şimdiden ve mevcut dönem sonundan sonra, en çok 400 gün ileride. Süresi bitmiş / iptal edilmiş abonelik uzatılmaz (plan atamasıyla yenilenir) |
| Askıdaki ofis | Ofis durumu `active` değilse (`suspended`, `cancelled`) uzatma **reddedilir** (sahip kararı). Sıra: yetki → kurum var mı → dönem sonu / not doğrulaması (geçersiz girdi ret denetimi yazmaz, kendi hatasını alır) → kurum kilidi → ofis durumu satır **paylaşımlı kilitle** (`for share`) okunur → abonelik. Böylece eşzamanlı askıya alma kaçmaz: askıya alma önce commit olduysa uzatma reddedilir; uzatma işlemi açıkken başlayan askıya alma onun bitmesini bekler (uzatma uygulanır, askıya alma sonra; kilitlenme yok — PX-17 / PX-17b). Ret **kalıcı** denetime yazılır (`subscription.extension_rejected`: `reason = org_not_active`, ofis durumu, istenen dönem sonu, notun varlığı; not metni yok) ve hata fırlatılmadan `{"result": "org_not_active", "org_status": …}` döner — `raise` aynı işlemdeki denetim satırını da geri alırdı; otonom işlem / dblink kullanılmaz. Bu yolda denetim satırı dışında **hiçbir** satır yazılmaz (abonelik, ödeme olayı, not, ofis değişmez). Konsol "Askıdaki ofisin aboneliği uzatılamaz; önce ofisi etkinleştirin." der. Yetkisiz çağrı (42501) önce reddedilir ve denetim yazmaz. Önce ofis etkinleştirilir, sonra uzatılır |
| Etki | Deneme ve ödeme gecikmesi `active` olur; süresiz aktif abonelik dönem sonu kazanır; iptal kaydı (`cancelled_at`) uzatma anından önce ya da eşitse **kalkar**, ileri tarihliyse korunur (PP kuralı; konsol formu geçmiş tarihli iptal kaydında açık uyarı gösterir). Gecikmede, uzatmadan **sonra** tarihli başarısız ödeme kaydı varsa sonuç `applied` olsa da durum `past_due` kalır: dönüşteki `status` bunu söyler ve konsol "Dönem uzatıldı; abonelik hâlâ gecikmede görünüyor" der. Uygulama `applied` dönmezse işlem bütünüyle geri alınır |
| Denetim | `audit_logs` `subscription.extended`: olay kimliği, eski / yeni dönem sonu (`period_end_from/_to`), eski / yeni durum (`status_from/_to`; yeni durum uzatmadan sonra tablodan okunur), iptal kaydı önce / sonra (`cancelled_at_from/_to`; silinen geçmiş tarihli iptal kaydı burada kalır), notun **varlığı**. Not metni denetime yazılmaz; varsa yalnız süper yöneticinin gördüğü KARAYS notlarına eklenir. Not en çok 500 karakter; denetim karakteri, yön denetim karakteri (U+202A–202E, U+2066–2069) ve görünmez karakterler (U+0080–009F, U+00AD, U+061C, U+115F, U+1160, U+180E, U+200B–200F, U+2028, U+2029, U+2060–2064, U+206A–206F, U+3164, U+FE00–FE0F, U+FEFF, U+FFF9–FFFB, U+E0000–E007F) reddedilir; satır sonu ve sekme kabul edilir |
| Eşzamanlılık | Aynı ofise eşzamanlı iki uzatma kurum kilidinde sıralanır: aynı tarihle ikincisi `not_forward` alır (tek olay, tek denetim kaydı) |

| Konu | Durum |
|---|---|
| Bağımlılık | PP (payment_provider) canlıda olmalı ve olay uygulama gövdesi incelenen sürümle aynı olmalı (gövde özeti `12150da0406bdfc43cae7cd1455cc10f`: süper yönetici dalı aal2 ister; 01 / 03 DUR verir) |
| Değişmeyen | `platform_apply_payment_event`, `platform_record_payment_event`, `platform_set_org_plan`, ödeme olayı okuma kuralı, `accept_online_payments`, `enforce_*` bayrakları |
| Mevcut veri | Güncellenmez (yalnız fonksiyon eklenir) |
| Kod sırası | Serbest: fonksiyon yokken konsol formu "henüz etkin değil" der, hiçbir şey yazılmaz. **31.12.2026'dan sonraki kod bu paketi kurulu varsayar**: paket geri alınırsa ilgili konsol işlemi hata verir ve hiçbir şey yazmaz; önce eski uygulama sürümüne dönülür. |
| Geri alma | `05_rollback.sql` yalnız fonksiyonu kaldırır; yazılmış olaylar, notlar ve denetim kayıtları kalır (veri durağı gerekmez). **PP geri alınacaksa önce bu betik**; `extension_type` kuruluysa önce o geri alınır (yoksa DUR) |
| Sonraki paket | `extension_type` uygulanınca bu fonksiyon oturuma kapanır ve yalnız türü zorunlu isteyen fonksiyon içeriden çağırır; `04`'ün 2. satırı o zaman HATA verir. Bu paketin `03`'ü yeniden çalıştırılırsa `extension_type`'ın `03`'ü de yeniden çalıştırılır |

**Sıra:** Taze yedek → 01 (DUR yok) → 02 (sakla) → 03 → 04 (1–4 TAMAM; 5. satır 02 ile aynı sayılar).

03 kendi içinde de denetler: farklı imzalı aynı adlı fonksiyon varsa **DUR** (01'in 8. satırı); son kontrol gövde özetini 04 ile aynı
değere (`md5(btrim(regexp_replace(prosrc, '\s+', ' ', 'g')))`) karşı doğrular, tutmazsa işlem geri alınır.
