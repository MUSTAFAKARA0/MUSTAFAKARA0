-- =============================================================================
-- Yayında olmayan sitenin ayarları ve ziyaretçi formunun ofis sınırı (supabase/pending/20270621000001_site_closed_guard.sql, KS) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Uygulamadan ÖNCE ve geri dönüşten ÖNCE çalıştırın; çıktıyı saklayın. Veri değişmez, kişi verisi yazdırılmaz.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET ofis / ofis ayarı / müşteri / talep / randevu sayısı' as ad, (select concat_ws(' / ', (select count(*) from public.organizations), (select count(*) from public.organization_settings), (select count(*) from public.customers), (select count(*) from public.leads), (select count(*) from public.appointments))) as deger
  union all
  select 2, 'KAYDET sahip, kip, arama yolu, yetki', (select string_agg(concat_ws(' · ', p.oid::regprocedure::text, 'sahip ' || pg_get_userbyid(p.proowner), case when p.prosecdef then 'definer' else 'invoker' end, p.provolatile::text, coalesce(array_to_string(p.proconfig, ','), 'ayar yok'), coalesce((select string_agg(x.a, ',' order by x.a) from (select unnest(p.proacl)::text as a) x), 'varsayılan yetki')), ' | ' order by p.proname) from pg_proc p where p.oid in (to_regprocedure('public.public_tenant_settings(uuid)'), to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)')))
  union all
  select 3, 'KAYDET public_tenant_settings tanımı', coalesce(pg_get_functiondef(to_regprocedure('public.public_tenant_settings(uuid)')), 'yok')
  union all
  select 4, 'KAYDET submit_lead tanımı', coalesce(pg_get_functiondef(to_regprocedure('public.submit_lead(uuid,text,text,text,text,uuid,public.lead_source,public.lead_intent,jsonb,timestamp with time zone,boolean,text,text)')), 'yok')
) durum
order by sira;
