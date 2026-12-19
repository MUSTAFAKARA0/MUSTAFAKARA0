-- =============================================================================
-- Elle dönem uzatma (P6-2, PX) — 3/5 UYGULAMA: supabase/pending/20270607000001_payment_manual_extension.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı · PP (payment_provider) uygulanmış.
-- Yalnız bir fonksiyon ekler; mevcut veri güncellenmez; enforce_* bayraklarına ve accept_online_payments'a dokunulmaz.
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
  if to_regprocedure('public.is_super_admin()') is null or to_regprocedure('public.session_aal()') is null
     or to_regprocedure('public.write_audit(uuid,text,text,text,text,jsonb)') is null
     or to_regclass('public.platform_org_notes') is null or to_regclass('public.organizations') is null
     or to_regclass('public.subscriptions') is null then
    raise exception 'DUR: is_super_admin, session_aal, write_audit, platform_org_notes, organizations ya da subscriptions yok';
  end if;
  if to_regprocedure('public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)') is null then
    raise exception 'DUR: ön koşul eksik — önce payment_provider (PP) runbook''u';
  end if;
  if (select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p
       where p.oid = to_regprocedure('public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)'))
     is distinct from '12150da0406bdfc43cae7cd1455cc10f' then
    raise exception 'DUR: platform_apply_payment_event gövdesi incelenen PP sürümüyle aynı değil';
  end if;
  -- Ad çakışması (01'in 8. satırı): farklı imzalı aynı adlı fonksiyon varsa create or replace onu değiştirmez; elle incelenir
  if exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_extend_subscription'
               and oid is distinct from to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)')) then
    raise exception 'DUR: farklı imzalı platform_extend_subscription var — elle incele (01''in 8. satırı)';
  end if;
end
$koruma$;

