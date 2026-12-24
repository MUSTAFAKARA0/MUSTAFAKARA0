-- =============================================================================
-- Bildirim ayarı işlem kaydı düzeltmesi (supabase/pending/20270616000002_notification_audit_fix.sql, BN) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- 1–3. satırlar TAMAM olmalı; 4. satır 02'nin 1. satırıyla, 5. satır 02'nin 3. satırıyla aynı olmalı.
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'audit_notification_settings() gövdesi pending dosyasıyla aynı' as kontrol, coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.audit_notification_settings()')), 'yok') as deger,
         case when coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.audit_notification_settings()')), 'yok') = 'bdf2cad181af77026e54555d3fcc6848' then 'TAMAM' else 'HATA: gövde beklenen değil; 05 ile geri alın' end as durum
  union all
  select 2, 'security definer ve boş search_path', case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.audit_notification_settings()') and p.prosecdef and p.proconfig = array['search_path=""']) then 'evet' else 'hayır' end,
         case when exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.audit_notification_settings()') and p.prosecdef and p.proconfig = array['search_path=""']) then 'TAMAM' else 'HATA: fonksiyonun kipi ya da arama yolu değişmiş' end
  union all
  select 3, 'Tetikleyici: tek, açık, satır başına, ekleme ve güncelleme sonrası', (select count(*) from pg_trigger t where t.tgrelid = to_regclass('public.organization_notification_settings') and not t.tgisinternal and t.tgname = 'audit_notification_settings' and t.tgenabled = 'O' and t.tgfoid = to_regprocedure('public.audit_notification_settings()') and t.tgtype = 21)::text,
         case when (select count(*) from pg_trigger t where t.tgrelid = to_regclass('public.organization_notification_settings') and not t.tgisinternal and t.tgname = 'audit_notification_settings' and t.tgenabled = 'O' and t.tgfoid = to_regprocedure('public.audit_notification_settings()') and t.tgtype = 21) = 1 then 'TAMAM' else 'HATA: tetikleyici beklenen biçimde değil' end
  union all
  select 4, 'Ofis / ilan / müşteri / talep / görev / randevu / bildirim ayarı sayısı', (select concat_ws(' / ', (select count(*) from public.organizations), (select count(*) from public.properties), (select count(*) from public.customers), (select count(*) from public.leads), (select count(*) from public.tasks), (select count(*) from public.appointments), (select count(*) from public.organization_notification_settings))), 'KARŞILAŞTIR: 02, 1. satır'
  union all
  select 5, 'Sahip, kip, arama yolu, yetki', coalesce((select concat_ws(' · ', 'sahip ' || pg_get_userbyid(p.proowner), case when p.prosecdef then 'definer' else 'invoker' end, coalesce(array_to_string(p.proconfig, ','), 'ayar yok'), coalesce(p.proacl::text, 'varsayılan yetki')) from pg_proc p where p.oid = to_regprocedure('public.audit_notification_settings()')), 'yok'), 'KARŞILAŞTIR: 02, 3. satır'
) kontrol
order by sira;
