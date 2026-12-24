# Konum kayıt türleri runbook'u — `supabase/pending/20270616000004_location_places.sql` (KY)

Yalnızca **sahip**, **yazılı onaydan sonra** çalıştırır (Supabase SQL Editor ya da psql). CI `scripts/rehearse-runbooks.sh` ile prova
eder; davranış `tests/security/location-places.test.mjs` ile sınanır.

| Kayıt | Değişiklik |
|---|---|
| Mahalle | `kind` sütunu gelir: mahalle, köy ya da semt. Yalnız Elvankent `semt` olur; kimliği, adresi ve bağları aynı kalır |
| Semt adları | `neighborhood_aliases` boş gelir. Doğrulanmamış semt–mahalle bağı yazılmaz |
| Bildirim | `missing_neighborhood_reports`: ilan formundaki "Mahallem listede yok". Ofis başına günde en çok 50; ortak listeye eklenmez |
| İlan, müşteri ölçütü, bölge sayfası | Değişmez; 03 işlem içinde karşılaştırır, fark varsa hepsini geri alır |

Uygulama bu geçiş olmadan da çalışır: her kayıt mahalle sayılır, bildirim bağlantısı görünmez.

**Ön koşul:** `tenant_hardening` ve `location_data`.
**Sıra:** taze yedek → 01 (DUR yok) → 02 (sakla) → 03 → 04 (1–4, 02 ile aynı; 5–8 TAMAM).

**Geri alma:** `05_rollback.sql`. Bildirim varsa durur; kayıtlar kopyalandıktan sonra betikteki yönergeyle silinir.

## Bildirimleri okumak

```sql
select c.name as il, d.name as ilce, r.name as mahalle, count(*) as ofis, max(r.created_at) as son
  from public.missing_neighborhood_reports r join public.districts d on d.id = r.district_id join public.cities c on c.id = d.city_id
 group by 1, 2, 3 order by ofis desc, son desc;
```
