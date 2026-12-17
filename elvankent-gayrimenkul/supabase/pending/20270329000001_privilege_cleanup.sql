-- =============================================================================
-- Yetki temizliği: istemci rollerinde gereksiz tablo ve sıra yetkileri (PC) — G-5
--
-- Önce: Supabase varsayılan yetkileri yeni tabloya anon ve authenticated için TÜM yetkileri verir; eski migration'ların
--   bir kısmı bunları geri almamıştı. Canlıda (16.12.2026, salt okunur envanter): oturum açmış kullanıcıda 18 tabloda
--   TRUNCATE; iki rolde birçok tabloda REFERENCES / TRIGGER; ziyaretçide platform_leads üzerinde tüm yetkiler,
--   platform_settings üzerinde SELECT / UPDATE; ziyaretçide 20 sırada USAGE / SELECT / UPDATE. RLS satır okuma ve yazmayı
--   engelliyordu (TRUNCATE RLS'ye tabi değildir; veri API'si TRUNCATE sunmaz), bu yüzden etki yalnız bu rollerle doğrudan
--   SQL bağlantısı kurabilen biri içindi.
-- Şimdi: (1) iki rolde hiçbir tabloda TRUNCATE / REFERENCES / TRIGGER kalmaz; (2) ziyaretçinin platform_leads ve
--   platform_settings üzerinde hiçbir yetkisi kalmaz (ziyaretçi formu submit_platform_lead, kurumsal profil
--   public_platform_profile ile çalışır; ikisi de fonksiyon sahibiyle); (3) oturum açmış kullanıcının platform_leads
--   üzerinde INSERT / DELETE yetkisi kalmaz (politikası da yoktu); (4) ziyaretçinin sıralar üzerinde yetkisi kalmaz
--   (ziyaretçi hiçbir tabloya doğrudan satır eklemez).
--   Denetim: public.privilege_audit() bu dört kuralı ihlal eden yetkileri listeler (boş = temiz); yalnız sunucu çağırır.
--
-- Değişmeyenler: SELECT / INSERT / UPDATE / DELETE yetkileri (yukarıdaki iki tablo dışında), bütün RLS politikaları,
-- fonksiyon yetkileri, service_role, oturum açmış kullanıcının sıra yetkileri, varsayılan yetkiler (default privileges).
-- Veri değişmez.
--
-- GERİ DÖNÜŞ: yetkiler ÖNCEKİ duruma birebir döndürülür (supabase/ops/privilege_cleanup/05_rollback.sql); ardından:
--   drop function if exists public.privilege_audit();
-- =============================================================================

revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
revoke all on table public.platform_leads, public.platform_settings from anon;
revoke insert, delete on table public.platform_leads from authenticated;
revoke all on all sequences in schema public from anon;

-- Denetim: yukarıdaki kuralları ihlal eden yetkiler (boş sonuç = temiz). Yeni tablo ekleyen her migration bu denetimden
-- geçmelidir (tests/security/privileges.test.mjs). Katalog okur; çağıranın yetkisiyle çalışır.
create or replace function public.privilege_audit()
returns table (rol text, nesne text, yetki text)
language sql
stable
security invoker
set search_path = ''
as $$
  with objs as (
    select c.oid, c.relname::text as nesne, c.relkind
      from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p', 'S')
  )
  -- (1) İstemci rollerinde hiçbir tabloda TRUNCATE / REFERENCES / TRIGGER olmamalı
  select r.rol, o.nesne, pr.priv
    from objs o cross join (values ('anon'), ('authenticated')) r(rol) cross join (values ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) pr(priv)
   where o.relkind <> 'S'
     and (pg_catalog.has_table_privilege(r.rol, o.oid, pr.priv)
          -- REFERENCES sütun düzeyinde de verilebilir (TRUNCATE ve TRIGGER verilemez)
          or (pr.priv = 'REFERENCES' and pg_catalog.has_any_column_privilege(r.rol, o.oid, 'REFERENCES')))
  union all
  -- (2) Ziyaretçi KARAYS talep ve ayar tablolarına hiç erişemez (tablo ya da sütun düzeyinde)
  select 'anon', o.nesne, pr.priv
    from objs o cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) pr(priv)
   where o.nesne in ('platform_leads', 'platform_settings')
     and (pg_catalog.has_table_privilege('anon', o.oid, pr.priv)
          or (pr.priv <> 'DELETE' and pg_catalog.has_any_column_privilege('anon', o.oid, pr.priv)))
  union all
  -- (3) Oturum açmış kullanıcı talep tablosuna satır ekleyemez / silemez (politikası da yok; yazım RPC ile)
  select 'authenticated', o.nesne, pr.priv
    from objs o cross join (values ('INSERT'), ('DELETE')) pr(priv)
   where o.nesne = 'platform_leads' and pg_catalog.has_table_privilege('authenticated', o.oid, pr.priv)
  union all
  -- (4) Ziyaretçinin hiçbir sıra (sequence) üzerinde yetkisi olmamalı
  select 'anon', o.nesne, 'SEQUENCE ' || pr.priv
    from objs o cross join (values ('USAGE'), ('SELECT'), ('UPDATE')) pr(priv)
   where o.relkind = 'S' and pg_catalog.has_sequence_privilege('anon', o.oid, pr.priv);
$$;
revoke all on function public.privilege_audit() from public, anon, authenticated;
grant execute on function public.privilege_audit() to service_role;

notify pgrst, 'reload schema';
