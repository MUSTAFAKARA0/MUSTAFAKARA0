# Veritabanı değişikliklerinin yayın süreci

**Son güncelleme:** 30.12.2026
**Kapsam:** `supabase/migrations`, `supabase/pending`, `supabase/ops`, `scripts/rehearse-runbooks.sh` ve kurulum betiklerinin bu dalda okunmasıyla yazıldı. Canlı veritabanının o anki durumu bu belgede doğrulanmadı.

> **Dosya numarası kuralı:** yeni dosyanın numarası `supabase/pending/` klasöründeki **son dosyadan büyük** olur; bugünün tarihi yazılmaz. Dosyalar ad sırasıyla uygulanır ve var olan numaralar ileri tarihlidir: bugünün tarihiyle yazılan dosya sıranın ortasına düşer. Son numara: `ls supabase/pending | tail -1`. İki dalda aynı anda dosya yazıldıysa ikinci birleşen numarasını yeniler.

> **"pending" adı tarihseldir.** Klasörde temel şemadan sonraki bütün ek paketler durur; bir dosyanın orada olması canlıya alınmadığı anlamına gelmez. Klasör adı ve dosya adları değiştirilmez: uygulanmış geçişlerin kaydı bu adlarla tutulur.

> **Yeni tablo açan dosya yetkisini kendi yazar.** Supabase 30.10.2026'dan beri kurulu projelerde de yeni tabloya API yetkisini kendiliğinden vermiyor. Dosya, gereken her rol için (`service_role` dahil) açık `grant` satırı taşır. Eski dosyaların çoğu varsayılan yetkiye dayanır: böyle bir paketi kurulu bir veritabanına almadan önce varsayılan yetkinin açık olduğuna bakın:
> ```sql
> select r.rol, coalesce(bool_or(a.privilege_type = 'SELECT'), false) as acik
>   from (values ('anon'), ('authenticated'), ('service_role')) r(rol)
>   left join pg_default_acl d on d.defaclnamespace = 'public'::regnamespace and d.defaclrole = 'postgres'::regrole and d.defaclobjtype = 'r'
>   left join lateral aclexplode(d.defaclacl) a on a.grantee = r.rol::regrole
>  group by 1 order by 1;
> ```
> `service_role` satırı `f` (false) ise yetki kapalıdır. Eksik `grant` satırlarını taşıyan dosya hazır ve onaylı olmadan paketi uygulamayın; hazır olunca paketten **hemen sonra** çalıştırın.

## Dört yer, dört anlam

| Yer | Ne içerir | Nasıl uygulanır |
| --- | --- | --- |
| `supabase/migrations/` | Temel şema (`20260922…` ile `20261018…` arası; güncel sayı için `ls supabase/migrations`) | Yeni kurulumda `scripts/bos-kurulum.sh`; elle uygulanacaksa önce [SETUP.md](../SETUP.md) B.2'deki tablo erişimi adımı. Canlıya yükseltme için [PRODUCTION_MIGRATION.md](./PRODUCTION_MIGRATION.md) |
| `supabase/pending/` | Temel şemadan sonraki ek paketler (güncel liste için `ls supabase/pending`; canlıdaki durum `canli_sema_tespiti.sql` ile görülür) | Canlıya **kendiliğinden uygulanmaz**. CI bunları test veritabanına uygular. Canlıda yalnızca runbook ile, sahibin yazılı onayıyla |
| `supabase/ops/<modül>/` | Her pending dosyasının runbook'u | Sırayla `01` → `05` (aşağıda). Her klasörde bir `README.md` |
| `supabase/schema/bugunku_sema.sql` | Bütün dosyalar uygulandıktan sonraki tam şema, tek parça. Bir işlevin geçerli tanımı burada aranır | **Uygulanmaz ve elle değiştirilmez.** `migrations` ya da `pending` değişince yeniden üretilir (aşağıda) |

`supabase/ops/canli_sema_tespiti.sql` tek bir `SELECT`'tir; hiçbir şeye yazmaz. Her migration ve her pending dosyası için, dosyanın oluşturduğu bir nesnenin (tablo, fonksiyon, sütun, kova) var olup olmadığını VAR / YOK olarak gösterir. Pending dosyaları kümesi ile betikteki satırlar birebir aynıdır (doğrulandı). Hangi değişikliğin canlıda olduğunu görmek için ilk adım budur.

