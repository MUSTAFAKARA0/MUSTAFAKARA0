-- =============================================================================
-- Ekip yönetimi: yönetici başka yöneticiyi yönetemez (supabase/pending/20270315000001_member_admin_guard.sql, MG) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET organization_members_admin_guard var mı' as ad, (to_regprocedure('public.organization_members_admin_guard()') is not null)::text as deger
  union all
  select 2, 'KAYDET üye / yönetici sayısı', (select count(*) from public.organization_members)::text || ' / ' || (select count(*) from public.organization_members where role = 'admin')::text
  union all
  select 3, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