-- ---- 20270607000001_payment_manual_extension ----------------------------------------
create or replace function public.platform_extend_subscription(
  p_org uuid,
  p_period_end timestamptz,
  p_note text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_sub record;
  v_after record;
  v_org_status public.org_status;
  v_event_id text;
  v_result text;
begin
  -- Yalnız iki adımlı doğrulanmış (aal2) süper yönetici; service_role / SQL Editor / kiracı REDDEDİLİR
  if not (coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2') then
    raise exception 'forbidden' using errcode = '42501',
      hint = 'Dönem uzatma yalnız iki adımlı doğrulanmış platform yöneticisine açıktır.';
  end if;
  if p_org is null or not exists (select 1 from public.organizations o where o.id = p_org) then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if p_period_end is null or p_period_end <= now() or p_period_end > now() + interval '400 days' then
    raise exception 'invalid_period_end' using errcode = '22023',
      hint = 'Dönem sonu şimdiden sonra ve en çok 400 gün ileride olmalıdır.';
  end if;
  -- Denetim karakteri, (B-3) yön denetim karakteri (U+202A–202E, U+2066–2069: görünen sırayı değiştirir) ve görünmez
  -- karakterler reddedilir: C1 U+0080–009F, U+00AD, U+061C, U+115F, U+1160, U+180E, U+200B–200F, U+2028, U+2029,
  -- U+2060–2064, U+206A–206F, U+3164, varyasyon seçicileri U+FE00–FE0F, U+FEFF, U+FFF9–FFFB, etiketler U+E0000–E007F.
  -- Satır sonu ve sekme kabul. İstemci kuralı (src/modules/billing/manual-extension.ts) aynı kümedir.
  if v_note is not null and (char_length(v_note) > 500 or v_note ~ '[\x01-\x08\x0b\x0c\x0e-\x1f\x7f]'
                             or v_note ~ '[\u202a-\u202e\u2066-\u2069]'
                             or v_note ~ '[\u0080-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b-\u200f\u2028\u2029\u2060-\u2064\u206a-\u206f\u3164\ufe00-\ufe0f\ufeff\ufff9-\ufffb\U000e0000-\U000e007f]') then
    raise exception 'invalid_note' using errcode = '22023',
      hint = 'Not en çok 500 karakter olabilir; denetim, yön denetim ya da görünmez karakter içeremez.';
  end if;

  -- Ödeme olaylarıyla aynı kurum kilidi (PP / L); apply aynı kilidi yeniden alır (aynı oturumda beklemez)
  perform pg_advisory_xact_lock(hashtextextended('payment:' || p_org::text, 0));

  -- Askıdaki / kapalı ofis uzatılmaz. Durum kilitten SONRA ve satır paylaşımlı kilitlenerek (for share) okunur: eşzamanlı askıya
  -- alma (platform_set_org_status ödeme kilidini almaz) ya bu okumadan önce commit olur (görülür, ret) ya da bu işlem bitene
  -- kadar bekler (uzatma önce uygulanır, askıya alma sonra). Ret kalıcı denetime yazılır ve hata fırlatılmadan sonuç döner
  -- (raise denetim satırını da geri alırdı); başka hiçbir satır yazılmaz. Girdi doğrulaması (yukarıda) bu daldan önce gelir.
  select o.status into v_org_status from public.organizations o where o.id = p_org for share;
  if v_org_status is distinct from 'active'::public.org_status then
    perform public.write_audit(p_org, 'subscription.extension_rejected', 'organization', p_org::text, null,
      jsonb_build_object('provider', 'manual', 'reason', 'org_not_active', 'org_status', v_org_status,
                         'period_end_requested', p_period_end, 'has_note', v_note is not null));
    return jsonb_build_object('result', 'org_not_active', 'org_status', v_org_status);
  end if;

  -- Apply'ın elle olay yolundaki seçimle aynı satır
  select s.id, s.status, s.renewal_at, s.cancelled_at into v_sub
    from public.subscriptions s
   where s.organization_id = p_org
   order by (s.status in ('trialing', 'active', 'past_due')) desc, s.started_at desc, s.created_at desc
   limit 1
   for update;

  if v_sub.id is null or v_sub.status not in ('trialing', 'active', 'past_due') then
    raise exception 'no_active_subscription' using errcode = 'P0001',
      hint = 'Süresi bitmiş ya da iptal edilmiş abonelik uzatılmaz; plan atamasıyla yenileyin.';
  end if;
  if v_sub.renewal_at is not null and p_period_end <= v_sub.renewal_at then
    raise exception 'not_forward' using errcode = '22023', hint = 'Yeni dönem sonu mevcut dönem sonundan sonra olmalıdır.';
  end if;

  v_event_id := 'manual-ext-' || gen_random_uuid()::text;
  v_result := public.platform_apply_payment_event('manual', v_event_id, 'payment_succeeded', now(), null, p_org, p_period_end,
                                                  null, null, null);
  if v_result is distinct from 'applied' then
    raise exception 'extension_not_applied' using errcode = 'P0001', detail = coalesce(v_result, 'null'),
      hint = 'Uzatma uygulanmadı; hiçbir kayıt yazılmadı.';
  end if;

  -- Uzatma SONRASI gerçek durum (PP: ileri tarihli başarısız ödeme varsa past_due kalır; geçmiş tarihli iptal kaydı kalkar)
  select s.status, s.renewal_at, s.cancelled_at into v_after from public.subscriptions s where s.id = v_sub.id;

  if v_note is not null then
    insert into public.platform_org_notes (organization_id, author_id, body)
    values (p_org, (select auth.uid()),
            'Elle dönem uzatma (' || to_char(p_period_end at time zone 'Europe/Istanbul', 'DD.MM.YYYY') || '): ' || v_note);
  end if;

  perform public.write_audit(p_org, 'subscription.extended', 'subscription', v_sub.id::text, null,
    jsonb_build_object('provider', 'manual', 'event_id', v_event_id, 'status_from', v_sub.status, 'status_to', v_after.status,
                       'period_end_from', v_sub.renewal_at, 'period_end_to', p_period_end,
                       'cancelled_at_from', v_sub.cancelled_at, 'cancelled_at_to', v_after.cancelled_at,
                       'has_note', v_note is not null));

  return jsonb_build_object('result', v_result, 'event_id', v_event_id, 'period_end', p_period_end, 'status', v_after.status);
end;
$$;

revoke all on function public.platform_extend_subscription(uuid, timestamptz, text) from public, anon, authenticated, service_role;
grant execute on function public.platform_extend_subscription(uuid, timestamptz, text) to authenticated;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not (
    exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.platform_extend_subscription(uuid,timestamptz,text)')
              and p.prosecdef and p.proconfig @> array['search_path=""']
              and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = '98e91ab873ae9f24fc6204b13de4eb2a')
    and (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname = 'platform_extend_subscription') = 1
    and not has_function_privilege('anon', 'public.platform_extend_subscription(uuid,timestamptz,text)', 'execute')
    and not has_function_privilege('service_role', 'public.platform_extend_subscription(uuid,timestamptz,text)', 'execute')
    and has_function_privilege('authenticated', 'public.platform_extend_subscription(uuid,timestamptz,text)', 'execute')
    and not exists (select 1 from information_schema.routine_privileges where specific_schema = 'public' and routine_name = 'platform_extend_subscription'
                      and grantee = 'PUBLIC')
  ) then
    raise exception 'KONTROL: fonksiyon öznitelikleri, gövde özeti (04 ile aynı) ya da yetkileri beklenen değil; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
