-- =============================================================================
-- Merkezi özellik ve paket yetki matrisi (supabase/pending/20261208000001_feature_matrix.sql, P2-0, FM) — 1/5 ÖN KONTROL (KAPI)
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
  select 4, 'Gerekli: plans, subscriptions, platform_settings, site_configs, org_plan(uuid), member_org_ids(), is_super_admin()',
         (to_regclass('public.plans') is not null and to_regclass('public.subscriptions') is not null and to_regclass('public.platform_settings') is not null
            and to_regclass('public.site_configs') is not null and to_regprocedure('public.org_plan(uuid)') is not null
            and to_regprocedure('public.member_org_ids()') is not null and to_regprocedure('public.is_super_admin()') is not null)::text,
         case when to_regclass('public.plans') is not null and to_regclass('public.subscriptions') is not null and to_regclass('public.platform_settings') is not null
                and to_regclass('public.site_configs') is not null and to_regprocedure('public.org_plan(uuid)') is not null
                and to_regprocedure('public.member_org_ids()') is not null and to_regprocedure('public.is_super_admin()') is not null
              then 'TAMAM' else 'DUR: gerekli nesne yok' end
  union all
  select 5, 'Ön koşul: L (subscription_entitlements) canlıda — org_entitlement_core(uuid)',
         (to_regprocedure('public.org_entitlement_core(uuid)') is not null)::text,
         case when to_regprocedure('public.org_entitlement_core(uuid)') is not null then 'TAMAM' else 'DUR: önce subscription_entitlements runbook''u (L)' end
  union all
  select 6, 'Ön koşul: quota_lock canlıda (eşzamanlı ekleme kota aşamasın)',
         (to_regprocedure('public.quota_lock()') is not null)::text,
         case when to_regprocedure('public.quota_lock()') is not null then 'TAMAM' else 'DUR: önce quota_lock runbook''u (eşzamanlı ilan/üye eklemesi kotayı aşabilir)' end
  union all
  select 7, 'FM uygulanmış mı — feature_catalog  [KAYDET]', (to_regclass('public.feature_catalog') is not null)::text,
         case when to_regclass('public.feature_catalog') is not null then 'BİLGİ: zaten var; 03 yeniden kurar (zararsız, tohumlar yalnız eklenir)' else 'TAMAM (henüz yok)' end
  union all
  select 8, 'Planlar: baslangic, profesyonel, kurumsal var', (select count(*) from public.plans where id in ('baslangic', 'profesyonel', 'kurumsal'))::text,
         case when (select count(*) from public.plans where id in ('baslangic', 'profesyonel', 'kurumsal')) = 3 then 'TAMAM' else 'DUR: plan kimlikleri beklenen değil (matris tohumu eksik kalır)' end
  union all
  select 10, 'Etkin aboneliği matriste olmayan pakette olan kurum (yalnız sayı)',
         (select count(*) from public.subscriptions s where s.status in ('trialing', 'active', 'past_due') and s.plan_id not in ('baslangic', 'profesyonel', 'kurumsal'))::text,
         'BİLGİ: matris açılırsa bu kurumlar boş paket alır; 06 bu durumda durur'
  union all
  select 9, 'Eski ofis bayrağı (site_configs.feature_overrides) olan kurum sayısı', (select count(*) from public.site_configs c where c.feature_overrides is not null and c.feature_overrides <> '{}'::jsonb)::text,
         'BİLGİ: matris açılınca bu bayraklar da geçerli kalır (kazanılmış hak)'
) kontroller
order by sira;