## Tek parça şema dökümü

Aynı işlev birden çok dosyada yeniden tanımlanabilir; geçerli olan son tanımdır. Dosyaları sırayla okumak yerine `supabase/schema/bugunku_sema.sql` içinde `CREATE FUNCTION public.<ad>` aranır. Döküm taze bir kurulumdan üretilir, veri içermez:

```bash
npm run yerel:durdur && npm run yerel:kur -- --yalniz-veritabani   # taze yerel veritabanı
npm run db:sema                                                    # dökümü ve son kontrol listesini yeniden yazar
```

Yeni bir dosya ekleyip dökümü yenilemezseniz `tests/unit/sema-dokumu.test.mjs` (SD-01) düşer. Yeni dosyayla kurulumun son adımı bu yüzden bir kez "Son kontrol TAMAM değil" der; `db:sema` listeyi yeniler.

## Hangi son kontrol?

| Durum | Bakılacak dosya |
| --- | --- |
| Bütün paketler kurulu (yeni kurulum) | `supabase/ops/kurulum_son_kontrol.sql`: tek sorgu, yalnız okur. 1. satır `TAMAM` olmalı; değilse farkı adıyla yazar |
| Kurulu bir veritabanına tek paket alındı | O paketin `04_postflight.sql` dosyası, paket uygulandıktan **hemen sonra** |

Bir paketin `04` dosyası kendi gününü sınar. Sonraki bir paket aynı işlevi ya da kuralı değiştirdiyse eski `04` sonradan çalıştırıldığında `HATA` yazabilir; bu bir bozukluk değildir, yerini yukarıdaki tam kontrol alır.

## Runbook dosyaları

| Dosya | Görev | Yazar mı? |
| --- | --- | --- |
| `01_preflight.sql` | Ön kontrol. Çıktıda `DUR` satırı olmamalı | Hayır (salt okunur oturumda çalışır) |
| `02_save_state.sql` | Geri dönüş için mevcut durumu kaydeder; çıktıyı saklayın | Hayır |
| `03_apply.sql` | Uygulama. Tek işlemdir; kendi kontrolünü yapar, tutmazsa geri alır. Büyük modüllerde `03_parca_1…N.sql` sırayla çalıştırılır | Evet |
| `03b_validate.sql` | Bazı modüllerde ek doğrulama | Hayır |
| `04_postflight.sql` | Son kontrol. 1. satır `TAMAM` olmalı | Hayır |
| `05_rollback.sql` | Geri alma. Veri varsa çoğu modülde `DUR` ile durur ve silmez | Evet (veri değişebilir) |

Bazı klasörlerde ek dosyalar vardır (`feature_matrix` için `06_activate.sql` / `07_deactivate.sql`; `karays_brand` için `02_rollback_script.sql`). Her biri kendi README'sinde açıklanır.

## Yayın sırası (bir modül için)

1. **Ön koşulu kontrol edin.** Her runbook README'sinin başındaki "Ön koşul" satırına bakın. Ön koşul canlıda değilse başlamayın. Ön koşul durumu `canli_sema_tespiti.sql` ile görülür.
2. **Yazılı onay alın.** Runbook README'lerinin ortak ifadesi: canlıya uygulama **ayrı yazılı onaya** tabidir ve yalnızca sahip (O-5 kararı) çalıştırır. Onay olmadan hiçbir adım canlıda çalıştırılmaz. Onayı veren kişi bu belgede adlandırılmaz.
3. **Yedek alın.** Taze tam yedek, uygulamadan önce alınır. Yöntem için [BACKUP_RESTORE.md](./BACKUP_RESTORE.md).
4. **Yerelde provayı çalıştırın.** `DB_URL` yalnızca `127.0.0.1` veya `localhost` olabilir; betik uzak veritabanını reddeder. Temiz bir veritabanı gerekir (`supabase db reset` ve seed sonrası). Her runbook için sıra: `01 → 02 → 03 → 04 → 05 → 01 → 03 → 04` (varsa `03b`). Kontroller: `01` ve `04` çıktılarında `DUR` olmamalı; geri dönüş sonrası `01` çıktısı ilkiyle aynı olmalı. Komut: `DB_URL=postgresql://…@127.0.0.1:…/postgres bash scripts/rehearse-runbooks.sh`. CI'daki `database` işi aynı betiği çalıştırır (`.github/workflows/elvankent-ci.yml`).
5. **Canlıda sırayla çalıştırın.**
   - `canli_sema_tespiti.sql` (salt okunur)
   - `01_preflight.sql`: `DUR` yoksa devam
   - `02_save_state.sql`: çıktıyı saklayın
   - `03_apply.sql` (ya da `03_parca_1…N.sql`, arka arkaya): parçaları yarıda bırakmayın; yarım kalan modül yarım kurulu kalır
   - `04_postflight.sql`: 1. satır `TAMAM`
