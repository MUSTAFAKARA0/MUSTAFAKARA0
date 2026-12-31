# CRM modülleri: Match, Akıllı Sunum, Görevler, Takvim, Sabah özeti, Analitik, Talep Radar

**Son güncelleme:** 30.12.2026
**Kapsam:** Bu belge kodu (`src/`) ve ek SQL dosyalarını (`supabase/pending/`) okuyarak yazıldı. Bu modüllerin SQL'i temel şemada değil, ek paketlerdedir; klasörün adı "pending" olsa da orada duran dosya uygulanmamış demek değildir. Bir veritabanında hangi paketin kurulu olduğu `supabase/ops/canli_sema_tespiti.sql` ile görülür ([VERITABANI_YAYIN_SURECI.md](./VERITABANI_YAYIN_SURECI.md)); bu belge canlı durum yazmaz.

Bu modüllerin ortak kuralı: her özellik üç katmanda korunur. Arayüz (menü) gizler, sunucu eylemi izni denetler, veritabanı (RLS, fonksiyon ya da tetikleyici) son sözü söyler. Paket hakkı, abonelik durumu, rol ve kota ayrı kavramlardır (`src/platform/features/catalog.ts` başlığı).

## Paket ve izin kapıları

| Anahtar | Paketler | Kapsadığı yer |
| --- | --- | --- |
| `crm.requests` | Başlangıç, Profesyonel, Kurumsal | Yapılandırılmış müşteri arama kriterleri (Match'in girdisi) |
| `crm.collections` | Profesyonel, Kurumsal | Seçkiler ve Akıllı Sunum bağlantıları |
| `match.core` | Profesyonel, Kurumsal | Eşleşmeler ekranı, Match olayları |
| `crm.tasks` | Profesyonel, Kurumsal | Görevler, Bugün ekranının görev bölümü |
| `crm.calendar_advanced` | Profesyonel, Kurumsal | Takvim ekranı |
| `notify.morning_digest` | Profesyonel, Kurumsal | Sabah özeti e-postası |
| `analytics.conversion` | Profesyonel, Kurumsal | Analitik › Satış |
| `analytics.agent_performance` | Kurumsal | Analitik › Ekip |
| `analytics.demand` | Profesyonel, Kurumsal | Analitik › Talep Radar |

Kaynak: `PLAN_FEATURE_MATRIX` (`src/platform/features/catalog.ts`). Bu tablo kod kaynağıdır; veritabanı tohumunun aynı olduğu birim testiyle denetlenir (`tests/unit/feature-matrix.test.mjs`).

İzinler (`src/platform/auth/permissions.ts`): `leads.read` (talep, müşteri, görev, eşleşme ekranları), `leads.update` (eşleşme işaretleri, `src/app/actions/admin-match.ts`), `appointments.read` (takvim), `collections.manage` (seçki ve sunum), `analytics.read` (analitik), `users.manage` (ekip analitiği; `crm_analytics_agents` SQL'inde denetlenir), `data.export` (CSV dışa aktarma).

## 1. KARAYS Match (talep kriteri ↔ ilan eşleştirme)

- **Ne yapar:** Müşterinin yapılandırılmış arama kriterini yayındaki ilanlarla eşleştirir; ilan açıldığında ilgili müşterileri de gösterir. Kural veritabanında tek fonksiyondadır (`_crm_match_pairs`); iki yön (`crm_match_for_criteria`, `crm_match_for_property`) aynı kuralı çağırır.
- **Olaylar (P3-2):** Yalnız kesin eşleşmeler olay üretir; "bütçeye yakın" (±%10) sonuçlar olay, bildirim ya da sayım üretmez. Olay durumları: yeni, iletildi (danışmanın "müşteriye ilettim" beyanı; teslim iddiası değildir), ilgisiz; pasif sekmesi ilan / kriter artık uymadığında kullanılır.
- **Güvenlik:** Okuma, çağıranın RLS ve görünürlük kapsamıyla (own / own_pool / all) çalışır. Ziyaretçi çalıştıramaz. Askıdaki ofiste olay üretilmez.
- **Kod:**
  - `src/modules/crm/match.ts` (yalnız okuma; hiçbir şey yazmaz)
  - `src/modules/crm/match-events.ts`
  - `src/app/actions/admin-match.ts`
  - `src/app/admin/(panel)/eslesmeler/page.tsx`
  - `src/components/admin/crm/match-results.tsx`, `src/components/admin/crm/match-mark-buttons.tsx`
  - Kriter tarafı: `src/modules/crm/criteria.ts`, `criteria-schema.ts`, `src/app/actions/admin-criteria.ts`
- **SQL:**
  - `supabase/pending/20261222000001_search_criteria.sql` (kriterler, P2-D), runbook `supabase/ops/search_criteria/`
  - `supabase/pending/20270208000001_match_core.sql` (P3-1, yalnız okuma), runbook `supabase/ops/match_core/`
  - `supabase/pending/20270222000001_match_events.sql` (P3-2, olaylar ve tetikleyiciler), runbook `supabase/ops/match_events/` (ön koşul: `match_core` canlıda)
- **Testler:** `tests/security/match-core.test.mjs`, `tests/security/match-events.test.mjs`, `tests/e2e/match.spec.ts`, `tests/e2e/match-events.spec.ts`

## 2. Akıllı Sunum (seçki bağlantıları, ziyaretçi takibi)

- **Ne yapar:** Müşteriye özel ilan seçkisini güvenli bir bağlantıyla paylaşır. Ziyaret, geri bildirim ve randevu isteği kaydedilir; ofise uygulama içi bildirim düşer. Müşteriye e-posta, SMS ya da WhatsApp gönderilmez (`src/app/api/sunum/route.ts` başlığı).
- **Bağlantı:** Anahtar URL parçasında taşınır (`/s#<anahtar>`); tarayıcı parçayı sunucuya göndermez, anahtar yalnız POST gövdesinde gider. Veritabanında yalnız özeti (`token_hash`) tutulur. Süre verilmezse 30 gün; 180 günden uzun süre reddedilir (migration başlığı).
- **Geçiş:** Eski düz anahtarlar özetlenir ve süresiz olanlara 90 gün verilir. Bu geçiş tek yönlüdür ve geri alınmaz (`supabase/ops/presentations/05_rollback.sql` anahtar geçişini geri almaz).
- **Kod:**
  - `src/modules/presentations/core.ts` (saf yardımcılar), `src/modules/presentations/server.ts`
  - `src/app/api/sunum/route.ts` (ziyaretçi uç noktası)
  - `src/app/t/[tenant]/s/page.tsx` (ziyaretçi sayfası kabuğu), `src/components/presentation/presentation-view.tsx`
  - Ofis tarafı: `src/components/admin/crm/regenerate-link-button.tsx` ("Yeni bağlantı üret"), `src/app/actions/admin-crm.ts`
- **Sır:** Ziyaretçi özeti için sunucu ortam değişkeni `SUNUM_ZIYARETCI_ANAHTARI` gerekir (ad `.env.example` içinde; değer bu belgede yazılmaz).
- **SQL:** `supabase/pending/20270301000001_presentations.sql`; runbook `supabase/ops/presentations/` (ön koşul: `match_events` canlıda). Kurulum sırasında `collections`, `customers` ve `notifications` üzerinde kısa kilit alınır.
- **Testler:** `tests/security/presentations.test.mjs`, `tests/unit/presentations.test.mjs`, `tests/e2e/presentations.spec.ts`, `tests/e2e/presentation-visitor.spec.ts`

## 3. Görevler, Bugün ekranı, bildirimler, takvim, sabah özeti

- **Görevler:** `tasks` (görev), `task_events` (geçmiş; görev başlığı ve notu bu tabloya yazılmaz), `notifications` (uygulama içi bildirim, yalnız kimlik). Okuma ve yazma aynı görünürlük kuralıyla denetlenir; sorumluyu serbestçe atamak yalnız sahip ve yöneticidedir (`supabase/pending/20270308000001_task_scope.sql`, G-1 ve G-2). Bildirimler de aynı görünürlük kuralını kullanır (`supabase/pending/20270322000001_task_notify_scope.sql`).
- **Bugün ekranı:** `/admin/bugun`. Girişten sonra varsayılan ekrandır (`supabase/ops/tasks_today/README.md`). Her bölüm kendi yetki ve paket koşuluyla okunur; bir bölüm hata verirse yalnız o bölüm "yüklenemedi" olur (`src/modules/crm/today.ts` başlığı).
- **Takvim:** `/admin/takvim`. Yeni tablo yoktur; mevcut randevu ve görevler okunur (`supabase/pending/20270105000001_calendar_digest.sql`).
- **Sabah özeti:** Yalnız sayılar içerir; müşteri adı, telefon, not ya da görev metni içermez (`src/modules/notifications/morning-digest.ts`). Tercih kullanıcı ve ofis başına tutulur, varsayılan kapalıdır; açmak paket ve etkin abonelik ister. Gün başına tek gönderim kaydı (`digest_runs`) tekrar gönderimi engeller. Yerel saat 12:00'den sonra o günün özeti gönderilmez (migration başlığı).
- **Zamanlama:** `vercel.json` içinde `/api/cron/morning-digest` her gün `5 4 * * *` olarak tanımlı. Route yetkisini `CRON_SECRET` ile denetler (sabit zamanlı karşılaştırma) ve `MORNING_DIGEST_ENABLED` değeri `1` değilse devre dışı yanıt verir (`src/app/api/cron/morning-digest/route.ts`). E-posta gönderimi için migration başlığındaki üç koşulun birlikte sağlanması gerekir; diğer iki koşul bu belgede doğrulanmadı.
- **Kod:**
  - Görevler: `src/modules/crm/tasks.ts`, `tasks-schema.ts`, `src/app/actions/admin-tasks.ts`, `src/app/admin/(panel)/gorevler/page.tsx`, `src/components/admin/crm/task-list.tsx`, `task-editor.tsx`, `new-task-button.tsx`
  - Bugün: `src/modules/crm/today.ts`, `src/app/admin/(panel)/bugun/page.tsx`
  - Bildirimler: `src/app/api/admin/bildirimler/route.ts`
  - Takvim: `src/modules/crm/calendar.ts`, `calendar-schema.ts`, `src/app/actions/admin-calendar.ts`, `src/app/admin/(panel)/takvim/page.tsx`
  - Sabah özeti: `src/modules/notifications/morning-digest.ts`, `src/app/actions/admin-digest.ts`, `src/components/admin/morning-digest-toggle.tsx`
- **SQL ve runbook'lar:**
  - `supabase/pending/20261229000001_tasks_today.sql` (P2-C1), `supabase/ops/tasks_today/`
  - `supabase/pending/20270105000001_calendar_digest.sql` (P2-C2), `supabase/ops/calendar_digest/` (ön koşul: `tasks_today`)
  - `supabase/pending/20270115000001_activity_integrity.sql` (talep devir kaydı), `supabase/ops/activity_integrity/`
  - `supabase/pending/20270308000001_task_scope.sql`, `supabase/ops/task_scope/`
  - `supabase/pending/20270322000001_task_notify_scope.sql`, `supabase/ops/task_notify_scope/`
- **Testler:** `tests/security/tasks.test.mjs`, `task-assignment.test.mjs`, `task-visibility.test.mjs`, `task-notify-scope.test.mjs`, `digest.test.mjs`; `tests/unit/calendar-digest.test.mjs`; `tests/e2e/tasks-today.spec.ts`, `tests/e2e/calendar-digest.spec.ts`

## 4. CRM analitik

- **Ne yapar:** Satış (dönüşüm) ve Ekip (danışman performansı) sekmeleri. Bütün sayılar veritabanında hesaplanır (`crm_analytics`, `crm_analytics_agents`); kartlar, grafikler, tablolar ve CSV aynı sayıyı gösterir. Örneklem küçükse oran fonksiyon çıktısında boş döner.
- **Güvenlik:** `SECURITY INVOKER`; satırlar çağıranın RLS'inden geçer, danışman liste ekranında görmediği kaydı analitikte de görmez. Yeni tablo yoktur.
- **Kod:** `src/modules/crm/analytics.ts`, `analytics-period.ts`, `src/app/admin/(panel)/analitik/page.tsx`, `src/components/admin/analytics/`, `src/app/api/admin/analitik/`
- **SQL:** `supabase/pending/20270115000002_crm_analytics.sql`; runbook `supabase/ops/crm_analytics/` (ön koşul: `activity_integrity`)
- **Testler:** `tests/security/crm-analytics.test.mjs` (`DB_URL` yoksa atlanır), `tests/unit/analytics.test.mjs`, `tests/e2e/crm-analytics.spec.ts`

## 5. Talep Radar (bölgesel talep analizi)

- **Ne yapar:** Analitik › Talep Radar (`/admin/analitik?sekme=talep`). Müşterilerin **etkin arama kriterlerinden** ofis içi, anonim toplu istatistik üretir (**arşivlenmiş müşterilerin kriterleri hiçbir çıktıda sayılmaz**; müşteri listesi varsayılanı da arşivlileri gizler, k = 5 sınırı arşivli hariç sayıyla hesaplanır): bölgeye göre talep (il → ilçe → mahalle, üst bölge "… geneli" satırı ayrı), ofisin yayındaki ilanlarıyla arz ve talep / arz oranı, bütçe bantları (satılık ve kiralık ayrı; para birimleri toplanmaz), medyan ve %90, emlak türü, oda (yalnız konut), zorunlu ve tercih edilen özellikler, m², kriter kaynağı, haftalık / aylık eğilim (yalnız tamamlanmış dönemler, yalnız tekil müşteri). Bölümler: `&bolum=genel|profil|egilim|bosluk|ilanlar`.
- **Karşılanmamış talep ve en çok aranan ilanlar (P5-3):** `bolum=bosluk` üst kartta etkin müşteri ve hiçbir yayındaki ilanla **tam** eşleşmeyen müşteri, bölge tablosunda bölgeyi arayıp o bölgedeki hiçbir ilanla tam eşleşmeyen müşteri ve nedeni ("Portföyde ilan yok" / "İlan var, kriterlere uyan yok"); `bolum=ilanlar` kriterine tam uyan tekil müşteri sayısına göre ilk 50 yayındaki ilan (1–4 müşteri "1–4"), ilan adı ilan ekranının "Uygun müşteriler" (KARAYS Match) bölümüne gider. Eşleştirme KARAYS Match kuralıdır (`_crm_match_pairs`), yalnız tam eşleşme sayılır; ±%10 yakın eşleşme sayılmaz. Ayrı fonksiyon (`crm_radar_gap`) ve ayrı yükleme: bu bölümdeki hata sekmenin geri kalanını etkilemez. Ek paket koşulu `match.core`; yoksa bölüm paket kartı gösterir. Seçim Match hesabı için çok genişse (`too_broad`) "bir ilçe seçin ya da Kendi müşterilerim" denir.
- **Süzgeçler (adres):** `tur=satilik|kiralik` (varsayılan satılık; ikisi hiçbir zaman birlikte sayılmaz), `kategori`, `il`, `ilce` (yalnız il ile), `pb` (varsayılan TRY), `kapsam=ofis|benim`; eğilim dönemi mevcut dönem seçicisiyle (`donem`, `bas`, `bit`). Eğilim istenen aralığı ve dönem sınırlarına genişletilmiş pencereyi, son tamamlanan dönemi (`complete_until`) gösterir.
- **Gizlilik:** Birim tekil müşteridir. k-anonimlik (k = 5) veritabanı çıktısındadır: 1–4 tekil müşterili her hücre (üst kartlar ve eğilim dahil) "<5 · yetersiz veri" olarak gösterilir; gerçek bölüntülerde ikincil bastırma vardır. Çıktıda müşteri kimliği, ad, iletişim, kriter başlığı ve not yoktur. Bastırılmış hücre bağlantı değildir ve haritada çizilmez. Müşteri listesi artık il / ilçe / mahalle süzgecini destekler (`/admin/musteriler?il=&ilce=&mahalle=`; müşterinin en az bir etkin arama kriterinde seçilen düzeyle birebir eşleşen konum olmalı, "Konum fark etmez" ve serbest metin konum sayılmaz; süzgeç yalnız kriter okuma yetkisi olana görünür, mantık `src/modules/crm/region-filter.ts`). Kırılım toplamları toplanmaz. Arz = ofisin yayındaki ilanları (piyasa değil).
- **Sayıdan listeye:** görünür ve sıfırdan büyük her sayı `/admin/analitik/talep-listesi` sayfasına gider; seçim adrestedir (Radar süzgeçleri + seçili dönem + `hucre` + `sayfa`; eğilimde dönem sabit `bas` / `bit` olarak yazılır). Küme ve toplam `crm_radar_customers` ile, Radar'la aynı kurallarla ve açan kişinin RLS'iyle hesaplanır; sayı = liste eşitliğini `tests/security/demand-radar-list.test.mjs` her hücrede denetler. Fonksiyon kurulu değilse sayılar bağlantısız kalır. "En çok aranan ilanlar" ilan ekranındaki "Uygun müşteriler"e gider. Mantık `src/modules/crm/radar-list.ts`.
- **Kapılar:** Paket `analytics.demand` (Profesyonel, Kurumsal). İzin `leads.read` + `analytics.read`; editör sekmeyi görmez. Danışman yalnız listede görebildiği müşterileri sayar (own / own_pool / all, RLS). Kısıtlı abonelik okur, askıdaki ofiste kapalıdır. Sekme önce veritabanını çağırır: güncelleme uygulanmamışsa "Güncelleme uygulandığında açılacak", sonra paket, yetki ve askı kartları.
- **Harita:** Bölge merkezinde daire (alan ∝ müşteri, üst sınırlı); mevcut `/api/tiles` vekili ve harita atfı kullanılır, ücretli sağlayıcı yoktur. Koordinatı olmayan bölgeler "Haritada konumu tanımsız bölgeler (n)" listesindedir. Tablo birincil görünümdür.
- **CSV:** `/api/admin/analitik/talep` — `data.export` izni + `analytics.demand` + `export.advanced` paketi; yalnız aynı köken; her indirme `data.exported` denetim kaydına yalnız süzgeçle yazılır; bastırılmış değerler "<5" yazılır, hiçbir zaman sayı değil; başta referans zamanı, süzgeç, k kuralı ve "arz = portföy" notu.
- **Kod:** `src/modules/crm/radar.ts` (yalnız okuma RPC sarmalayıcı, `canSeeDemandRadar`, `canExportDemandRadar`), `radar-shared.ts` (tipler, bantlar, hücre metni), `radar-view.ts` (adres süzgeçleri, sekme karar sırası, CSV satırları, harita noktaları), `src/app/admin/(panel)/analitik/page.tsx` (`DemandTab`), `src/components/admin/radar/` (`radar-sections.tsx`, `demand-map.tsx`, `demand-map-leaflet.tsx`), `src/app/api/admin/analitik/talep/route.ts`
- **SQL:** `supabase/pending/20270510000001_demand_radar.sql` (yalnız okuma fonksiyonları, bir paket anahtarı, eğilim indeksi; yeni tablo yok); runbook `supabase/ops/demand_radar/`; liste: `supabase/pending/20270626000001_demand_radar_list.sql`, runbook `supabase/ops/demand_radar_list/`
- **Testler:** `tests/security/demand-radar.test.mjs`, `tests/unit/radar.test.mjs`, `tests/unit/radar-ui.test.mjs`, `tests/e2e/demand-radar.spec.ts`; liste: `tests/security/demand-radar-list.test.mjs`, `tests/unit/radar-list.test.mjs`, `tests/e2e/radar-list.spec.ts`

## Ek SQL paketleri ve runbook özeti

| Modül | Dosya (`supabase/pending/`) | Runbook | Ön koşul (runbook README'sinden) |
| --- | --- | --- | --- |
| Kriterler | `20261222000001_search_criteria.sql` | `search_criteria` | doğrulanmadı |
| Match çekirdeği | `20270208000001_match_core.sql` | `match_core` | README'de belirtilmemiş |
| Match olayları | `20270222000001_match_events.sql` | `match_events` | `match_core` |
| Akıllı Sunum | `20270301000001_presentations.sql` | `presentations` | `match_events` |
| Görevler / Bugün | `20261229000001_tasks_today.sql` | `tasks_today` | P2-D, P2-B, P2-A, P2-0, L |
| Takvim / sabah özeti | `20270105000001_calendar_digest.sql` | `calendar_digest` | `tasks_today`, FM, CM, L |
| Etkinlik bütünlüğü | `20270115000001_activity_integrity.sql` | `activity_integrity` | P2-C2 |
| CRM analitik | `20270115000002_crm_analytics.sql` | `crm_analytics` | `activity_integrity` |
| Görev yetkisi | `20270308000001_task_scope.sql` | `task_scope` | doğrulanmadı |
| Görev bildirimi | `20270322000001_task_notify_scope.sql` | `task_notify_scope` | doğrulanmadı |
| Yetki temizliği (G-5; CRM dışı, platform geneli) | `20270329000001_privilege_cleanup.sql` | `privilege_cleanup` | doğrulanmadı |
| Ekip daveti (G-4; CRM dışı, üyelik) | `20270405000001_member_invites.sql` | `member_invites` | tenant_member_guard, subscription_entitlements, member_admin_guard |
| Talep Radar | `20270510000001_demand_radar.sql` | `demand_radar` | SC, AN (`crm_analytics`), CT, FM (01 denetler) |
| Talep Radar boşluk | `20270517000001_demand_radar_gap.sql` | `demand_radar_gap` | DR (`demand_radar`), MC (`match_core` + `match_events`) (01 denetler) |
| Talep Radar listesi | `20270626000001_demand_radar_list.sql` | `demand_radar_list` | DR (`demand_radar`), MC (`match_core` + `match_events`) (01 denetler) |
| KVKK: talep kayıp notu anonimleştirme (OP22 D-02) | `20270614000001_lead_note_anonymize.sql` | `lead_note_anonymize` | CM (`customer_management`), SP (`sales_pipeline`) (01 denetler) |
| KVKK veri azaltma (platform geneli) | `20270614000005_privacy_minimize.sql` | `privacy_minimize` | yok |

Yayın sırası ve geri alma için: [VERITABANI_YAYIN_SURECI.md](./VERITABANI_YAYIN_SURECI.md). Testler için: [TESTLER.md](./TESTLER.md).
