-- =============================================================================
-- Yetki temizliği: istemci rollerinde gereksiz tablo ve sıra yetkileri — 3/5 UYGULAMA: supabase/pending/20270329000001_privilege_cleanup.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Yalnız yetkiler kaldırılır ve bir denetim fonksiyonu eklenir; tablo, politika, tetikleyici ve veri DEĞİŞMEZ.
--   psql: psql "$DB_URL" -X -v ON_ERROR_STOP=1 -f 03_apply.sql
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $koruma$
declare surum text;
begin
  if to_regprocedure('public.karay_schema_version()') is null then
    raise exception 'DUR: karay_schema_version() yok (önceki migration''lar eksik)';
  end if;
  execute 'select public.karay_schema_version()' into surum;
  if surum is null or surum < '20261018000001' then
    raise exception 'DUR: şema sürümü % — en az 20261018000001 gerekir', surum;
  end if;
  if not (to_regclass('public.platform_leads') is not null and to_regclass('public.platform_settings') is not null and to_regprocedure('public.submit_platform_lead(text,text,text,text,text,text,text,boolean,text,text)') is not null and to_regprocedure('public.public_platform_profile()') is not null) then
    raise exception 'DUR: ön koşul eksik — KARAYS platform tabloları ya da ziyaretçi fonksiyonları bulunamadı';
  end if;
  if not ((select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join (values ('anon'), ('authenticated')) r(rol) cross join (values ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) pr(priv) where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p') and has_table_privilege(r.rol, c.oid, pr.priv))::text || ' / ' || (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join (values ('anon'), ('authenticated')) r(rol) cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE')) pr(priv) where n.nspname = 'public' and c.relname in ('platform_leads', 'platform_settings') and has_table_privilege(r.rol, c.oid, pr.priv))::text || ' / ' || (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join (values ('USAGE'), ('SELECT'), ('UPDATE')) pr(priv) where n.nspname = 'public' and c.relkind = 'S' and has_sequence_privilege('anon', c.oid, pr.priv))::text = '127 / 12 / 60' or (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace cross join (values ('anon'), ('authenticated')) r(rol) cross join (values ('TRUNCATE'), ('REFERENCES'), ('TRIGGER')) pr(priv) where n.nspname = 'public' and c.relkind in ('r', 'v', 'm', 'p') and has_table_privilege(r.rol, c.oid, pr.priv)) = 0) then
    raise exception 'DUR: önceki yetki durumu 16.12.2026 envanterinden farklı; geri dönüş listesi güncellenmeden uygulanmaz';
  end if;
end
$koruma$;

-- ---- 20270329000001_privilege_cleanup ------------------------------------------------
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
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (to_regprocedure('public.privilege_audit()') is not null and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.privilege_audit()')), 'yok') = 'f1da444c643b8742a574d46f078634b4' and not has_function_privilege('anon', to_regprocedure('public.privilege_audit()'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.privilege_audit()'), 'execute') and has_function_privilege('service_role', to_regprocedure('public.privilege_audit()'), 'execute') and (select count(*) from public.privilege_audit()) = 0 and (has_table_privilege('authenticated', to_regclass('public.platform_leads'), 'SELECT') and has_table_privilege('authenticated', to_regclass('public.platform_leads'), 'UPDATE') and has_table_privilege('authenticated', to_regclass('public.platform_settings'), 'SELECT') and has_table_privilege('authenticated', to_regclass('public.platform_settings'), 'UPDATE') and has_table_privilege('anon', to_regclass('public.properties'), 'SELECT') and has_table_privilege('authenticated', to_regclass('public.customers'), 'INSERT'))) then
    raise exception 'KONTROL: denetim boş değil, korunacak bir yetki eksik ya da fonksiyon beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select (select count(*) from public.privilege_audit()) as kalan_ihlal, (select count(*) from public.platform_leads) as karays_talebi;
