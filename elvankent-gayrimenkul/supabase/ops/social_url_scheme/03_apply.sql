-- =============================================================================
-- Sosyal bağlantı şeması: yalnız http(s) (supabase/pending/20270614000002_social_url_scheme.sql, SU) — M-01 — 3/5 UYGULAMA (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı.
-- Bir fonksiyon ve organization_settings üzerinde bir tetikleyici eklenir (kısa süreli tablo kilidi; lock_timeout 3 sn);
-- veri DEĞİŞMEZ (mevcut değerler sınanmaz, yalnız yeni / değişen değer).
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
  if not ((select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'organization_settings' and column_name in ('instagram_url', 'facebook_url', 'x_url', 'youtube_url', 'linkedin_url', 'tiktok_url')) = 6) then
    raise exception 'DUR: ön koşul eksik — organization_settings ya da sosyal bağlantı sütunları bulunamadı';
  end if;
end
$koruma$;

-- ---- 20270614000002_social_url_scheme ------------------------------------------------
create or replace function public.organization_settings_social_url_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  k text;
  v_new text;
  v_old text;
begin
  foreach k in array array['instagram_url', 'facebook_url', 'x_url', 'youtube_url', 'linkedin_url', 'tiktok_url'] loop
    v_new := to_jsonb(new) ->> k;
    v_old := case when tg_op = 'UPDATE' then to_jsonb(old) ->> k else null end;
    -- Yalnız yeni / değişen değer sınanır; NULL ve boş metin serbest (site boş bağlantıyı göstermez)
    if v_new is not null and v_new <> '' and v_new is distinct from v_old
       and v_new !~* '^https?://[^/?#[:space:][:cntrl:]<>"''`\\]+[^[:space:][:cntrl:]<>"''`\\]*$' then
      raise exception 'social_url_invalid' using errcode = '23514', detail = k,
        hint = 'Sosyal medya bağlantısı http:// ya da https:// ile başlayan geçerli bir adres olmalıdır.';
    end if;
  end loop;
  return new;
end;
$$;
revoke all on function public.organization_settings_social_url_guard() from public, anon, authenticated, service_role;

drop trigger if exists organization_settings_social_url_guard on public.organization_settings;
create trigger organization_settings_social_url_guard
  before insert or update of instagram_url, facebook_url, x_url, youtube_url, linkedin_url, tiktok_url
  on public.organization_settings
  for each row execute function public.organization_settings_social_url_guard();
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (to_regprocedure('public.organization_settings_social_url_guard()') is not null and (select prosecdef from pg_proc where oid = to_regprocedure('public.organization_settings_social_url_guard()')) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.organization_settings_social_url_guard()')), 'yok') = '65b0a7e005f56343d3693ab609e285d3' and (select count(*) from pg_trigger t where t.tgname = 'organization_settings_social_url_guard' and not t.tgisinternal and t.tgrelid = to_regclass('public.organization_settings') and t.tgenabled = 'O' and t.tgtype = 23) = 1 and not has_function_privilege('anon', to_regprocedure('public.organization_settings_social_url_guard()'), 'execute') and not has_function_privilege('authenticated', to_regprocedure('public.organization_settings_social_url_guard()'), 'execute')) then
    raise exception 'KONTROL: fonksiyon, gövde özeti, tetikleyici ya da yetkiler beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;

select (select count(*) from public.organization_settings s where exists (select 1 from (values (s.instagram_url), (s.facebook_url), (s.x_url), (s.youtube_url), (s.linkedin_url), (s.tiktok_url)) v(u) where u is not null and u <> '' and u !~* '^https?://[^/?#[:space:][:cntrl:]<>"''`\\]+[^[:space:][:cntrl:]<>"''`\\]*$')) as kurala_uymayan_ofis_sayisi;
