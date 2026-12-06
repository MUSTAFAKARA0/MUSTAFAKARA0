# Müşteri yönetimi ve danışman görünürlüğü (P2-A, CM)

Kaynak: `supabase/pending/20261209000001_customer_management.sql`. Sahibin onayı: "KARAYS 3.0 – P2-0 Kabulü ve P2-A Başlangıç Onayı" §5.
**Canlıya uygulama ayrı yazılı onaya tabidir.** Ön koşul: P2-0 (feature_matrix), L (subscription_entitlements), tenant_hardening.

## Ne değişir

- **Mevcut ofisler:** görünürlük `all` ile başlar — danışmanlar bugün ne görüyorsa onu görür, atama bugünkü gibi serbesttir.
- **Yeni ofisler:** `own` ile başlar (danışman yalnız kendine atanmış kayıtları görür; sahip ve yönetici hepsini).
- Panelde: müşteri profili (yaşam döngüsü, tip, tercih edilen kanal, bölge, sorumlu), etiketler, ek iletişim bilgileri, kopya
  tespiti ve birleştirme, arşiv, kişisel veri indirme, anonimleştirme, kalıcı silme (yalnız sahip), toplu devir, havuzdan üstlenme,
  Ayarlar › Danışman görünürlüğü.
- P2-0 düzenleme kilidi: devir (atama) ve arşiv kısıtlı ofiste açık; anonimleştirme kilide takılmaz (KVKK, her aşamada).

## Sıra

| Adım | Dosya | Ne yapar | Beklenen |
|---|---|---|---|
| 1 | `01_preflight.sql` | Yalnız okur | Hiçbir satırda **DUR** yok |
| 2 | `02_save_state.sql` | Yalnız okur; geri dönüş referansı | Çıktıyı saklayın |
| 3 | `03_apply.sql` | Tek işlem; kendi kontrolünü yapar, tutmazsa her şeyi geri alır | `all` = ofis sayısı |
| 4 | `04_postflight.sql` | Yalnız okur | 1–8 **TAMAM**, 9–10 BİLGİ (10 = 02 satır 4) |
| — | `05_rollback.sql` | Geri dönüş (gerekirse) | DUR yoksa tek işlemde geri alır |

Supabase SQL Editor: her dosyayı ayrı **New query** olarak yapıştırıp **Run**. 03 "yıkıcı işlem" uyarısı verebilir (eski
tetikleyici silinip yeniden kurulur); onaylayın.

## Uyarılar

- P2-0 runbook'u (`feature_matrix/03_apply.sql`) CM'den SONRA yeniden çalıştırılırsa düzenleme kilidi FM gövdesine döner:
  ardından `customer_management/03_apply.sql` yeniden çalıştırılmalıdır (04 satır 7 bunu yakalar).
- Yedekten geri yüklemeden sonra (zorunlu adım): `select public.privacy_reapply_erasures();` (service_role / SQL Editor).
  Silme defterindeki anonimleştirme ve kalıcı silmeleri yeniden uygular; sonuç `{"anonymized": n, "purged": m}`.

## Geri dönüşten önce

05; silme defterinde kayıt, ek iletişim / etiket ya da anonimleştirilmiş müşteri varsa durur. Bu veriler kaybolmasın diye önce
dışa aktarın (ör. SQL Editor'de `select * from public.privacy_erasure_ledger` → CSV). Anonimleştirilmiş müşteriler için geri
dönüş önerilmez: eski kısıt (telefon ya da e-posta zorunlu) bu kayıtları kabul etmez.
