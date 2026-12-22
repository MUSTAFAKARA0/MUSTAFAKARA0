-- =============================================================================
-- Fiyat düşüşü kuralı (supabase/pending/20270614000006_price_drop_rule.sql, PD) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: 1–2 TAMAM; 3–4, 02'nin aynı numaralı satırlarıyla AYNI (arada ilan düzenlenmediyse).
-- =============================================================================
with
dusus as (
  select p.id, p.currency, p.status, p.published_at, p.price_dropped_at,
         -- Düşüş anındaki durum: denetim kaydında ondan önceki son durum değişikliği (kayıt yoksa boş = bilinmiyor)
         (select a.metadata->>'to' from public.audit_logs a
           where a.target_type = 'property' and a.target_id = p.id::text and a.action = 'property.status_changed'
             and a.created_at <= p.price_dropped_at
           order by a.created_at desc, a.id desc limit 1) as durum_o_an
    from public.properties p
   where p.price_dropped_at is not null and p.price_previous is not null and p.deleted_at is null
)
select sira, kontrol, deger, durum from (
  select 1 as sira, 'properties_before_write · audit_changed_fields yeni gövde; security definer, boş search_path, tetikleyici etkin' as kontrol,
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.properties_before_write()')), 'yok') || ' · ' || coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.audit_changed_fields(jsonb,jsonb)')), 'yok') as deger,
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.properties_before_write()')) = '2187570ab08d12926f7b3f369652625b'
               and (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.audit_changed_fields(jsonb,jsonb)')) = '5cf99f19dc6229b22c487eb4e820e697'
               and exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.properties_before_write()') and p.prosecdef and p.proconfig @> array['search_path=""'])
               and (select count(*) from pg_trigger t where t.tgrelid = to_regclass('public.properties') and t.tgfoid = to_regprocedure('public.properties_before_write()') and t.tgenabled = 'O') = 1
              then 'TAMAM' else 'HATA' end as durum
  union all
  select 2, 'Yeni sütunlar: price_previous_currency, price_basis_at', (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('price_previous_currency', 'price_basis_at'))::text,
         case when (select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'properties' and column_name in ('price_previous_currency', 'price_basis_at')) = 2 then 'TAMAM' else 'HATA' end
  union all
  select 3, 'İlan / önceki fiyatı olan / düşüş tarihi olan ilan sayısı (02 ile AYNI)',
         (select count(*)::text || ' / ' || count(price_previous)::text || ' / ' || count(price_dropped_at)::text from public.properties), 'BİLGİ'
  union all
  select 4, 'Düşüş alanlarının özeti (02 ile AYNI)',
         (select md5(coalesce(string_agg(concat_ws('|', id, price_previous, extract(epoch from price_dropped_at)), ',' order by id), '')) from public.properties), 'BİLGİ'
  union all
  select 5, 'Düşüş kaydı olan ilan (çöp kutusu hariç)', (select count(*) from dusus)::text, 'BİLGİ'
  union all
  select 6, 'KESİN hatalı: düşüş ilk yayından önce (ya da hiç yayınlanmamış)',
         (select count(*) from dusus where published_at is null or price_dropped_at <= published_at)::text, 'BİLGİ: uygulama göstermez'
  union all
  select 7, 'Hatalı görünüyor: ilk yayından sonra, ama denetim kaydına göre ilan o an yayında değildi',
         (select count(*) from dusus where price_dropped_at > published_at and durum_o_an <> 'published')::text, 'BİLGİ: elle bakılır'
  union all
  select 8, 'AYIRT EDİLEMEZ: dövizli ilan (önceki fiyatın para birimi saklanmamış)',
         (select count(*) from dusus where price_dropped_at > published_at and currency <> 'TRY')::text, 'BİLGİ: uygulama göstermez'
  union all
  select 9, 'Bugün sitede "Fiyat düştü" gösterilebilen ₺ ilan (yayında, son 30 gün)',
         (select count(*) from dusus where status = 'published' and currency = 'TRY' and price_dropped_at > published_at
             and price_dropped_at >= now() - interval '30 days')::text, 'BİLGİ'
  union all
  select 10, 'Yeni kuralla yazılmış (para birimi kayıtlı) düşüş', (select count(price_previous_currency) from public.properties)::text, 'BİLGİ: uygulama anında 0, zamanla artar'
) kontroller
order by sira;
