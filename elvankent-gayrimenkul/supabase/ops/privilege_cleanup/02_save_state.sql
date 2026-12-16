-- =============================================================================
-- Yetki temizliği: istemci rollerinde gereksiz tablo ve sıra yetkileri (supabase/pending/20270329000001_privilege_cleanup.sql, PC) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET privilege_audit var mı' as ad, (to_regprocedure('public.privilege_audit()') is not null)::text as deger
  union all
  select 2, 'KAYDET kaldırılacak yetki sayısı (TRUNCATE+REFERENCES+TRIGGER / platform tabloları / ziyaretçi sıra)', (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join (values ('anon'), ('authenticated')) r(rol) cross join (values ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) pr(priv) where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p') and has_table_privilege(r.rol, c.oid, pr.priv))::text || ' / ' || (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join (values ('anon'), ('authenticated')) r(rol) cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) pr(priv) where n.nspname = 'public' and c.relname in ('platform_leads', 'platform_settings') and has_table_privilege(r.rol, c.oid, pr.priv))::text || ' / ' || (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join (values ('USAGE'), ('SELECT'), ('UPDATE')) pr(priv) where n.nspname = 'public' and c.relkind = 'S' and has_sequence_privilege('anon', c.oid, pr.priv))::text
  union all
  select 3, 'KAYDET KARAYS talebi / müşteri / ilan sayısı', (select count(*) from public.platform_leads)::text || ' / ' || (select count(*) from public.customers)::text || ' / ' || (select count(*) from public.properties)::text
  union all
  select 4, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
