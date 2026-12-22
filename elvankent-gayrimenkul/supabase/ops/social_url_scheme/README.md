# Sosyal bağlantı şeması runbook'u — `supabase/pending/20270614000001_social_url_scheme.sql` (SU, M-01)

Bekleyen migration'ı canlıda **tek başına** uygulayan betikler. Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır.
CI `scripts/rehearse-runbooks.sh` ile yerel veritabanında prova eder.

**Ne yapar:** `organization_settings` tablosundaki altı sosyal medya sütununa (Instagram, Facebook, X, YouTube, LinkedIn,
TikTok) **yeni ya da değişen** değer yalnız `http://` / `https://` ile başlayan, ana makinesi olan, boşluk ve denetim karakteri
içermeyen bir adres olabilir. `javascript:`, `data:`, `vbscript:`, şemasız ya da `//` ile başlayan değer reddedilir
(`social_url_invalid`). Kural tetikleyicidedir: yayın / geri alma, KARAYS süper yöneticisi, service_role ve doğrudan veri API'si
aynı kurala tabidir. NULL ve boş metin serbesttir.

**Neden NOT VALID CHECK değil:** NOT VALID kısıt satır her güncellendiğinde satırın tamamını sınar; canlıda şemasız eski bir
değer varsa o ofisin ilgisiz her ayar değişikliği reddedilirdi. Tetikleyici yalnız değişen sütunu sınar.

| Konu | Durum |
|---|---|
| Bağımlılık | Yok (temel şema 20261018000001) |
| Kod sırası | Serbest: formlar zaten https ister; yeni kod veritabanında kalmış eski değeri bağlantı yapmaz |
| Mevcut veri | Değişmez ve silinmez. 01 satır 5: kurala uymayan değeri olan ofis **sayısı** (içerik yazdırılmaz) |
| Kesinti | Tetikleyici ekleme kısa tablo kilidi; `lock_timeout` 3 sn |
| Geri alma | `05_rollback.sql` — tetikleyici ve fonksiyon kaldırılır; veri silinmez |

**Canlıya geçişten önce:** `01_preflight.sql` salt okunur oturumda çalıştırılır. 5. satır 0 değilse ilgili ofis(ler)in
bağlantısı sahip tarafından incelenir ve ofisle birlikte düzeltilir (bu betikler veriyi değiştirmez). Eski bir değer o
ofisin geri alma (site_rollback) adımını, değer değişecekse, `social_url_invalid` ile durdurabilir.

**Sıra:** taze yedek → 01 → 02 → 03 → 04 (1. satır TAMAM) → kabul testi: panelde (Şirket bilgileri ya da Site › Marka)
`https://instagram.com/ofis` kaydedip yayınlayın → sitede görünür.

Testler: `tests/security/social-url-scheme.test.mjs` (SU-01…06), `tests/unit/social-url-scheme.test.mjs`.
