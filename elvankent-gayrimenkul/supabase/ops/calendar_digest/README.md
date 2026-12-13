# Takvim ve sabah özeti (P2-C2, CD)

Kaynak: `supabase/pending/20270105000001_calendar_digest.sql`. Sahibin onayı: "P2-C2 (Takvim ve Sabah Özeti) geliştirmesine başlamanı
onaylıyorum"; sabah özeti paket hakkı: Profesyonel + Kurumsal. **Canlıya uygulama ayrı yazılı onaya tabidir.** Ön koşul: P2-C1 (tasks_today).

## Ne değişir

- Takvim için YENİ TABLO YOK: mevcut randevu ve görev tabloları okunur. Bu migration yalnız sabah özeti içindir.
- Yeni tablolar: `digest_prefs` (kullanıcı + ofis tercihi; varsayılan KAPALI), `digest_runs` (gönderim kaydı; gün başına tek satır,
  kişisel veri yok). Yeni paket anahtarı `notify.morning_digest` (Profesyonel + Kurumsal).
- Mevcut müşteri, talep, randevu, görev ve abonelik verisi değişmez.
- **E-posta gönderimi bu migration ile BAŞLAMAZ.** Üç koşulun hepsi gerekir: (1) Vercel'de `MORNING_DIGEST_ENABLED=1` (sahibin
  onayıyla), (2) kullanıcının Hesabım → Bildirimler'den açması, (3) uygunluk (paket + etkin abonelik, doğrulanmış e-posta, etkin
  üyelik, demo olmayan ofis).

## Sıra

| Adım | Dosya | Ne yapar | Beklenen |
|---|---|---|---|
| 1 | `01_preflight.sql` | Yalnız okur | Hiçbir satırda **DUR** yok |
| 2 | `02_save_state.sql` | Yalnız okur; geri dönüş referansı | Çıktıyı saklayın |
| 3 | `03_apply.sql` | Tek işlem; kendi kontrolünü yapar, tutmazsa her şeyi geri alır | tercih_sayisi 0 |
| 3 (telefon) | `03_parca_1…2.sql` | Aynı gövde, sırayla; her parça tek işlem; son parça bütünlük kontrolü | Parça 2 sonunda tercih_sayisi 0 |
| 4 | `04_postflight.sql` | Yalnız okur | 1–5 **TAMAM**, 6 = 0 / 0, 7–8 = 02, 9 = 02 + 2 |
| — | `05_rollback.sql` | Geri dönüş (gerekirse) | Açık tercih yoksa tek işlemde geri alır |

## Uyarılar

- Yeni tablolar 1. parçada oluşturuldukları anda RLS ile kilitlenir: yarım kurulumda da istemci okuyamaz / yazamaz.
- Sakin bir saatte çalıştırın. "lock timeout" (55P03) alınırsa hiçbir şey değişmemiştir; aynı parçayı birkaç dakika sonra yeniden çalıştırın.
- 05, sabah özetini açmış kullanıcı varsa DURUR (kontrolsüz veri kaybı yok); bilinçli geri dönüş 05'in başındaki açıklamadaki ayarla
  (psql'de PGOPTIONS ile; ayrı bir oturumda verilen SET geçerli olmaz).
- Yeni kod tablo yokken de güvenle çalışır (Hesabım'da bildirim bölümü gizli; zamanlanmış gönderim "schema" diyerek atlar).
