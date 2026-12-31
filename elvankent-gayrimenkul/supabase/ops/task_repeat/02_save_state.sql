-- =============================================================================
-- Tekrarlayan görev (supabase/pending/20270625000001_task_repeat.sql, TR) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Uygulamadan ÖNCE ve geri dönüşten ÖNCE çalıştırın; çıktıyı saklayın. Veri değişmez, kişi verisi yazdırılmaz.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET görev / açık görev / görev geçmişi sayısı' as ad, (select concat_ws(' / ', (select count(*) from public.tasks), (select count(*) from public.tasks where status = 'open'), (select count(*) from public.task_events))) as deger
  union all
  select 2, 'KAYDET sahip, kip, arama yolu, yetki', (select string_agg(concat_ws(' · ', p.oid::regprocedure::text, 'sahip ' || pg_get_userbyid(p.proowner), case when p.prosecdef then 'definer' else 'invoker' end, p.provolatile::text, coalesce(array_to_string(p.proconfig, ','), 'ayar yok'), coalesce((select string_agg(x.a, ',' order by x.a) from (select unnest(p.proacl)::text as a) x), 'varsayılan yetki')), ' | ' order by p.proname) from pg_proc p where p.oid in (to_regprocedure('public.crm_save_task(uuid,integer,uuid,jsonb)'), to_regprocedure('public.crm_set_task_status(uuid,integer,text)')))
  union all
  select 3, 'KAYDET crm_save_task tanımı', coalesce(pg_get_functiondef(to_regprocedure('public.crm_save_task(uuid,integer,uuid,jsonb)')), 'yok')
  union all
  select 4, 'KAYDET crm_set_task_status tanımı', coalesce(pg_get_functiondef(to_regprocedure('public.crm_set_task_status(uuid,integer,text)')), 'yok')
) durum
order by sira;
