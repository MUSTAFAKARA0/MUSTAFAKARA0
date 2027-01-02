# Yedekleme ve geri yükleme

> Gece yedeği `elvankent-backup` iş akışıyla alınır (04:23 TR; GitHub çoğunlukla daha geç başlatır). Güncel durum için iş akışının son koşularına bakın.

## İki ayrı yedek: sağlayıcının yedeği ≠ KARAY'ın yedeği

| | Sağlayıcı yedeği (Supabase) | KARAY'ın kontrol ettiği yedek |
| --- | --- | --- |
| Ne | Supabase'in proje yedeği / PITR | `pg_dump` (özel biçim, yetkiler dahil) + Storage dosyaları + kritik veri parmak izi |
| Nerede | Supabase altyapısında | KARAY'ın S3 uyumlu yedek deposunda (R2 / B2 / S3 — Supabase'ten bağımsız) |
| Kapsam | Veritabanı. **Storage dosyalarını (fotoğraf, logo) kapsamaz.** | Veritabanı + tüm Storage kovaları |
| Sıklık / saklama | Sağlayıcı yedeğine güvenilmez; plan ve yedek durumu depo dışında izlenir. | Her gece 04:23 (TR). Veritabanı: `BACKUP_RETENTION_DAYS` (varsayılan **30 gün**). Silinen/değişen dosyaların eski kopyaları: silindiği geceden sonra **90 gün**. |
| Kim geri yükler | Supabase paneli (Restore / PITR) | KARAY (aşağıdaki prosedür) |
| Sağlayıcı kapanırsa / hesap erişimi kaybolursa | Kullanılamaz | Kullanılabilir |

"Supabase zaten yedekliyor" varsayımı yapılmaz: sağlayıcı yedeği ek bir güvencedir; KARAY'ın asıl güvencesi kendi deposundaki yedektir.

**Hedefler (ilk 10–20 müşteri için):** RPO ≤ 24 saat (gece yedeği; sağlayıcıda PITR açıksa dakikalar), RTO ≤ 4 saat (tam geri yükleme + son kontrol + smoke test).

## Otomatik günlük yedek (GitHub Actions)

`.github/workflows/elvankent-backup.yml` her gece 04:23 (TR) — veritabanı adımı `scripts/backup-db.sh` betiğini çalıştırır (yerel tatbikat da aynı betiği kullanır):
1. `pg_dump --format=custom --no-owner` → `BACKUP_BUCKET/db/db-TARIH.dump` (okunabilirlik `pg_restore --list` ile doğrulanır). **Yetkiler (GRANT/REVOKE) yedekte kalır** — bkz. "Neden `--no-privileges` YOK".
2. Kritik veri parmak izi (`supabase/ops/backup_fingerprint.sql`) → `db-TARIH.fingerprint.txt` ve tablo başına satır sayıları (`supabase/ops/backup_table_counts.sql`) → `db-TARIH.tables.txt`. **Dump ile aynı anlık görüntüden** alınır (`pg_export_snapshot` + `pg_dump --snapshot`): yedek sırasında yazılan veri karşılaştırmayı bozmaz. Anlık görüntü paylaşılamazsa (bağlantı havuzu işlem kipindeyse) yedek yine alınır, uyarı yazılır.
3. `db-TARIH.sha256`: üç dosyanın SHA-256 özeti. Dört dosya depoya yüklendikten sonra `rclone check` ile depodakilerle karşılaştırılır.
4. Toplu silme denetimi: eşitlemeden önce canlı ile yedek listelenir. Bir gecede bütün kovalarda **toplam 500'den çok ve yedekteki bütün dosyaların beşte birinden çok** dosya ya da bir kovada **20'den çok ve yedekteki dosyaların yarısından çok** dosya silinmişse iş kırmızı biter; hiçbir dosya taşınmaz, saklama temizliği de koşmaz (bkz. "Toplu silme uyarısı"). Yalnız silinen dosyalara bakar; içeriği değişen dosyayı saymaz.
5. Storage kovaları (`media-originals`, `media`, `branding`, `property-images`) → `BACKUP_BUCKET/storage/current/…` (rclone sync; silinen/değişen dosyalar `storage/deleted/TARIH/…` altına taşınır).
6. Saklama: veritabanı yedekleri (dört dosya birlikte) `BACKUP_RETENTION_DAYS` gün. Silinen dosyaların kopyaları 90 gün: süre dosyanın tarihinden değil, `storage/deleted/TARIH` klasör adındaki günden sayılır; 90 günü dolan klasör bütünüyle silinir. Adı bu biçimde olmayan klasöre dokunulmaz.

