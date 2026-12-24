-- =============================================================================
-- Site durumu ve herkese açık okuma kapsamı (supabase/pending/20270616000003_site_visibility.sql, SD) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Uygulamadan ÖNCE ve geri dönüşten ÖNCE çalıştırın; çıktıyı saklayın. Veri değişmez, kişi verisi yazdırılmaz.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET ofis / ilan / fotoğraf / yazı / sayfa / bölge / sunum / site ayarı sayısı' as ad, (select concat_ws(' / ', (select count(*) from public.organizations), (select count(*) from public.properties), (select count(*) from public.media_assets), (select count(*) from public.posts), (select count(*) from public.pages), (select count(*) from public.region_pages), (select count(*) from public.collections), (select count(*) from public.site_configs))) as deger
  union all
  select 2, 'KAYDET yayındaki ofislerin kapsamı', (select count(*)::text || ' ofis · ' || coalesce(md5(string_agg(o.id::text, ',' order by o.id)), 'yok') from public.organizations o join public.site_configs c on c.organization_id = o.id and c.site_status = 'active' where o.status = 'active' and o.id in (select a.id from public.active_org_ids() a(id)))
  union all
  select 3, 'KAYDET sahip, kip, arama yolu, yetki', (select string_agg(concat_ws(' · ', p.oid::regprocedure::text, 'sahip ' || pg_get_userbyid(p.proowner), case when p.prosecdef then 'definer' else 'invoker' end, p.provolatile::text, coalesce(array_to_string(p.proconfig, ','), 'ayar yok'), coalesce(p.proacl::text, 'varsayılan yetki')), ' | ' order by p.proname) from pg_proc p where p.oid in (to_regprocedure('public.active_org_ids()'), to_regprocedure('public.public_site_config(uuid)')))
  union all
  select 4, 'KAYDET active_org_ids tanımı', coalesce(pg_get_functiondef(to_regprocedure('public.active_org_ids()')), 'yok')
  union all
  select 5, 'KAYDET public_site_config tanımı', coalesce(pg_get_functiondef(to_regprocedure('public.public_site_config(uuid)')), 'yok')
) durum
order by sira;