6. **Kod yayınını SQL ile eşleştirin.** Kod ile SQL'in hangi sırada yayınlanacağı modüle göre değişir ve her README'de yazılıdır. Örneğin görevler modülünde README, yeni kodun tablo yokken de güvenle çalıştığını ve bu yüzden önce birleştirme, sonra `01–04` adımlarının güvenli olduğunu belirtir. Bu bilgi yoksa sahipten yazılı sıra alın.
7. **Duman testi.** Canlıda ilgili ekranı açıp etkilenen akışı deneyin.

## Boş veritabanına ilk kurulum

Yukarıdaki sıra **kurulu** bir veritabanı içindir. Yeni ve boş bir veritabanında paketler tek tek alınmaz: `scripts/bos-kurulum.sh` temel ve ek dosyaların hepsini sırayla uygular, sonunda tam kontrolü çalıştırır. Veritabanında tek bir nesne bile varsa hiçbir şey yapmadan durur. Komutlar: [SETUP.md](../SETUP.md) › B ve D.

## Geri alma

- Önce **uygulamayı** önceki sürüme döndürün (Vercel'de önceki dağıtım), sonra `05_rollback.sql`'i çalıştırın. Görevler modülünün README'si bu sırayı açıkça ister.
- `05` veri varsa çoğu modülde durur (`DUR`) ve silmez. Tetikleyicileri kaldırıp tabloları bırakan seçenekler vardır (ör. `match_events` README'si; tetikleyicilerin tek işlemde kaldırılması).
- Bazı geri almalar veri siler. Görevler modülünün `05` dosyası görevleri, görev geçmişini ve bildirimleri birlikte siler; yalnızca görev sayısı gösterilir. Bu tür adımlar yazılı onay olmadan çalıştırılmaz.
- Anahtar geçişi gibi bazı değişiklikler geri alınamaz. Akıllı Sunum README'si, geçişin tek yönlü olduğunu ve `05`'in geçişi geri almadığını açıkça belirtir.
- Geri dönüş dosyası, "Geri alma" satırında belirtilen dosyadır; uygulamadan önce `02_save_state.sql` çıktısını saklayın.

## Sık karşılaşılan durumlar

- **`55P03` (lock timeout):** Hiçbir şey değişmemiştir. Aynı parçayı birkaç dakika sonra, sakin bir saatte yeniden çalıştırın. Birçok runbook kısa kilit süresi (ör. 3 saniye) tanımlar.
- **Yarım kalan parça:** Parçaları arka arkaya bitirin. Uygulama yarım kalırsa yeni tablolar RLS ile kilitlidir; istemci okuyamaz ya da yazamaz, ama `05` ile temizlenmesi gerekir.
- **Eski şema ile yeni kod:** Yeni kod, bekleyen fonksiyon yoksa çoğu yerde bilgi mesajı gösterir ve çökmez (ör. `src/modules/crm/match.ts`, `available: false`). Bu bir tasarım tercihidir; her modülde doğrulanmadı.

## Yayın kontrol listesi

- [ ] Ön koşul modüller canlıda (`canli_sema_tespiti`)
- [ ] Yazılı onay var
- [ ] Taze tam yedek alındı
- [ ] Yerel prova (`rehearse-runbooks.sh`) yeşil
- [ ] `01` çıktısında `DUR` yok; `02` çıktısı saklandı
- [ ] `03` (ya da tüm parçalar) tamamlandı; `04` 1. satır `TAMAM`
- [ ] Kod yayını README'deki sıraya uygun
- [ ] Duman testi geçti; geri alma adımı ve sorumlu belli

Testlerin nasıl çalıştırılacağı için: [TESTLER.md](./TESTLER.md). Modüllerin ayrıntısı için: [MODULLER.md](./MODULLER.md).
