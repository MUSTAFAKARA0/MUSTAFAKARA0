-- =============================================================================
-- Fiyat düşüşü kuralı (supabase/pending/20270614000006_price_drop_rule.sql, PD) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- 04 ile karşılaştırılır: 3. ve 4. satır değişmemeli (bu betik hiçbir ilan satırını değiştirmez).
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET properties_before_write · audit_changed_fields gövde özetleri' as ad,
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.properties_before_write()')), 'yok') || ' · ' || coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.audit_changed_fields(jsonb,jsonb)')), 'yok') as deger
  union all
  select 2, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
  union all
  select 3, 'KAYDET ilan / önceki fiyatı olan / düşüş tarihi olan ilan sayısı',
         (select count(*)::text || ' / ' || count(price_previous)::text || ' / ' || count(price_dropped_at)::text from public.properties)
  union all
  select 4, 'KAYDET düşüş alanlarının özeti (kimlik yazılmaz)',
         (select md5(coalesce(string_agg(concat_ws('|', id, price_previous, extract(epoch from price_dropped_at)), ',' order by id), '')) from public.properties)
) durum
order by sira;
