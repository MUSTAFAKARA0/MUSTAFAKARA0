-- =============================================================================
-- Site durumu ve herkese açık okuma kapsamı (supabase/pending/20270616000003_site_visibility.sql, SD) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- 1–4. satırlar TAMAM olmalı; 5, 6 ve 7. satırlar 02'nin 1, 2 ve 3. satırlarıyla aynı olmalı.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'active_org_ids() gövdesi pending dosyasıyla aynı' as kontrol, coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()')), 'yok') as deger, case when coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()')), 'yok') = 'f5b3a8c33248ec072baa90019f418200' then 'TAMAM' else 'HATA: gövde beklenen değil; 05 ile geri alın' end as durum
  union all
  select 2, 'public_site_config(uuid) gövdesi pending dosyasıyla aynı', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.public_site_config(uuid)')), 'yok'), case when coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.public_site_config(uuid)')), 'yok') = 'eacafd6581301a5596dc202d70030f10' then 'TAMAM' else 'HATA: gövde beklenen değil; 05 ile geri alın' end
  union all
  select 3, 'İki fonksiyonun kipi ve arama yolu', (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.active_org_ids()'), to_regprocedure('public.public_site_config(uuid)')) and p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""'])::text, case when (select count(*) from pg_proc p where p.oid in (to_regprocedure('public.active_org_ids()'), to_regprocedure('public.public_site_config(uuid)')) and p.prosecdef and p.provolatile = 's' and p.proconfig = array['search_path=""']) = 2 then 'TAMAM' else 'HATA: fonksiyonların kipi ya da arama yolu değişmiş' end
  union all
  select 4, 'Kapsam: yayında olmayan ofis', (select count(*) from public.active_org_ids() a(id) join public.site_configs c on c.organization_id = a.id and c.site_status <> 'active')::text, case when (select count(*) from public.active_org_ids() a(id) join public.site_configs c on c.organization_id = a.id and c.site_status <> 'active') = 0 then 'TAMAM' else 'HATA: kapsam beklenen değil; 05 ile geri alın' end
  union all
  select 5, 'Ofis / ilan / fotoğraf / yazı / sayfa / bölge / sunum / site ayarı sayısı', (select concat_ws(' / ', (select count(*) from public.organizations), (select count(*) from public.properties), (select count(*) from public.media_assets), (select count(*) from public.posts), (select count(*) from public.pages), (select count(*) from public.region_pages), (select count(*) from public.collections), (select count(*) from public.site_configs))), 'KARŞILAŞTIR: 02, 1. satır'
  union all
  select 6, 'Yayındaki ofislerin kapsamı', (select count(*)::text || ' ofis · ' || coalesce(md5(string_agg(o.id::text, ',' order by o.id)), 'yok') from public.organizations o join public.site_configs c on c.organization_id = o.id and c.site_status = 'active' where o.status = 'active' and o.id in (select a.id from public.active_org_ids() a(id))), 'KARŞILAŞTIR: 02, 2. satır'
  union all
  select 7, 'Sahip, kip, arama yolu, yetki', (select string_agg(concat_ws(' · ', p.oid::regprocedure::text, 'sahip ' || pg_get_userbyid(p.proowner), case when p.prosecdef then 'definer' else 'invoker' end, p.provolatile::text, coalesce(array_to_string(p.proconfig, ','), 'ayar yok'), coalesce(p.proacl::text, 'varsayılan yetki')), ' | ' order by p.proname) from pg_proc p where p.oid in (to_regprocedure('public.active_org_ids()'), to_regprocedure('public.public_site_config(uuid)'))), 'KARŞILAŞTIR: 02, 3. satır'
) kontrol
order by sira;
