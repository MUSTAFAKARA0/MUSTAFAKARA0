-- =============================================================================
-- Abonelik ve paket hakları (supabase/pending/20261207000001_subscription_entitlements.sql, P1-C, L) — 1/5 ÖN KONTROL (KAPI)
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- =============================================================================
with
v as (
  select case when to_regprocedure('public.karay_schema_version()') is null then null
              else (select x.n from xmltable('/table/row' passing query_to_xml('select public.karay_schema_version() as n', false, false, '') columns n text path 'n') x limit 1)
         end as surum
)
select sira, kontrol, deger, durum from (
  select 1 as sira, 'Ortam işareti' as kontrol,
         case when to_regclass('elvankent_demo.environment') is not null then 'DEMO veritabanı (elvankent_demo işareti var)'
              else 'demo işareti yok' end as deger,
         'BİLGİ: uygulamanın kullandığı proje bu mu? Vercel''deki NEXT_PUBLIC_SUPABASE_URL ile panelden karşılaştırın' as durum
  union all
  select 2, 'Sunucu / rol', current_database() || ' · PostgreSQL ' || current_setting('server_version') || ' · rol ' || current_user, 'BİLGİ'
  union all
  select 3, 'Şema sürümü — karay_schema_version()  [KAYDET]', coalesce((select surum from v), 'fonksiyon yok'),
         case when (select surum from v) is null then 'DUR: fonksiyon yok — önceki migration''lar eksik (PRODUCTION_MIGRATION.md)'
              when (select surum from v) < '20261018000001' then 'DUR: şema eski — önce 20261018000001''e kadar migration''lar'
              when (select surum from v) = '20261018000001' then 'TAMAM (beklenen sürüm; bu betik sürümü DEĞİŞTİRMEZ)'
              else 'BİLGİ: şema daha yeni; bu betik sürümü değiştirmez' end
  union all
  select 4, 'Gerekli: subscriptions, plans, platform_settings, log_security_event(8), member_org_ids(), user_org_ids(text), currency_code',
         (to_regclass('public.subscriptions') is not null and to_regclass('public.plans') is not null and to_regclass('public.platform_settings') is not null
            and to_regprocedure('public.log_security_event(uuid,text,uuid,text,text,text,jsonb,text)') is not null
            and to_regprocedure('public.member_org_ids()') is not null and to_regprocedure('public.user_org_ids(text)') is not null
            and to_regtype('public.currency_code') is not null)::text,
         case when to_regclass('public.subscriptions') is not null and to_regclass('public.plans') is not null and to_regclass('public.platform_settings') is not null
                and to_regprocedure('public.log_security_event(uuid,text,uuid,text,text,text,jsonb,text)') is not null
                and to_regprocedure('public.member_org_ids()') is not null and to_regprocedure('public.user_org_ids(text)') is not null
                and to_regtype('public.currency_code') is not null
              then 'TAMAM' else 'DUR: gerekli nesne yok' end
  union all
  select 8, 'Ön koşul: J (tenant_hardening) ve C (media_storage_slots) canlıda',
         (exists (select 1 from pg_trigger where tgname = 'leads_assignee_guard' and not tgisinternal) and to_regprocedure('public.media_storage_slot_guard()') is not null)::text,
         case when exists (select 1 from pg_trigger where tgname = 'leads_assignee_guard' and not tgisinternal) and to_regprocedure('public.media_storage_slot_guard()') is not null then 'TAMAM' else 'DUR: önce J ve C runbook''ları (kısıtlı ofisin medya yüklemesi C ile kapanır)' end
  union all
  select 5, 'L uygulanmış mı — subscription_payment_events  [KAYDET]', (to_regclass('public.subscription_payment_events') is not null)::text,
         case when to_regclass('public.subscription_payment_events') is not null then 'BİLGİ: zaten var; 03 yeniden kurar (zararsız)' else 'TAMAM (henüz yok; 05 sonrası da yok olmalı)' end
  union all
  select 6, 'active_org_ids() gövde özeti (md5)  [KAYDET]', coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()')), 'yok'),
         case when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()')) = '28d0e3a4392d74abd9bfb3c2c4f195d7' then 'TAMAM (M/20260926000002 tanımı)'
              when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()')) = 'fdc36fe7bd0aafe8409cce21d6cff54b' then 'BİLGİ: L tanımı zaten uygulanmış'
              when (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.active_org_ids()')) is null then 'DUR: active_org_ids() yok'
              else 'UYARI: beklenmeyen tanım — 03 bunu L tanımıyla değiştirir; 05 M/20260926000002 tanımına döner' end
  union all
  select 7, 'Kurum sayısı (aktif) / abonelik satırı olmayan aktif kurum (yalnız sayı)',
         (select count(*) from public.organizations where status = 'active')::text || ' / '
           || (select count(*) from public.organizations o where o.status = 'active' and not exists (select 1 from public.subscriptions s where s.organization_id = o.id))::text,
         'BİLGİ: aboneliksiz kurum, bayrak açılınca kısıtlı olur (sınırsız hak yok) — 06 raporu açmadan önce okunur'
) kontroller
order by sira;
