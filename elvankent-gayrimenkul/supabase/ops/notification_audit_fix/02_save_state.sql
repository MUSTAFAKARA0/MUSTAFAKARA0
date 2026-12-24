-- =============================================================================
-- Bildirim ayarı işlem kaydı düzeltmesi (supabase/pending/20270616000002_notification_audit_fix.sql, BN) — 2/5 DURUM KAYDI
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Uygulamadan ÖNCE ve geri dönüşten ÖNCE çalıştırın; çıktıyı saklayın. Veri değişmez, adres yazdırılmaz.
-- =============================================================================
select sira, ad, deger from (
  select 1 as sira, 'KAYDET ofis / ilan / müşteri / talep / görev / randevu / bildirim ayarı sayısı' as ad, (select concat_ws(' / ', (select count(*) from public.organizations), (select count(*) from public.properties), (select count(*) from public.customers), (select count(*) from public.leads), (select count(*) from public.tasks), (select count(*) from public.appointments), (select count(*) from public.organization_notification_settings))) as deger
  union all
  select 2, 'KAYDET fonksiyon tanımı', coalesce(pg_get_functiondef(to_regprocedure('public.audit_notification_settings()')), 'yok')
  union all
  select 3, 'KAYDET sahip, kip, arama yolu, yetki', coalesce((select concat_ws(' · ', 'sahip ' || pg_get_userbyid(p.proowner), case when p.prosecdef then 'definer' else 'invoker' end, coalesce(array_to_string(p.proconfig, ','), 'ayar yok'), coalesce(p.proacl::text, 'varsayılan yetki')) from pg_proc p where p.oid = to_regprocedure('public.audit_notification_settings()')), 'yok')
  union all
  select 4, 'KAYDET tetikleyici', coalesce((select string_agg(pg_get_triggerdef(t.oid), ' | ' order by t.tgname) from pg_trigger t where t.tgrelid = to_regclass('public.organization_notification_settings') and not t.tgisinternal), 'yok')
) durum
order by sira;
