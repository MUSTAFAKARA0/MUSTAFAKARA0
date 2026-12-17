-- =============================================================================
-- Abonelik dönemi: elle plan atamada süresiz tam hak yok; ödeme olayları yalnız faturalama yetkilisine (supabase/pending/20270412000001_subscription_term.sql, ST) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET ST uygulanmış mı (p_renewal_at)' as ad, (to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)') is not null)::text as deger
  union all
  select 2, 'KAYDET platform_set_org_plan gövde özeti (eski · yeni)', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status)')), 'yok') || ' · ' || coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)')), 'yok')
  union all
  select 3, 'KAYDET ödeme olayı okuma politikası', coalesce((select pg_get_expr(pol.polqual, pol.polrelid) from pg_policy pol where pol.polname = 'subscription_payment_events_read' and pol.polrelid = to_regclass('public.subscription_payment_events') and pol.polcmd = 'r' and pol.polpermissive and pol.polroles = array[to_regrole('authenticated')]::oid[]), 'yok')
  union all
  select 4, 'KAYDET süresiz aktif abonelik sayısı', (select count(*) from public.subscriptions s where s.status = 'active' and s.renewal_at is null and s.cancelled_at is null)::text
  union all
  select 5, 'KAYDET abonelik / ödeme olayı sayısı', (select count(*) from public.subscriptions)::text || ' / ' || (select count(*) from public.subscription_payment_events)::text
  union all
  select 6, 'KAYDET şema sürümü', case when to_regprocedure('public.karay_schema_version()') is null then 'fonksiyon yok' else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1) end
) durum
order by sira;
