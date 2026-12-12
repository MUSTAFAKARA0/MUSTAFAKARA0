# Görevler, Bugün ekranı ve uygulama içi bildirimler (P2-C1, CT)

Kaynak: `supabase/pending/20261229000001_tasks_today.sql`. Sahibin onayı: "P2-C1 geliştirmesine başlamanı onaylıyorum".
**Canlıya uygulama ayrı yazılı onaya tabidir.** Ön koşul: P2-D (search_criteria), P2-B, P2-A, P2-0, L.

## Ne değişir

- Yeni tablolar: `tasks` (görev), `task_events` (görev geçmişi; başlık ve not metni yazılmaz), `notifications` (uygulama içi;
  yalnız kimlik). Yeni tetikleyiciler: talep / randevu ataması bildirimi, devir, birleştirme / anonimleştirme uyumu.
- Mevcut müşteri, talep, randevu, satış aşaması ve abonelik verisi değişmez. P2-A fonksiyonları değişmez.
- Panel: Bugün ekranı (girişten sonra varsayılan), Görevler sayfası, müşteri › Görevler sekmesi, talep › Görevler, bildirim zili.
- Paket: `crm.tasks` yalnız Profesyonel ve Kurumsal. Başlangıç görev okuyamaz / yazamaz (RLS + RPC + aa1); Bugün ekranı
  görev bölümü olmadan açılır. Kısıtlı / askıdaki ofis yeni görev açamaz, düzenleyemez, yeniden açamaz; tamamlar / iptal eder.
- Dışarıya e-posta / SMS / WhatsApp gönderilmez (sabah özeti P2-C2).

## Sıra

| Adım | Dosya | Ne yapar | Beklenen |
|---|---|---|---|
| 1 | `01_preflight.sql` | Yalnız okur | Hiçbir satırda **DUR** yok |
| 2 | `02_save_state.sql` | Yalnız okur; geri dönüş referansı | Çıktıyı saklayın |
| 3 | `03_apply.sql` | Tek işlem; kendi kontrolünü yapar, tutmazsa her şeyi geri alır | gorev_sayisi 0 (ilk kurulumda) |
| 3 (telefon) | `03_parca_1…5.sql` | Aynı gövde, sırayla; her parça tek işlem, sıra dışı reddedilir; son parça bütünlük kontrolü | Parça 5 sonunda gorev_sayisi 0 |
| 4 | `04_postflight.sql` | Yalnız okur | 1–5 **TAMAM**, 6 = 0 / 0, 7 ve 8 = 02 |
| — | `05_rollback.sql` | Geri dönüş (gerekirse) | DUR yoksa tek işlemde geri alır |

## Uyarılar

- **Geri dönüşte önce uygulamayı** P2-C1 öncesi sürüme döndürün (Vercel'de önceki dağıtım), sonra 05'i çalıştırın.
- Parçalı uygulamada parçaları arka arkaya bitirin; yarıda kalırsa özellik yarım kurulu olur (mevcut veri bozulmaz; 05 ile geri alınır).
  Yeni tablolar 1. parçada oluşturuldukları anda RLS ile kilitlenir: yarım kurulumda da istemci okuyamaz / yazamaz.
- Sakin bir saatte çalıştırın. "lock timeout" (55P03) alınırsa hiçbir şey değişmemiştir; aynı parçayı birkaç dakika sonra yeniden çalıştırın.
- 05 geri dönüş görevleri, görev geçmişini ve bildirimleri birlikte siler (yalnız görev sayısı gösterilir).
- Yeni kod tablo yokken de güvenle çalışır (Bugün görev bölümü olmadan açılır); bu yüzden önce birleştirme, sonra 01–04 güvenlidir.
