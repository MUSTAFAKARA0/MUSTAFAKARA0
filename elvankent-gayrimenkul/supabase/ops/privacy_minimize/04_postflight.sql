-- =============================================================================
-- KVKK veri azaltma (supabase/pending/20270614000005_privacy_minimize.sql, PM) — 4/5 SON KONTROL
--
-- YALNIZCA OKUR: tek bir SELECT.  psql: PGOPTIONS='-c default_transaction_read_only=on' psql "$DB_URL" -X -f <dosya>
-- Beklenen: 1–3 TAMAM; 4 ve 5, 02'nin 2. ve 4. satırından az olmamalı (site bu arada kayıt ekleyebilir).
-- =============================================================================
select sira, kontrol, deger, durum from (
  select 1 as sira, 'property_events_contact_hash_drop: boş search_path, kimse doğrudan çağıramaz, gövde özeti · tetikleyici property_events (ekleme / güncelleme öncesi)' as kontrol,
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.property_events_contact_hash_drop()')), 'yok') as deger,
         case when (select count(*) from pg_proc p where p.oid = to_regprocedure('public.property_events_contact_hash_drop()') and not p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = 'b0cc8740c04eb37e3bc809dd41a6984f') = 1
         and (select count(*) from pg_trigger t where t.tgname = 'property_events_contact_hash_drop' and not t.tgisinternal and t.tgrelid = to_regclass('public.property_events')
                and t.tgenabled = 'O' and t.tgtype = 23 and t.tgqual is not null and t.tgfoid = to_regprocedure('public.property_events_contact_hash_drop()')) = 1
         and not exists (select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                          where p.oid = to_regprocedure('public.property_events_contact_hash_drop()') and x.grantee <> p.proowner) then 'TAMAM' else 'HATA: beklenen değil' end as durum
  union all
  select 2, 'audit_logs_email_mask: boş search_path, kimse doğrudan çağıramaz, gövde özeti · tetikleyici audit_logs (ekleme öncesi)',
         coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.audit_logs_email_mask()')), 'yok'),
         case when (select count(*) from pg_proc p where p.oid = to_regprocedure('public.audit_logs_email_mask()') and not p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = 'a9cf54764edf11d84704b8ad0aaa8a6a') = 1
         and (select count(*) from pg_trigger t where t.tgname = 'audit_logs_email_mask' and not t.tgisinternal and t.tgrelid = to_regclass('public.audit_logs')
                and t.tgenabled = 'O' and t.tgtype = 7 and t.tgqual is not null and t.tgfoid = to_regprocedure('public.audit_logs_email_mask()')) = 1
         and not exists (select 1 from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) x
                          where p.oid = to_regprocedure('public.audit_logs_email_mask()') and x.grantee <> p.proowner) then 'TAMAM' else 'HATA: beklenen değil' end
  union all
  select 3, 'IP özeti taşıyan form olayı (0 olmalı)', (select count(*) from public.property_events where event_type in ('contact_form', 'appointment_request') and session_hash is not null)::text,
         case when (select count(*) from public.property_events where event_type in ('contact_form', 'appointment_request') and session_hash is not null) = 0 then 'TAMAM' else 'HATA: özet kaldı' end
  union all
  select 4, 'Form olayı sayısı (02 satır 2)', (select count(*) from public.property_events where event_type in ('contact_form', 'appointment_request'))::text, 'BİLGİ'
  union all
  select 5, 'Etiketinde @ olan denetim kaydı (02 satır 4; yeni kayıtlar maskeli eklenir)', (select count(*) from public.audit_logs where actor_label like '%@%' or target_label like '%@%')::text, 'BİLGİ'
) kontroller
order by sira;
