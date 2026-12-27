# Yayında olmayan sitenin ayarları ve ziyaretçi formunun ofis sınırı runbook'u — `supabase/pending/20270621000001_site_closed_guard.sql` (KS)

Bekleyen migration'ı canlıda **tek başına** uygulayan betikler. Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır.
CI `scripts/rehearse-runbooks.sh` ile yerel veritabanında prova eder. **Canlıya uygulanmadı.**

| Konu | Durum |
|---|---|
| Kapalı site | Site yayında değilken herkese açık ayar yanıtı yalnız bilgi sayfasında görünen alanları taşır (ad, logo, site simgesi, renkler, telefon, e-posta). Yayındaki siteler, ofisin üyeleri, platform yöneticisi ve sunucu için yanıt aynıdır |
| Form sınırı | Ofis başına saatte en çok 60 site formu (iletişim, ilan, randevu, değerleme, arama talebi). Dolunca ziyaretçi telefona yönlenir. Panelden eklenen talep, sunum randevusu ve Excel etkilenmez |
| Sıra | Bekleyen paketlerin **sonuncusu**: `extension_type` → `payment_refund` → `listing_fields` → `site_only` → `site_closed_guard`. Ötekilerin hiçbiri bu iki fonksiyona dokunmaz; geri alma sırası da serbesttir |
| Bağımlılık | `site_visibility` ve `form_safety` (canlıda uygulanmış) |
| Kod sırası | **Önce kod.** Panel ve imzalı site önizlemesi, yayında olmayan ofisin ayarlarını bu sürümde sunucu istemcisiyle okur (`src/platform/tenant/tenant.ts`). Kod yayında, paket uygulanmamışken her şey bugünkü gibi çalışır; kapalı sitenin formu yine reddedilir (denetim uygulamadadır) |
| Mevcut veri | Değişmez; 03 ve 05 kayıt sayılarını, sahibi ve yetkiyi işlem içinde karşılaştırır |
| Kesinti | Yok; `lock_timeout` 3 sn, aşılırsa hiçbir şey değişmez |
| Geri alma | `05_rollback.sql` — iki fonksiyon önceki tanımına birebir döner |

Paket kuruluyken `form_safety/04` `submit_lead` özetini farklı bulur; bu beklenir. `form_safety` 03 ya da 05 çalıştırılacaksa önce bu paket geri alınır.

**Sıra:** taze yedek → 01 (DUR yok) → 02 (sakla) → 03 → 04 (1–4 TAMAM; 5 ve 6, 02 ile aynı) → panelde "Siteyi önizle".