İstemci sürümü (Backup #39 sonrası): iş akışı `postgresql-client-17` kurar, `/usr/lib/postgresql/17/bin`'i sonraki adımların PATH'ine ekler ve `psql`, `pg_dump`, `pg_restore`'un bu dizinden ve 17 ana sürümünden geldiğini denetler; değilse ya da sunucu ana sürümü istemciden yeniyse yedeğe **başlamadan** hata verir. Sunucu 18'e geçerse iş akışındaki `PG_MAJOR`/`PG_BIN` güncellenir.

rclone sürümü (Backup #43 sonrası): Ubuntu paketi (1.60.1) Cloudflare R2'ye yüklemeden sonraki HEAD isteğinde HTTP 501 alıyordu (elvankent-r2-diagnose #5: 1.60.1'de `r2 HEAD 501`, 1.75.2'de yok; Supabase okumaları ve SHA-256 doğrulamaları iki sürümde de temiz). İş akışı sabit `rclone v1.75.2`'yi resmî GitHub sürümünden indirir, SHA-256 özetini doğrular ve sürüm tam eşleşmezse yedeğe başlamaz. Yükleme sonrası doğrulama (HEAD) korunur (`--s3-no-head` kullanılmaz).

Güvenlik ve görünürlük:
- `ELVANKENT_BACKUP_ENABLED` `true` değilken **"Yedek alınmadı"** uyarısı ve iş özeti yazılır (`backup-disabled` işi); eksik değişken/sır varsa yedek işi yalnızca eksiklerin **adlarını** yazıp durur.
- Log'a kayıt sayısı, dosya boyutu, bağlantı adresi, kullanıcı adı veya dosya içeriği yazılmaz (depo herkese açık olduğu sürece Actions logları da herkese açıktır). Hata mesajlarında bağlantı adresi, sunucu, kullanıcı, rol ve veritabanı adı `<gizlendi>` olarak yazılır.
- Storage adımında rclone varsayılan `NOTICE` log düzeyinde çalışır; aktarım istatistikleri `INFO` düzeyinde olduğu için yazılmaz ([rclone: `--stats-log-level`](https://rclone.org/docs/#stats-log-level)). Hata satırları da günlüğe yazılmaz (Backup #43: yollar kurum ve ilan kimliklerini içeriyordu): rclone çıktısı geçici dosyaya gider, ekrana `scripts/rclone-log-summary.sh` ile yalnız hata türleri ve HTTP durum kodlarının sayısı basılır; yol, UUID, kova yolu ve adres maskelenir.
- İzin: yalnızca `contents: read`. Yedek kovası **özel** olmalıdır (orijinal fotoğraflar `media-originals` dahil).

### Toplu silme uyarısı
Sınır fotoğraf değil **dosya** sayar ve bütün ofislerin toplamına bakar. Bir fotoğraf en çok 7 dosyadır (özgün + 6 boyut); 20 fotoğraflı ilan yaklaşık 140, 50 fotoğraflı ilan 350 dosyadır.

| Yedekteki dosya | Toplam sınırı | Yaklaşık karşılığı (20 fotoğraflı ilan) |
| --- | --- | --- |
| 2.500'e kadar | 500'den çok silme | Aynı gece 4 ilanın kalıcı silinmesi yedeği durdurur; elle onay gerekir |
| 5.600 (40 ilan) | 1.120'den çok silme | 8 ilan geçer, 9 ilan durdurur |
| 14.000 (100 ilan) | 2.800'den çok silme | 20 ilan geçer, 21 ilan durdurur |

Depo büyüdükçe sınır da büyür: bir ofisin bütün dosyaları gitse bile toplamın beşte birini ve kovanın yarısını geçmiyorsa uyarı çıkmaz. Silinenler o durumda da `storage/deleted/TARIH` altında 90 gün durur.

"Toplu silme" hatası çıkan gecede veritabanı yedeği alınmıştır; fotoğraf yedeği bir önceki gecenin hâliyle durur ve o günkü yeni dosyalar yedeklenmez. Aynı gün bakın:

1. Hangi dosyalar gitmiş, kendi bilgisayarınızda listeleyin (yalnız okur; `supa` ve `dest` uzakları iş akışındaki ayarlarla tanımlı olmalı). Her kova için:
   ```bash
   rclone check "dest:$BUCKET/storage/current/media" supa:media --one-way --size-only --missing-on-dst silinenler.txt
   ```
2. **Beklenmeyen kayıp:** iş akışını onay kutusuyla çalıştırmayın. Önce kayıp dosyaları `storage/current`'tan geri yükleyin ("Fotoğraflar ve marka görselleri"); sonraki gece iş kendiliğinden yeşile döner.
3. **Bilerek yapılan silme** (ör. bir ofisin kapatılması): Actions › elvankent-backup › **Run workflow** › "Toplu silme bilerek yapıldı" kutusunu işaretleyip bir kez çalıştırın. Onay yalnız o koşu içindir; silinenler yine `storage/deleted/TARIH` altında 90 gün durur.

Zamanlama kuralları (GitHub): zamanlanmış iş akışı yalnızca varsayılan dalda çalışır; yoğunlukta gecikebilir veya düşürülebilir (gözlenen: 01:23 UTC yerine 06:37–07:38 UTC, yani 5–6 saat gecikme); herkese açık depoda 60 gün hiç etkinlik olmazsa GitHub zamanlanmış iş akışlarını kendiliğinden kapatır. Gece yedeğinin alınıp alınmadığını bu yüzden `elvankent-yedek-izleme` iş akışı ayrıca denetler.

### Açılış kapısı (yeni bir kurulum için kontrol listesi)
- [ ] Yedek deposu: Cloudflare R2, Backblaze B2 veya AWS S3'te bir kova ("versioning" açık önerilir) ve yalnızca bu kovaya yazabilen erişim anahtarı.
- [ ] Supabase › Project Settings › Storage › **S3 Connection**: S3 erişimini açın, uç nokta, bölge ve erişim anahtarı oluşturun.
- [ ] Supabase › Project Settings › Database › Connection string (Session pooler, IPv4): `SUPABASE_DB_URL`.
- [ ] GitHub › Settings › Secrets and variables › Actions:
  - Secrets: `SUPABASE_DB_URL`, `SUPABASE_S3_ENDPOINT`, `SUPABASE_S3_REGION`, `SUPABASE_S3_ACCESS_KEY_ID`, `SUPABASE_S3_SECRET_ACCESS_KEY`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY`
  - Variables: `ELVANKENT_BACKUP_ENABLED=true`, `BACKUP_BUCKET`, (isteğe bağlı) `BACKUP_S3_PROVIDER` (ör. `Cloudflare`, `AWS`), `BACKUP_RETENTION_DAYS`
- [ ] Actions › elvankent-backup › **Run workflow** ile elle çalıştırın (**Branch: `claude/elvankent-real-estate-platform-vxq9dj`** — KI-41: yedek sırları `uretim-yedek` ortamında, yalnız production dalından verilir; başka daldan başlatılan yedek dal sınırına takılır); yeşil bitmeli ("Yedek alınmadı" uyarısı görünmemeli), depoda `db-TARIH.dump` + `.fingerprint.txt` + `.tables.txt` + `.sha256` ve `storage/current/…` oluşmalı. Log'da "Ortak anlık görüntü alınamadı" uyarısı varsa `SUPABASE_DB_URL` oturum (session) kipindeki bağlantı olmalıdır.
- [ ] Bu yedeği indirip bir **test** sunucusunda `scripts/restore-drill.sh` ile geri yükleyin (aşağıdaki "Geri yükleme tatbikatı"); tatbikat "başarılı" bitmeli.
- [ ] Supabase › Database › Backups: planın sunduğu yedek/PITR durumunu okuyup kendi depo dışı kaydınıza yazın.

## Elle yedek (bilgisayarınızdan)

```bash
# Gece yedeğiyle aynı betik: dump + parmak izi + tablo sayıları (aynı anlık görüntü) + SHA-256
SUPABASE_DB_URL="postgresql://…" OUT_DIR=./yedek bash scripts/backup-db.sh
(cd yedek && sha256sum -c db-*.sha256)                     # dosyalar bozulmamış mı
npm run backup:storage -- --out=./yedek/storage            # artımlı: değişmeyen dosyalar atlanır; manifest.json (her dosyanın SHA-256'sı)
npm run restore:storage -- --from=./yedek/storage --verify # yedek klasörü manifest'le birebir mi (Supabase'e bağlanmaz)
```
Bağlantı adresini komut geçmişine yazmamak için değişkeni bir dosyadan okuyun (`set -a; . ./.env.yedek; set +a`); dosyayı depoya eklemeyin.

## Geri yükleme

### Tam geri yükleme (veritabanı)
> **Başıboş dosya süpürmesi (KI-38, bekleyen D):** geri yüklemeden ÖNCE Vercel'de `MEDIA_STRAY_SWEEP=off` yapın (yeniden dağıtımla). Yalnız veritabanı geri yüklenince (dosyalar yerinde, satırlar eski) günlük temizlik, satırı geri giden ama dosyası yeni olan fotoğrafları "başıboş" sayıp silebilir. Dosyalar doğrulanıp tutarlılık sağlanınca değişkeni kaldırın.

0. **Önce bütünlük:** `sha256sum -c db-TARIH.sha256` → üç dosya da "OK" olmalı. Uyuşmuyorsa bu yedeği kullanmayın; bir önceki geceninkine geçin.
1. **Hedef boş olmalı**: yeni bir Supabase projesi (aynı bölge) veya boş bir veritabanı. Canlının üzerine doğrudan geri yükleme yapılmaz.
   > **Faz 3 uyarısı (prova edilmedi):** Yeni bir Supabase projesi boş değildir; `auth`, `storage` ve eklenti şemaları hazır gelir. KARAY'ın tam dump'ı yalnızca **boş PostgreSQL'e** geri yüklenerek doğrulandı (`scripts/restore-drill.sh`). Supabase'in yeni projeye geri yükleme için resmi yöntemi farklıdır: rol, şema ve veri ayrı dökülür (`supabase db dump --role-only` / şema / `--data-only`), `psql --single-transaction` ile `SET session_replication_role = replica` altında yüklenir; `auth` / `storage` şemalarına eklenen politika ve tetikleyiciler ayrıca yeniden kurulur ([Supabase: Backup and Restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore)). Gerçek bir test projesinde prova yapılmadan aşağıdaki 2. adımın yeni Supabase projesinde hatasız çalışacağı **varsayılmamalıdır** (Açılış kapısı).
2. `pg_restore --single-transaction --dbname "postgresql://…HEDEF…" db-TARIH.dump` — **`--no-owner` ve `--no-privileges` KULLANMAYIN.** Bu komut Supabase rolleri bulunan boş bir sunucu içindir ve `supabase_admin` ile bağlanır: nesnelerin sahibi değişirse Auth ve Storage servisleri açılmaz (yerelde denendi, 02.01.2027). Yeni Supabase projesinde bu hesap verilmez; orada 1. adımdaki uyarıda anlatılan resmî yöntem kullanılır. Tatbikat betiği yalnız veriyi karşılaştırır, servisleri açmaz; bu yüzden `--no-owner` kullanır. Tek işlem: hata olursa hedefte yarım geri yükleme kalmaz.
3. Son kontrol: `psql "…HEDEF…" -f supabase/ops/postflight_v2.sql` → tüm "durum"lar TAMAM (KARŞILAŞTIRIN satırları hariç). Özellikle 18, 23, 24, 25: yalnızca sunucuya açık fonksiyonların istemciye kapalı olduğunu doğrular.
4. Parmak izi: `psql "…HEDEF…" -X -q -At -f supabase/ops/backup_fingerprint.sql | diff db-TARIH.fingerprint.txt -` → çıktı boş olmalı. Tablo sayıları: aynı şekilde `backup_table_counts.sql` ile `db-TARIH.tables.txt` (yedeği alan rolün göremediği tablolar listede yoktur; `scripts/restore-drill.sh` bunu kendisi süzer).
5. **Silmeleri yineleyin** (aşağıdaki "Silmeleri yineleme"): yedekten sonra silinen ya da anonimleştirilen müşteriler ve silinen KARAYS talepleri geri gelmiştir. Uygulama hedefe bağlanmadan önce yapılır.
6. Uygulamanın ortam değişkenlerini (Vercel) hedef projeye çevirin, `/api/health` ve bir ilan sayfasıyla smoke test yapın.

Sağlayıcı yedeğiyle (Supabase › Database › Backups / PITR › Restore) geri yüklendiğinde de 3–6. adımlar aynen uygulanır. Parmak izi ve tablo sayıları sunucu dilinden ve saat diliminden bağımsızdır (Faz 3); farklı bir sunucuya yüklemede de birebir karşılaştırılır.

### Silmeleri yineleme
Silme defteri (`privacy_erasure_ledger`) aynı veritabanındadır; geri yüklenen defterde yedekten sonraki silmeler yoktur. Bu adım kendiliğinden çalışmaz, elle yapılır. Defterde ad ya da telefon yoktur, yalnız kayıt kimliği ve işlem vardır.

Defteri bulabildiğiniz **en yeni** kaynaktan alın: canlı hâlâ açılıyorsa canlıdan (sağlayıcı yedeğiyle aynı projenin üzerine dönülecekse **geri yüklemeden önce**); açılmıyorsa en yeni gece yedeğinden (ayrı, boş bir veritabanına yükleyip oradan). Daha eski bir yedeğe dönseniz bile defter en yenisinden alınır.

```bash
psql "postgresql://…CANLI…" -X -q -v ON_ERROR_STOP=1 -c "\copy (select organization_id, subject_type, subject_id, action, created_at from public.privacy_erasure_ledger order by id) to 'silme-defteri.csv' csv"
psql "postgresql://…HEDEF…" -X -q -At -v ON_ERROR_STOP=1 --single-transaction <<'SQL'
create temp table defter (organization_id uuid, subject_type text, subject_id uuid, action text, created_at timestamptz);
\copy defter from 'silme-defteri.csv' csv
insert into public.privacy_erasure_ledger (organization_id, subject_type, subject_id, action, created_at)
select d.* from defter d
 where exists (select 1 from public.organizations o where o.id = d.organization_id)
   and not exists (select 1 from public.privacy_erasure_ledger l where l.subject_id = d.subject_id and l.action = d.action);
select public.privacy_reapply_erasures();
select 'geri gelen silinmiş müşteri: ' || count(*) from public.privacy_erasure_ledger l join public.customers c on c.id = l.subject_id
 where l.action = 'purge' or c.anonymized_at is null;
SQL
```
İlk satır kaç müşterinin anonimleştirildiğini ve silindiğini yazar (`{"purged": m, "anonymized": n}`); son satır **0** olmalıdır. Komut ikinci kez çalıştırılırsa bir şey değiştirmez. Bitince `silme-defteri.csv` dosyasını silin.

**Silinen KARAYS talepleri** (konsoldaki "Talebi sil") bu deftere yazılmaz; yalnız işlem kaydı kalır (`platform.lead_deleted`, talebin kimliğiyle). Aynı en yeni kaynaktan alıp hedefte yeniden silin:

```bash
psql "postgresql://…CANLI…" -X -q -v ON_ERROR_STOP=1 -c "\copy (select distinct a.target_id from public.audit_logs a where a.action = 'platform.lead_deleted' and a.target_id is not null and not exists (select 1 from public.platform_leads p where p.id::text = a.target_id)) to 'silinen-talepler.csv' csv"
psql "postgresql://…HEDEF…" -X -q -At -v ON_ERROR_STOP=1 --single-transaction <<'SQL'
create temp table silinen_talep (id uuid);
\copy silinen_talep from 'silinen-talepler.csv' csv
with silinen as (delete from public.platform_leads p using silinen_talep s where p.id = s.id returning p.id)
select 'yeniden silinen talep: ' || count(*) from silinen;
select 'geri gelen silinmiş talep: ' || count(*) from public.platform_leads p join silinen_talep s on s.id = p.id;
SQL
```
Son satır **0** olmalıdır. Komut yinelenebilir. Bitince `silinen-talepler.csv` dosyasını silin.

Sınırlar:
- Canlı tamamen kaybolduysa son gece yedeğinden sonraki silmeler (en çok bir günlük; yedek gecikmişse daha uzun) defterden ve işlem kaydından bulunamaz. O aralıktaki silme isteklerini yazışmalardan bulup panelde yeniden yapın.
- Defter yalnız müşteri anonimleştirme ve kalıcı silmelerini tutar; KARAYS talepleri için yukarıdaki ayrı adım gerekir. Silinen ofisler için: [ofis-teslim-silme.md](operations/ofis-teslim-silme.md) › "Yedekten geri dönülürse".
- `silinen-talepler.csv` içindeki kimlikler hedefin işlem kaydına geçmez. Hedef canlı olduktan sonra ikinci bir geri yükleme yapılırsa bu talepler için önceki canlıya ya da onun en yeni yedeğine de bakın.
- Yedek, talep notu kuralından önce alınmışsa ek adım gerekir: `supabase/ops/lead_note_anonymize/README.md` › "Yedekten geri yükleme sonrası".

### Neden `--no-privileges` YOK
FAZ 0 provasında `--no-privileges` ile alınan bir yedek boş veritabanına geri yüklendi: veritabanının yetki kısıtlamaları (REVOKE) kayboldu ve **yalnızca sunucu anahtarıyla çağrılması gereken 81 güvenlik fonksiyonu** (davet kabulü, alan adı işlemleri, şifre sıfırlama sınırı, KARAY talep kaydı…) anonim istemciye açıldı (11 → 92). Son kontrol bunu 18, 23, 24 ve 25. satırlarda HATA olarak yakaladı. Yetkiler korunarak alınan yedekte aynı geri yükleme 21/21 TAMAM ve parmak izi birebir aynı çıktı. İş akışı bu nedenle düzeltildi.

### Fotoğraflar ve marka görselleri (Storage)
```bash
npm run restore:storage -- --from=./yedek/storage --verify            # yalnızca SHA-256 denetimi (Supabase'e bağlanmaz)
npm run restore:storage -- --from=./yedek/storage                     # KURU ÇALIŞTIRMA: yüklenecek adayları gösterir
npm run restore:storage -- --from=./yedek/storage --apply --target=<proje>.supabase.co   # eksik dosyaları yükler (var olanlara dokunmaz); --target hedefi teyit eder
npm run restore:storage -- --from=... --buckets=media-originals --apply --overwrite --target=<proje>.supabase.co   # yalnızca gerekiyorsa üzerine yazar
```
Her dosya yüklenmeden önce `manifest.json`'daki SHA-256 ile karşılaştırılır; uyuşmayan (bozuk) dosya **yüklenmez** ve hatalı sayılır (çıkış kodu 2). Manifest yoksa uyarı verilir ve doğrulamasız yüklenir.
GitHub iş akışının yedeği S3 deposundadır: önce `rclone copy dest:BACKUP_BUCKET/storage/current ./yedek/storage` ile indirin. **Bu yedekte `manifest.json` yoktur** (gece işi rclone ile kovadan kovaya kopyalar): `--verify` "manifest yok" diyerek 1 ile çıkar, `--apply` doğrulamasız yükler. Bütünlük burada rclone'un aktarım denetimine dayanır; SHA-256 manifest'i yalnızca `npm run backup:storage` ile alınan yedekte vardır.

**Tam geri yüklemeden sonra `--overwrite` zorunludur.** (Bekleyen C/KI-37 uygulanmış bir veritabanında, sonlanmış medya nesnelerinin üzerine `service_role` da yazamaz: önce hedef projede bakım penceresi açılır, iş bitince kapatılır — `supabase/ops/media_storage_slots/README.md` "Tam geri yükleme sonrası".) Veritabanı geri yüklenince `storage.objects` kayıtları zaten vardır; Storage API `--apply` (üzerine yazmadan) yüklemeyi "zaten var" diye reddeder ve dosya **eksik kalır**. Bu durumda `--apply --overwrite` kullanın (Faz 3 tatbikatında doğrulandı; Supabase'in resmi taşıma betiği de `upsert: true` kullanır). Dosya türü uzantıdan, uzantısız `media-originals/…/original` dosyalarında ilk baytlardan belirlenir; kova yalnız görsel türlerini kabul eder.

### Tek bir ofisin / kaydın geri getirilmesi (kısmi kurtarma)
| Durum | Yapılacak |
| --- | --- |
| Ofis sitesinde yanlış yayın (tasarım, marka, SEO, menü) | Panel › Site yönetimi › **Geçmiş** › önceki sürümü "geri al" (veritabanında `site_config_revisions`; yedek gerekmez) |
| Silinen ilan | İlan silinince çöp kutusuna taşınır (`deleted_at`); ofis panelinden geri yüklenir (yedek gerekmez). Fotoğraf dosyası da silinmişse Storage geri yüklemesi (`--buckets=media,media-originals`) |
| Yanlışlıkla kaldırılan alan adı | Panel › Alan adı › yeniden ekle → TXT doğrulama → bağla (DNS kayıtları müşteride durduğu için dakikalar içinde aktif olur) |
| Bir ofisin verisinin (ör. ayarlar, sayfa metinleri, talepler) eski hâli gerekiyor | Yedeği **ayrı, boş** bir veritabanına geri yükleyin (Tam geri yükleme 1–3), ilgili satırları `organization_id` ile seçip kontrollü SQL ile canlıya aktarın. Canlıya toplu `pg_restore` yapılmaz. Adımlar aşağıda: "Tek ofisi kurtarma provası". |
| Tüm platform | Tam geri yükleme + Storage geri yükleme (`--apply --overwrite`; nesne kayıtları veritabanıyla birlikte gelir) + Vercel değişkenleri |

#### Tek ofisi kurtarma provası
```bash
DB_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres \
DRILL_URL=postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres node scripts/ofis-kurtarma-provasi.mjs
```
Yalnız yerelde ve kurgusal veriyle çalışır; uzak adresi reddeder. **31.12.2026 yerel sonucu:** iki ofisten birinin 12 müşterisi, 12 talebi ve 8 ilanı silindi, gece yedeğinin betiğiyle alınan yedekten geri geldi; öteki ofisin 68 tablosu (yedekten sonra eklenen kaydı dahil) aynı kaldı. Canlıda denenmedi; süre sözü verilmez.

Gerçek bir olayda izlenecek sıra (her adım ayrı onay ister, hazır canlı komutu yoktur):
1. Ofisten hangi kayıtların, ne zaman kaybolduğunu yazılı alın. Kaybı hâlâ silen bir işlem varsa önce onu durdurun.
2. O andan önceki en yeni yedeği **ayrı, boş** bir veritabanına yükleyin ve doğrulayın (Tam geri yükleme 0-4).
3. Canlının yeni bir yedeğini alın: kurtarma ters giderse dönülecek yer budur.
4. Yalnız o ofisin, canlıda **bulunmayan** satırlarını birincil anahtarla eşleştirip tek işlemde ekleyin. Var olan satırın üzerine yazmayın; yedekten sonra değişmiş kayıt korunur. Tetikleyiciler kapalı yazılır, yoksa eski kayıtlar için bildirim ve işlem kaydı üretilir.
5. Tetikleyiciler kapalıyken yabancı anahtar da denetlenmez: kopuk bağ sayısı sıfır olmalı, değilse işlemi geri alın.
6. Öteki ofislerin satır özetlerini öncesi ve sonrasıyla karşılaştırın; fark olursa geri alın.
7. **Silinmesi istenmiş kişiler geri gelmesin:** ekledikten hemen sonra "Silmeleri yineleme" adımını uygulayın.
8. Fotoğraf dosyaları ayrıdır: satır dönse de dosya silinmişse Storage yedeğinden getirilir.

### Migration geri dönüş stratejisi
- Her migration tek işlemdir: hata verirse otomatik geri alınır; sonraki dosyaya geçilmez.
- Her dosyanın başında **geri dönüş SQL'i** vardır (yalnızca fonksiyon/sütun ekleyen dosyalar için güvenlidir).
- Veri dönüştüren bir geçişten sonra kritik sorun çıkarsa: önceki Vercel dağıtımına "Promote" + geçiş öncesi alınan yedekten **yeni** projeye tam geri yükleme (docs/PRODUCTION_MIGRATION.md › Geri dönüş planı). Geçiş öncesi yedek, geçişin ilk adımıdır.

### Geri yükleme tatbikatı (`scripts/restore-drill.sh`)
```bash
ADMIN_DB_URL="postgresql://supabase_admin:postgres@127.0.0.1:54322/postgres" bash scripts/restore-drill.sh ./yedek 2026-10-11T0123Z
```
- **Yalnız yerel test sunucusu** (KI-24 şartı): adres yalnız `127.0.0.1` / `localhost` / `[::1]` + veritabanı adı olabilir; sorgu parametresi, uzak adres ve `PGHOSTADDR`/`PGSERVICE`/`PGSERVICEFILE` hiçbir araç çağrılmadan reddedilir (çıkış 2). Yerel `supabase start` yığınında süper kullanıcı (`supabase_admin`) gerekir: tam Supabase yedeği `postgres` rolüyle geri yüklenemez (realtime şeması). Betik yalnızca `karay_restore_drill_<zaman>` adlı **yeni** bir veritabanı oluşturur (`template0`); var olan hiçbir veritabanına yazmaz.
- **İki ayrı karar:** `BÜTÜNLÜK` (SHA-256 → dump okunabilir mi → geçici veritabanı → **tek işlemde** geri yükleme → parmak izi birebir → her tablonun satır sayısı birebir) ve `ŞEMA` (şema sürümü ↔ depodaki son migration; postflight). Canlıda henüz uygulanmamış migration'lar ve `supabase/pending` dosyaları **BİLGİ**'dir, başarısızlık değildir. Çıkış: 0 tamam/bilgi · 1 bütünlük hatası · 2 yalıtım · 3 şema/güvenlik hatası (RLS, yetki). `DRILL_RESULT=<dosya>` makine okunur özet yazar. Geçici veritabanı her durumda silinir; `KEEP_DB=1` incelemek için bırakır.
- Sentetik kuru prova (müşteri verisi yok): `scripts/restore-drill-synthetic.sh` (CI'da her gönderimde).
- Çıktı yalnızca adım durumlarını ve eşleşen satır/tablo sayısını yazar; kayıt içeriği veya kayıt sayısı yazmaz.

### Tatbikat (veya test geri yüklemesi) başarısız olursa: temizleme ve geri alma
| Ne oldu | Durum | Yapılacak |
| --- | --- | --- |
| SHA-256 uyuşmadı (1. adım) | Veritabanı oluşturulmadı | Bu yedeği kullanmayın. Depodan yeniden indirin (indirme bozulmuş olabilir) ve tekrar deneyin; yine uyuşmuyorsa bir önceki gecenin yedeğine geçin ve olay notu düşün. |
| Dump okunamadı (2. adım) | Veritabanı oluşturulmadı | Aynı. |
| Geri yükleme hatası (4. adım) | Tek işlem: geçici veritabanı boş kalır ve otomatik silinir | Hata ilk 20 satırda yazılır (bağlantı adresi gizli). Sık nedenler: hedefte Supabase rolleri yok, `pg_restore` dump'tan eski sürüm, eklenti eksik. Düzeltip tekrarlayın. |
| Geri yükleme yetki yüzünden durdu (4. adım): `permission denied to set parameter "log_min_messages"` | Tek işlem: hedef boş kalır | Neden: yükleyen hesap süper kullanıcı değil (`postgres`); yedekteki realtime fonksiyonları süper kullanıcı ister. Yerel yığında `ADMIN_DB_URL`'i `supabase_admin` hesabıyla verip yineleyin. Yeni bir Supabase projesinde bu hesap verilmez: orada tam `pg_restore` yerine Supabase'in resmî yöntemi (rol, şema ve veri ayrı) denenmelidir; bkz. "Tam geri yükleme" 1. adımdaki uyarı. |
| Parmak izi veya tablo sayısı farkı (5–6, BÜTÜNLÜK: HATA) | Geçici veritabanı otomatik silinir | Farklı tabloların yalnızca adları yazılır. Bir önceki yedekle tekrarlayın; iki yedekte de fark varsa yedek betiği / şema sorununu araştırın. Canlıya geri yükleme **yapılmaz**. |
| Son kontrolde HATA (8, çıkış 3; bütünlük TAMAM) | Geçici veritabanı silinir | HATA satırları yazılır. Şema geride iken "…uygulanmamış" satırları HATA değil BİLGİ'dir. 18, 23–25 yetki kaybı demektir: yedek `--no-privileges` ile alınmış olabilir. |
| Betik yarıda kesildi (Ctrl+C, makine kapandı) | Geçici veritabanı kalmış olabilir | `select datname from pg_database where datname like 'karay_restore_drill_%';` → her biri için `drop database "<ad>" with (force);` |
| Temizlik başarısız ("SİLİNEMEDİ") | Geçici veritabanı duruyor | Aynı komutla elle silin (`with (force)` açık bağlantıları kapatır). |

Tatbikat kaynak veritabanında hiçbir şeyi değiştirmez (yedek alma yalnızca okur). Production veritabanı tatbikat hedefi **olmaz**; production yedeği yalnızca test sunucusunda denenir.

## Gerçek yedekle prova (GitHub Actions)

`elvankent-restore-drill` iş akışı son gece yedeğini çalıştırıcıdaki **yerel** veritabanına yükler, bütünlüğü ve şemayı denetler, örnek Storage
dosyalarını karşılaştırır ve hepsini siler. Canlıya bağlanacak sırrı yoktur; günlüğe kayıt içeriği yazılmaz. Yalnız şu üç koşulla çalışır:

1. Depo değişkeni `RESTORE_DRILL_REAL_DATA_APPROVED=true` (depo sahibi açar, provadan sonra kapatır; kapalıyken iş atlanır).
2. GitHub ortamı `restore-drill`: her çalışma depo sahibinin onayını bekler.
3. Elle başlatma: Actions › `elvankent-restore-drill` › **Run workflow** (production dalı).

Gereken sırlar: yalnız okuma yetkili `RESTORE_S3_ACCESS_KEY_ID` ve `RESTORE_S3_SECRET_ACCESS_KEY`. Üç ayda bir yineleyin.

## Doğrulama kaydı (yerel, 30.12.2026)

Sahte dosya ve sahte müşteriyle; canlı veritabanına ve canlı depoya bağlanılmadı.

| Deneme | Sonuç |
| --- | --- |
| Silmeleri yineleme: üç müşterili kopya yedeklendi, sonra asılda biri anonimleştirildi, biri kalıcı silindi; yedek ayrı veritabanına yüklendi (PostgreSQL 17) | Geri yüklemede ikisi de geri geldi. Belgedeki komut `{"purged": 1, "anonymized": 1}` ve 0 yazdı; silinen yok, anonim olan anonim, üçüncü müşteri olduğu gibi. İkinci çalıştırma hiçbir şeyi değiştirmedi |
| Silinen dosyanın kopyası: iş akışının adımları rclone v1.75.2 ile yerel S3 sunucusunda | 100 gün önce yüklenip silinen dosyanın kopyası temizlikten sonra duruyor; 90 ve 95 günlük silme klasörleri gitti, 89 günlük duruyor |
| Toplu silme: aynı ortamda bir kovadaki 39 dosyanın 32'si silindi | Denetim hata ile durdu; yedekteki dosyalar aynı kaldı. Onayla çalıştırınca silinenler `storage/deleted` altına taşındı |
| Toplam sınırı: aynı ortamda 40 ilan × 20 fotoğraf (5.600 dosya) | 4 ilanın silinmesi (560 dosya) geçti ve kopyaları `storage/deleted` altına taşındı. Kalan 5.040 dosyanın 1.120'si silinince denetim hata ile durdu; hiçbir dosya taşınmadı |

## Doğrulama kaydı (FAZ 3, yerel, 11.10.2026)

Yerel PostgreSQL 16.13 (pg_dump 16.13) ve Supabase benzeri yerel Storage. Production veritabanına, gerçek Supabase projesine ve gerçek müşteri verisine **dokunulmadı**; yazma gerektiren denemeler `karay_p3_*` adlı geçici veritabanlarında ve geçici bir kovada yapıldı, sonda silindi.

| Deneme | Sonuç |
| --- | --- |
| D1: `scripts/backup-db.sh` (yerel ana veritabanı, ortak anlık görüntü) → `sha256sum -c` → `scripts/restore-drill.sh` | 3/3 dosya OK. Geçici veritabanına tek işlemde geri yükleme. Parmak izi **17/17**, tablo sayıları **71/71** (public + auth + storage tablolarının tamamı), son kontrol 22 TAMAM + 4 karşılaştırma satırı, **0 HATA**. Geçici veritabanı silindi; kaynağın parmak izi ve sayıları değişmedi |
| C1: yedek sürerken sürekli yazma (yedek başına ≈150 satır) — ortak anlık görüntü | Tatbikat başarılı (17/17, 72/72) |
| C2: aynı koşul, `BACKUP_SHARED_SNAPSHOT=off` (eski yöntem: dump ve sayım ayrı anlarda) | Tatbikat 5. adımda durdu: `fark: organization_settings` — tutarsız yedek yakalandı |
| F3: anlık görüntü dışa aktarılamıyor (benzetim) | `::warning` yazıldı, yedek yine alındı, tatbikat başarılı. **İlk denemede betik bu yolda çöküyordu** (coproc değişkeni silindi, `set -u`) → adlandırılmış boruyla düzeltildi |
| N1: kaynakta RLS'si kapalı tablo | 7. adım `HATA: RLS kapalı tablo var` → başarısız, geçici veritabanı silindi. (Tatbikat betiğinin ilk hâli `HATA: …` biçimli satırları saymıyordu → düzeltildi, birim testi eklendi) |
| I1: dump bozuk, özet eski | 1. adımda durdu; veritabanı **oluşturulmadı** |
| I2: parmak izinde bir karakter değişti, özet yenilendi | 5. adımda durdu: `fark: organizations` |
| I3: bir tablo sayısı değişti, özet yenilendi | 6. adımda durdu: `fark: auth.audit_log_entries` |
| I4: dump'ın veri bloğu bozuk, özet yenilendi | İçerik listesi okundu; 4. adım `could not uncompress data`; tek işlem → yarım veri yok, veritabanı silindi |
| F1 / F2: yanlış parola, erişilemeyen sunucu | Log'da sunucu ve kullanıcı `<gizlendi>`; parola ve adres yok |
| Aynı yedek C.UTF-8 ve ICU `en-US` veritabanında | Eski parmak izi `storage.objects` satırında **farklı**; yeni sürüm birebir aynı |
| Aynı veritabanı `PGTZ=UTC` ve `PGTZ=Europe/Istanbul` | Eski parmak izi 3 satırda **farklı** (organization_settings, properties, pages); yeni sürüm birebir aynı |
| Storage: `backup:storage` → `restore:storage --verify` | 2292 dosya, 0 hata; 2292/2292 SHA-256 doğrulandı |
| Storage: artımlı ikinci çalıştırma | 2292 dosya atlandı; hepsinin özeti manifest'te ve ilk manifestle 2292/2292 aynı; `--verify` geçti |
| Storage → ayrı geçici kova (238 dosya) | Kuru çalıştırma, sonra `--apply`: 238 yüklendi; kovadan geri indirilen 238/238 SHA-256 aynı |
| Bozuk dosya | Yüklenmedi (çıkış 2); kovada yok |
| Nesne kaydı var, dosya yok (tam geri yükleme sonrası durum) | `--apply`: "zaten var", dosya **hâlâ yok**; `--apply --overwrite`: 238/238 geri geldi, SHA-256 aynı |

## Doğrulama kaydı (FAZ 0, yerel, 05.10.2026)

| Deneme | Sonuç |
| --- | --- |
| Güncel şema (25 migration) + 2 ofis (biri aktif alan adlı, bekleyen davetli, taslaklı) → `pg_dump -Fc --no-owner` → boş veritabanına `pg_restore --no-owner` | 2 sn, 0 hata; **parmak izi 17/17 tablo birebir aynı**; son kontrol 21/21 TAMAM; taslak, alan adı ve davet geri geldi |
| Aynısı `--no-privileges` ile | parmak izi aynı **ama** 81 sunucu fonksiyonu anonim istemciye açıldı → son kontrol 4 HATA (iş akışı düzeltildi) |
| Storage: 4 kova, 1971 dosya (36 MB) → `backup:storage` | 71 sn, 0 hata, `manifest.json` (SHA-256) |
| Storage: bir marka dosyası silindi → `restore:storage --apply` | yalnızca eksik dosya yüklendi (1 yüklendi, 180 atlandı); SHA-256 birebir aynı |
| V1 canlı kopyası → 25 migration (docs/PRODUCTION_MIGRATION.md) | 25/25 başarılı, son kontrol 21/21 TAMAM (25 satır; 4'ü önceki sayılarla KARŞILAŞTIRMA satırı) |

Yerel prova Supabase'e benzeyen yerel bir PostgreSQL 16 yığınında yapıldı. Gerçek gece yedeği ayrıca bir test çalıştırıcısındaki yerel yığına yüklendi (KI-24). **Barındırılan yeni bir Supabase projesine geri yükleme henüz denenmedi.**

**Geri yükleme tatbikatı:** 3 ayda bir son gece yedeğini test projesine geri yükleyip "Tam geri yükleme" 3–6'yı uygulayın; sonucu bu tabloya ekleyin.
