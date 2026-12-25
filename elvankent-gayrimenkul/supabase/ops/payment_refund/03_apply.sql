-- =============================================================================
-- Havale iadesi, dönemi ileri alan yollar ve platform yöneticisinin kimliği (IK) — 3/5 UYGULAMA: supabase/pending/20270619000001_payment_refund.sql (tek işlem)
--
-- ÖN KOŞUL: 01'de DUR yok · 02 saklandı · tam yedek alındı · sahibin yazılı onayı · bu paketi bilen uygulama sürümü yayında.
-- İşlem kaydındaki yönetici adları silinmez, audit_platform_actors tablosuna taşınır.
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
  if not (coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)')) = '5e3a66bbdfcb6d8d3f66732d36efd156', false) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_set_trial_end(uuid,timestamptz)')) = 'ae6897228d4b0151f4b88f3fafdcf595', false) and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)')) = '12150da0406bdfc43cae7cd1455cc10f', false)
            and coalesce((select md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) from pg_proc p where p.oid = to_regprocedure('public.extension_payment_check(text,numeric,date,text)')) = 'f3b88565fbef89e64d19908b0e52775e', false) and to_regprocedure('public.extension_text_problem(text)') is not null and to_regclass('public.subscription_extension_corrections') is not null
            and to_regprocedure('public.session_aal()') is not null and to_regprocedure('public.write_audit(uuid,text,text,text,text,jsonb)') is not null
            and to_regclass('public.audit_logs') is not null) then
    raise exception 'DUR: önce extension_type (UT) runbook''u; ST, H ve PP gövdeleri incelenen sürüm olmalı';
  end if;
  if (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and ((proname = 'platform_set_org_plan_typed' and oid is distinct from to_regprocedure('public.platform_set_org_plan_typed(uuid,text,public.subscription_status,timestamp with time zone,text,numeric,date,text)')) or (proname = 'platform_set_trial_end_typed' and oid is distinct from to_regprocedure('public.platform_set_trial_end_typed(uuid,timestamptz,text,numeric,date,text)')) or (proname = 'extension_event_write' and oid is distinct from to_regprocedure('public.extension_event_write(uuid,uuid,timestamptz,text,numeric,date,text)')) or (proname = 'platform_add_refund' and oid is distinct from to_regprocedure('public.platform_add_refund(uuid,uuid,numeric,date,text)')) or (proname = 'platform_correct_refund' and oid is distinct from to_regprocedure('public.platform_correct_refund(uuid,integer,boolean,numeric,date,text,text)')) or (proname = 'platform_refund_history' and oid is distinct from to_regprocedure('public.platform_refund_history(uuid)')) or (proname = 'extension_refunds' and oid is distinct from to_regprocedure('public.extension_refunds(uuid)')) or (proname = 'office_payments' and oid is distinct from to_regprocedure('public.office_payments(uuid)')) or (proname = 'subscription_refund_guard' and oid is distinct from to_regprocedure('public.subscription_refund_guard()')) or (proname = 'subscription_refund_check' and oid is distinct from to_regprocedure('public.subscription_refund_check()')) or (proname = 'subscription_payment_refund_floor' and oid is distinct from to_regprocedure('public.subscription_payment_refund_floor()')) or (proname = 'audit_is_platform_action' and oid is distinct from to_regprocedure('public.audit_is_platform_action(uuid,uuid,text)')) or (proname = 'audit_logs_platform_actor' and oid is distinct from to_regprocedure('public.audit_logs_platform_actor()')))) > 0 then
    raise exception 'DUR: bu paketin fonksiyon adı başka imzayla var — elle incele (01''in 5. satırı)';
  end if;
end
$koruma$;

-- ---- 20270619000001_payment_refund ------------------------------------------------
create table if not exists public.subscription_extension_refunds (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  event_id uuid not null references public.subscription_payment_events (id) on delete cascade,
  refund_id uuid not null,
  seq integer not null check (seq >= 0),
  voided boolean not null default false,
  amount numeric(12, 2),
  currency public.currency_code,
  refunded_on date,
  document_no text,
  -- Neden yalnız düzeltmede yazılır; ofis silindikten sonra saklanan satırda boştur (serbest metin saklanmaz)
  reason text check (reason is null or (seq >= 1 and char_length(reason) between 3 and 200)),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint subscription_extension_refunds_refund_seq_key unique (refund_id, seq),
  constraint subscription_extension_refunds_values_check check (
    case when voided then seq >= 1 and amount is null and currency is null and refunded_on is null and document_no is null
         else amount is not null and amount > 0 and amount <= 1000000 and currency is not null and currency = 'TRY'
              and refunded_on is not null and refunded_on >= date '2020-01-01'
              and (document_no is null or document_no ~ '^[0-9A-Za-zÇĞİÖŞÜçğıöşü./-]{1,40}$') end)
);
comment on table public.subscription_extension_refunds is
  'Havaleyle ödenmiş elle uzatmanın iadeleri. seq 0 özgün kayıt, sonrakiler düzeltme; geçerli olan sonuncudur. Değişmez, silinmez. Dönemi değiştirmez.';
create index if not exists subscription_extension_refunds_org_idx on public.subscription_extension_refunds (organization_id);
create index if not exists subscription_extension_refunds_event_idx on public.subscription_extension_refunds (event_id);
create index if not exists subscription_extension_refunds_created_by_idx on public.subscription_extension_refunds (created_by);

alter table public.subscription_extension_refunds enable row level security;
revoke all on public.subscription_extension_refunds from public, anon, authenticated, service_role;
grant select on public.subscription_extension_refunds to authenticated, service_role;
drop policy if exists subscription_extension_refunds_read on public.subscription_extension_refunds;
create policy subscription_extension_refunds_read on public.subscription_extension_refunds
  for select to authenticated
  using ((select public.is_super_admin()) and (select public.session_aal()) = 'aal2');

create or replace function public.subscription_refund_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if current_setting('karays.ofis_silme', true) = old.organization_id::text then return old; end if;
  -- Yalnız silinen hesabın bağı boşalabilir
  elsif to_jsonb(new) - 'created_by' = to_jsonb(old) - 'created_by' and (new.created_by is null or new.created_by = old.created_by) then
    return new;
  end if;
  raise exception 'refund_record_immutable' using errcode = 'P0001',
    hint = 'İade kaydı ve düzeltmeleri değiştirilemez, silinemez; yanlış kayıt için düzeltme eklenir.';
end;
$$;
revoke all on function public.subscription_refund_guard() from public, anon, authenticated, service_role;
drop trigger if exists subscription_refund_guard on public.subscription_extension_refunds;
create trigger subscription_refund_guard before update or delete on public.subscription_extension_refunds
  for each row execute function public.subscription_refund_guard();

-- Yeni iade ya da iade düzeltmesi: ödemenin geçerli türü, tutarı ve tarihiyle karşılaştırılır
create or replace function public.subscription_refund_check()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pay record;
  v_other numeric;
begin
  -- Ofis silme betiği saklanan satırları geri yazar; değerler zaten denetlenmiştir ve satır sırası belirsizdir
  if current_setting('karays.ofis_silme', true) = new.organization_id::text then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('payment:' || new.organization_id::text, 0));
  select k.* into v_pay
    from (select 0 as seq, e.extension_type, e.amount, e.paid_on from public.subscription_payment_events e where e.id = new.event_id and e.organization_id = new.organization_id
          union all
          select c.seq, c.extension_type, c.amount, c.paid_on from public.subscription_extension_corrections c where c.event_id = new.event_id) k
   order by k.seq desc limit 1;
  if v_pay.extension_type is distinct from 'bank_transfer' then
    raise exception 'refund_not_transfer' using errcode = 'P0001', hint = 'İade yalnız havaleyle ödenmiş uzatmaya eklenir.';
  end if;
  if exists (select 1 from public.subscription_extension_refunds r where r.refund_id = new.refund_id and r.event_id <> new.event_id) then
    raise exception 'refund_not_correctable' using errcode = 'P0001', hint = 'Bu iade başka bir ödemeye bağlı.';
  end if;
  if new.voided then
    return new;
  end if;
  if new.refunded_on > (now() at time zone 'Europe/Istanbul')::date then
    raise exception 'invalid_paid_on' using errcode = '22023', hint = 'İade tarihi gelecekte olamaz.';
  end if;
  if new.refunded_on < v_pay.paid_on then
    raise exception 'refund_before_payment' using errcode = '22023', hint = 'İade tarihi ödeme tarihinden önce olamaz.';
  end if;
  select coalesce(sum(x.amount), 0) into v_other
    from (select distinct on (r.refund_id) r.amount, r.voided from public.subscription_extension_refunds r
           where r.event_id = new.event_id and r.refund_id <> new.refund_id order by r.refund_id, r.seq desc) x
   where not x.voided;
  if v_other + new.amount > v_pay.amount then
    raise exception 'refund_exceeds_payment' using errcode = '22023', detail = (v_pay.amount - v_other)::text,
      hint = 'Toplam iade ödenen tutarı aşamaz.';
  end if;
  return new;
end;
$$;
revoke all on function public.subscription_refund_check() from public, anon, authenticated, service_role;
drop trigger if exists subscription_refund_check on public.subscription_extension_refunds;
create trigger subscription_refund_check before insert on public.subscription_extension_refunds
  for each row execute function public.subscription_refund_check();

-- Ödeme düzeltmesi geçerli iadelerle çelişemez
create or replace function public.subscription_payment_refund_floor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_total numeric;
  v_first date;
begin
  if current_setting('karays.ofis_silme', true) = new.organization_id::text then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('payment:' || new.organization_id::text, 0));
  select sum(x.amount), min(x.refunded_on) into v_total, v_first
    from (select distinct on (r.refund_id) r.amount, r.refunded_on, r.voided from public.subscription_extension_refunds r
           where r.event_id = new.event_id order by r.refund_id, r.seq desc) x
   where not x.voided;
  if v_total is null then
    return new;
  end if;
  if new.extension_type <> 'bank_transfer' then
    raise exception 'refund_blocks_free' using errcode = '22023', hint = 'İadesi olan ödeme ücretsize çevrilemez.';
  end if;
  if new.amount < v_total then
    raise exception 'amount_below_refunds' using errcode = '22023', detail = v_total::text, hint = 'Tutar, yapılan iadelerin toplamından küçük olamaz.';
  end if;
  if new.paid_on > v_first then
    raise exception 'paid_on_after_refund' using errcode = '22023', hint = 'Ödeme tarihi ilk iadeden sonra olamaz.';
  end if;
  return new;
end;
$$;
revoke all on function public.subscription_payment_refund_floor() from public, anon, authenticated, service_role;
drop trigger if exists subscription_payment_refund_floor on public.subscription_extension_corrections;
create trigger subscription_payment_refund_floor before insert on public.subscription_extension_corrections
  for each row execute function public.subscription_payment_refund_floor();

-- p_refund: formun ürettiği kimlik; aynı istek iki kez gelirse ikinci iade yazılmaz ('refund_duplicate')
create or replace function public.platform_add_refund(p_event uuid, p_refund uuid, p_amount numeric, p_refunded_on date, p_document_no text default null)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_event record;
  v_no text;
begin
  if not (coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2') then
    raise exception 'forbidden' using errcode = '42501', hint = 'İade kaydı yalnız iki adımlı doğrulanmış platform yöneticisine açıktır.';
  end if;
  v_no := public.extension_payment_check('bank_transfer', p_amount, p_refunded_on, p_document_no);
  select e.id, e.organization_id, e.provider_event_id into v_event from public.subscription_payment_events e where e.id = p_event;
  if p_refund is null or v_event.id is null or not starts_with(v_event.provider_event_id, 'manual-ext-') then
    raise exception 'refund_not_transfer' using errcode = 'P0001', hint = 'İade yalnız havaleyle ödenmiş uzatmaya eklenir.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('payment:' || v_event.organization_id::text, 0));
  if exists (select 1 from public.subscription_extension_refunds r where r.refund_id = p_refund) then
    raise exception 'refund_duplicate' using errcode = 'P0001', hint = 'Bu iade zaten kaydedildi.';
  end if;
  insert into public.subscription_extension_refunds (organization_id, event_id, refund_id, seq, amount, currency, refunded_on, document_no, created_by)
  values (v_event.organization_id, p_event, p_refund, 0, p_amount, 'TRY', p_refunded_on, v_no, (select auth.uid()));
  -- Tutar, tarih ve belge numarası işlem kaydına yazılmaz (kayıt satırdadır)
  perform public.write_audit(v_event.organization_id, 'subscription.refund_added', 'subscription', null, null,
    jsonb_build_object('event_id', v_event.provider_event_id, 'refund_id', p_refund));
  return jsonb_build_object('result', 'added', 'refund_id', p_refund);
end;
$$;

-- p_expected_seq: ekranda görülen son sıra (düzeltme yoksa 0). p_voided: iade hiç yapılmamış sayılır; öteki değerler boş gelir
create or replace function public.platform_correct_refund(
  p_refund uuid,
  p_expected_seq integer,
  p_voided boolean,
  p_amount numeric,
  p_refunded_on date,
  p_document_no text,
  p_reason text
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_last record;
  v_event_no text;
  v_no text;
begin
  if not (coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2') then
    raise exception 'forbidden' using errcode = '42501', hint = 'Düzeltme yalnız iki adımlı doğrulanmış platform yöneticisine açıktır.';
  end if;
  if coalesce(p_voided, false) then
    if p_amount is not null or p_refunded_on is not null or nullif(btrim(coalesce(p_document_no, '')), '') is not null then
      raise exception 'void_with_values' using errcode = '22023', hint = 'Geçersiz sayılan iadede tutar, tarih ve belge numarası olmaz.';
    end if;
  else
    v_no := public.extension_payment_check('bank_transfer', p_amount, p_refunded_on, p_document_no);
  end if;
  if v_reason is null or char_length(v_reason) not between 3 and 200 or v_reason ~ '[\x01-\x1f\x7f]'
     or v_reason ~ '[\u0080-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\ufff9-\ufffb\U000e0000-\U000e007f]' then
    raise exception 'invalid_reason' using errcode = '22023', hint = 'Düzeltmenin nedeni 3-200 karakter, tek satır olmalıdır.';
  end if;
  if public.extension_text_problem(v_reason) is not null then
    raise exception 'reason_personal' using errcode = '22023', hint = 'Nedene IBAN ya da kart numarası yazılmaz.';
  end if;

  select r.organization_id, e.provider_event_id into v_last
    from public.subscription_extension_refunds r join public.subscription_payment_events e on e.id = r.event_id
   where r.refund_id = p_refund and r.seq = 0;
  -- Ofis silindikten sonra saklanan kayıt düzeltilmez
  if v_last.organization_id is null or not starts_with(v_last.provider_event_id, 'manual-ext-') then
    raise exception 'refund_not_correctable' using errcode = 'P0001', hint = 'Düzeltilecek iade kaydı bulunamadı.';
  end if;
  v_event_no := v_last.provider_event_id;
  perform pg_advisory_xact_lock(hashtextextended('payment:' || v_last.organization_id::text, 0));
  select r.* into v_last from public.subscription_extension_refunds r where r.refund_id = p_refund order by r.seq desc limit 1;
  if p_expected_seq is distinct from v_last.seq then
    raise exception 'correction_conflict' using errcode = 'P0001', hint = 'Bu kayıt siz bakarken düzeltildi; sayfayı yenileyin.';
  end if;
  if (coalesce(p_voided, false), p_amount, p_refunded_on, v_no) is not distinct from (v_last.voided, v_last.amount, v_last.refunded_on, v_last.document_no) then
    raise exception 'correction_unchanged' using errcode = '22023', hint = 'Yeni değerler geçerli kayıtla aynı.';
  end if;
  insert into public.subscription_extension_refunds (organization_id, event_id, refund_id, seq, voided, amount, currency, refunded_on, document_no, reason, created_by)
  values (v_last.organization_id, v_last.event_id, p_refund, v_last.seq + 1, coalesce(p_voided, false), p_amount,
          case when not coalesce(p_voided, false) then 'TRY'::public.currency_code end, p_refunded_on, v_no, v_reason, (select auth.uid()));
  perform public.write_audit(v_last.organization_id, 'subscription.refund_corrected', 'subscription', null, null,
    jsonb_build_object('event_id', v_event_no, 'refund_id', p_refund, 'seq', v_last.seq + 1, 'voided', coalesce(p_voided, false)));
  return jsonb_build_object('result', 'corrected', 'seq', v_last.seq + 1);
end;
$$;

-- Bir ofisin iade kayıtları ve düzeltmeleri, kim ve ne zaman yazdığıyla (yalnız konsol)
create or replace function public.platform_refund_history(p_org uuid)
returns table (event_id uuid, refund_id uuid, seq integer, voided boolean, amount numeric, currency public.currency_code, refunded_on date, document_no text,
               reason text, created_at timestamptz, created_by_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select r.event_id, r.refund_id, r.seq, r.voided, r.amount, r.currency, r.refunded_on, r.document_no, r.reason, r.created_at,
           coalesce(nullif(btrim(p.full_name), ''), u.email::text)
      from public.subscription_extension_refunds r
      left join auth.users u on u.id = r.created_by
      left join public.profiles p on p.id = r.created_by
     where r.organization_id = p_org
     order by r.event_id, r.refund_id, r.seq;
end;
$$;

-- Geçerli iadeler (yalnız konsol; süper yönetici değilse boş döner)
create or replace function public.extension_refunds(p_org uuid default null)
returns table (refund_id uuid, event_id uuid, organization_id uuid, amount numeric, currency public.currency_code, refunded_on date)
language sql
stable
security definer
set search_path = ''
as $$
  select x.refund_id, x.event_id, x.organization_id, x.amount, x.currency, x.refunded_on
    from (select distinct on (r.refund_id) r.* from public.subscription_extension_refunds r
           where (p_org is null or r.organization_id = p_org) order by r.refund_id, r.seq desc) x
   where not x.voided and coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2'
   order by x.refunded_on, x.refund_id;
$$;

-- Ofisin ödeme geçmişinde yazanı ya da düzeltilmiş olabilecek değeri taşıyan satırlar: geçerli değer ve geçerli iadeler (tutar, tarih).
-- Yazan, belge numarası, düzeltme bilgisi ve neden dönmez. Süper yönetici de okuyabilir.
create or replace function public.office_payments(p_org uuid)
returns table (id uuid, organization_id uuid, created_at timestamptz, occurred_at timestamptz, period_end timestamptz, kind public.payment_event_kind,
               status public.payment_event_status, provider text, provider_event_id text, extension_type text, amount numeric, currency public.currency_code,
               paid_on date, refunds jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.organization_id, e.created_at, e.occurred_at, e.period_end, e.kind, e.status, e.provider, e.provider_event_id,
         case when c.seq is null then e.extension_type else c.extension_type end,
         case when c.seq is null then e.amount else c.amount end,
         case when c.seq is null then e.currency else c.currency end,
         case when c.seq is null then e.paid_on else c.paid_on end,
         coalesce((select jsonb_agg(jsonb_build_object('amount', x.amount, 'refunded_on', x.refunded_on) order by x.refunded_on, x.amount)
                     from (select distinct on (r.refund_id) r.amount, r.refunded_on, r.voided from public.subscription_extension_refunds r
                            where r.event_id = e.id order by r.refund_id, r.seq desc) x
                    where not x.voided), '[]'::jsonb)
    from public.subscription_payment_events e
    left join lateral (select k.* from public.subscription_extension_corrections k where k.event_id = e.id order by k.seq desc limit 1) c on true
   where e.organization_id = p_org and (e.extension_type is not null or e.created_by is not null)
     and ((coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2')
          or e.organization_id in (select public.user_org_ids('billing.manage')));
$$;

-- Dönemi ileri alan plan / deneme işleminin ödeme satırı (UT ile aynı biçim: düzeltilebilir, silme betiği okur)
create or replace function public.extension_event_write(p_org uuid, p_subscription uuid, p_period_end timestamptz, p_type text, p_amount numeric, p_paid_on date, p_document_no text)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_no text;
  v_event_id text := 'manual-ext-' || gen_random_uuid()::text;
begin
  v_no := public.extension_payment_check(p_type, p_amount, p_paid_on, p_document_no);
  insert into public.subscription_payment_events (organization_id, subscription_id, provider, provider_event_id, status, kind, occurred_at, period_end, applied,
                                                  extension_type, amount, currency, paid_on, document_no, created_by)
  values (p_org, p_subscription, 'manual', v_event_id, 'succeeded', 'payment_succeeded', now(), p_period_end, true,
          p_type, p_amount, case when p_type = 'bank_transfer' then 'TRY'::public.currency_code end, p_paid_on, v_no, (select auth.uid()));
  perform public.write_audit(p_org, 'subscription.extension_type', 'subscription', p_subscription::text, null,
    jsonb_build_object('event_id', v_event_id, 'extension_type', p_type));
  return v_event_id;
end;
$$;

create or replace function public.platform_set_org_plan_typed(
  p_org uuid,
  p_plan text,
  p_status public.subscription_status,
  p_renewal_at timestamptz default null,
  p_type text default null,
  p_amount numeric default null,
  p_paid_on date default null,
  p_document_no text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_old record;
  v_new record;
  v_old_end timestamptz;
  v_end timestamptz;
  v_forward boolean;
  v_event_id text;
  v_late timestamptz;
begin
  if not (coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('payment:' || p_org::text, 0));
  -- Konsolun üç durumu dışındakiler (iptal, süresi doldu) gecikmenin başlangıcını silerdi
  if p_status is null or p_status not in ('trialing', 'active', 'past_due') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  -- "Ödeme gecikmiş": ek süre aynı dönem için bir kez verilir. İşlemeye başlamışsa başlangıcı (org_entitlement_core'un baktığı tarih)
  -- korunur, yoksa şimdi başlar. Eski satır aşağıda kapanacağı için önce okunur.
  if p_status = 'past_due' then
    select case when s.status in ('past_due', 'cancelled') then coalesce(s.renewal_at, s.cancelled_at, s.updated_at)
                when s.status = 'active' then coalesce(s.renewal_at, s.cancelled_at)
                when s.status = 'expired' then s.renewal_at end
      into v_late
      from public.subscriptions s where s.organization_id = p_org
     order by (s.status in ('trialing', 'active', 'past_due')) desc, s.started_at desc, s.created_at desc limit 1;
    -- Ödenmiş dönemi süren gecikmede (sağlayıcı bildirimi) ek süre dönem sonunda başlar; o tarih de korunur
    if v_late is null
       or (v_late > now() and not exists (select 1 from public.subscriptions s where s.organization_id = p_org and s.status = 'past_due')) then
      v_late := now();
    end if;
  end if;
  select s.id, s.status, s.trial_ends_at, s.renewal_at, s.cancelled_at into v_old
    from public.subscriptions s where s.organization_id = p_org and s.status in ('trialing', 'active', 'past_due') limit 1 for update;
  perform public.platform_set_org_plan(p_org, p_plan, p_status, p_renewal_at);
  if p_status = 'past_due' then
    update public.subscriptions set renewal_at = v_late where organization_id = p_org and status = 'past_due';
  end if;
  select s.id, s.trial_ends_at, s.renewal_at into v_new
    from public.subscriptions s where s.organization_id = p_org and s.status in ('trialing', 'active', 'past_due') limit 1;

  v_end := case p_status when 'trialing' then v_new.trial_ends_at when 'active' then v_new.renewal_at end;
  v_old_end := case v_old.status when 'trialing' then v_old.trial_ends_at when 'active' then coalesce(v_old.renewal_at, v_old.cancelled_at) else v_old.renewal_at end;
  -- Süresiz aktif aboneliğe bitiş vermek dönemi kısaltır. Güncel abonelik ya da bilinen bitiş yoksa verilen her dönem ileridir.
  v_forward := v_end is not null
    and not (v_old.id is not null and v_old.status = 'active' and v_old_end is null)
    and (v_old_end is null or (v_end at time zone 'Europe/Istanbul')::date > (v_old_end at time zone 'Europe/Istanbul')::date);
  if v_forward then
    v_event_id := public.extension_event_write(p_org, v_new.id, v_end, p_type, p_amount, p_paid_on, p_document_no);
  elsif p_type is not null or p_amount is not null or p_paid_on is not null or p_document_no is not null then
    raise exception 'not_an_extension' using errcode = '22023', hint = 'Bu değişiklik dönemi ileri almıyor; ödeme bilgisi yazılmaz.';
  end if;
  return jsonb_build_object('result', 'assigned', 'extended', v_forward, 'event_id', v_event_id, 'period_end', v_end);
end;
$$;

create or replace function public.platform_set_trial_end_typed(
  p_org uuid,
  p_ends_at timestamptz,
  p_type text default null,
  p_amount numeric default null,
  p_paid_on date default null,
  p_document_no text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_old record;
  v_forward boolean;
  v_event_id text;
begin
  if not (coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('payment:' || p_org::text, 0));
  select s.id, s.trial_ends_at into v_old
    from public.subscriptions s where s.organization_id = p_org and s.status = 'trialing' order by s.started_at desc limit 1 for update;
  perform public.platform_set_trial_end(p_org, p_ends_at);
  v_forward := v_old.trial_ends_at is null
    or (p_ends_at at time zone 'Europe/Istanbul')::date > (v_old.trial_ends_at at time zone 'Europe/Istanbul')::date;
  if v_forward then
    v_event_id := public.extension_event_write(p_org, v_old.id, p_ends_at, p_type, p_amount, p_paid_on, p_document_no);
  elsif p_type is not null or p_amount is not null or p_paid_on is not null or p_document_no is not null then
    raise exception 'not_an_extension' using errcode = '22023', hint = 'Bu değişiklik deneme bitişini ileri almıyor; ödeme bilgisi yazılmaz.';
  end if;
  return jsonb_build_object('result', 'updated', 'extended', v_forward, 'event_id', v_event_id, 'period_end', p_ends_at);
end;
$$;

revoke all on function public.platform_add_refund(uuid, uuid, numeric, date, text) from public, anon, authenticated, service_role;
grant execute on function public.platform_add_refund(uuid, uuid, numeric, date, text) to authenticated;
revoke all on function public.platform_correct_refund(uuid, integer, boolean, numeric, date, text, text) from public, anon, authenticated, service_role;
grant execute on function public.platform_correct_refund(uuid, integer, boolean, numeric, date, text, text) to authenticated;
revoke all on function public.platform_refund_history(uuid) from public, anon, authenticated, service_role;
grant execute on function public.platform_refund_history(uuid) to authenticated;
revoke all on function public.extension_refunds(uuid) from public, anon, authenticated, service_role;
grant execute on function public.extension_refunds(uuid) to authenticated;
revoke all on function public.office_payments(uuid) from public, anon, authenticated, service_role;
grant execute on function public.office_payments(uuid) to authenticated;
revoke all on function public.extension_event_write(uuid, uuid, timestamptz, text, numeric, date, text) from public, anon, authenticated, service_role;
revoke all on function public.platform_set_org_plan_typed(uuid, text, public.subscription_status, timestamptz, text, numeric, date, text) from public, anon, authenticated, service_role;
grant execute on function public.platform_set_org_plan_typed(uuid, text, public.subscription_status, timestamptz, text, numeric, date, text) to authenticated;
revoke all on function public.platform_set_trial_end_typed(uuid, timestamptz, text, numeric, date, text) from public, anon, authenticated, service_role;
grant execute on function public.platform_set_trial_end_typed(uuid, timestamptz, text, numeric, date, text) to authenticated;
revoke execute on function public.platform_set_org_plan(uuid, text, public.subscription_status, timestamptz) from authenticated;
revoke execute on function public.platform_set_trial_end(uuid, timestamptz) from authenticated;
revoke execute on function public.platform_apply_payment_event(text, text, public.payment_event_kind, timestamptz, text, uuid, timestamptz, numeric, public.currency_code, text) from authenticated;

-- ---- Ofise kapalı okumalar
drop policy if exists subscription_payment_events_actor_platform_only on public.subscription_payment_events;
create policy subscription_payment_events_actor_platform_only on public.subscription_payment_events
  as restrictive for select to authenticated
  using (created_by is null or ((select public.is_super_admin()) and (select public.session_aal()) = 'aal2'));

drop policy if exists audit_refund_platform_only on public.audit_logs;
create policy audit_refund_platform_only on public.audit_logs
  as restrictive for select to authenticated
  using (action not in ('subscription.refund_added', 'subscription.refund_corrected')
         or ((select public.is_super_admin()) and (select public.session_aal()) = 'aal2'));

-- ---- Platform yöneticisinin kimliği
create table if not exists public.audit_platform_actors (
  audit_id bigint primary key references public.audit_logs (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  actor_label text check (char_length(actor_label) <= 200)
);
comment on table public.audit_platform_actors is 'Platform işleminin gerçek yapanı. audit_logs satırında ofise "KARAYS" görünür; bu tabloyu yalnız süper yönetici okur.';
create index if not exists audit_platform_actors_actor_idx on public.audit_platform_actors (actor_id);
alter table public.audit_platform_actors enable row level security;
revoke all on public.audit_platform_actors from public, anon, authenticated, service_role;
grant select on public.audit_platform_actors to authenticated, service_role;
drop policy if exists audit_platform_actors_read on public.audit_platform_actors;
create policy audit_platform_actors_read on public.audit_platform_actors for select to authenticated using ((select public.is_super_admin()));

create or replace function public.audit_is_platform_action(p_org uuid, p_actor uuid, p_action text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- auth.mfa_failed: kod denemesi sınırı yapanın kimliğiyle sayar (sign-in-throttle.ts), kimliği boşaltılmaz
  select p_org is not null and p_action <> 'auth.mfa_failed'
     and (p_action ~ '^(subscription|organization|platform|design_family|plan)\.'
          or (exists (select 1 from public.profiles p where p.id = p_actor and p.is_super_admin)
              and not exists (select 1 from public.organization_members m where m.organization_id = p_org and m.user_id = p_actor and m.status = 'active')));
$$;
revoke all on function public.audit_is_platform_action(uuid, uuid, text) from public, anon, authenticated, service_role;

create or replace function public.audit_logs_platform_actor()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.audit_is_platform_action(new.organization_id, new.actor_id, new.action) then
    insert into public.audit_platform_actors (audit_id, actor_id, actor_label) values (new.id, new.actor_id, new.actor_label);
    update public.audit_logs set actor_id = null, actor_label = 'KARAYS' where id = new.id;
  end if;
  return null;
end;
$$;
revoke all on function public.audit_logs_platform_actor() from public, anon, authenticated, service_role;
drop trigger if exists zz_audit_logs_platform_actor on public.audit_logs;
create trigger zz_audit_logs_platform_actor after insert on public.audit_logs
  for each row when (new.organization_id is not null and (new.actor_id is not null or new.actor_label is not null))
  execute function public.audit_logs_platform_actor();

-- Var olan satırlar: ad ve kimlik silinmez, yan tabloya taşınır
with tasinan as (
  insert into public.audit_platform_actors (audit_id, actor_id, actor_label)
  select a.id, a.actor_id, a.actor_label from public.audit_logs a
   where a.organization_id is not null and (a.actor_id is not null or a.actor_label is not null)
     and not exists (select 1 from public.audit_platform_actors x where x.audit_id = a.id)
     and public.audit_is_platform_action(a.organization_id, a.actor_id, a.action)
  returning audit_id
)
update public.audit_logs a set actor_id = null, actor_label = 'KARAYS' from tasinan t where a.id = t.audit_id;

notify pgrst, 'reload schema';
-- ---- gövde sonu ---------------------------------------------------------------------

do $kontrol$
begin
  if not coalesce((select count(*) from (values ('platform_set_org_plan_typed(uuid,text,public.subscription_status,timestamp with time zone,text,numeric,date,text)', true, '2508152246942a3a8104805486f989ed'), ('platform_set_trial_end_typed(uuid,timestamptz,text,numeric,date,text)', true, 'ca10e7b8b7de7fe60fb47190e2039508'), ('extension_event_write(uuid,uuid,timestamptz,text,numeric,date,text)', true, 'c2e9837e7a0568804576e6c737ef6442'), ('platform_add_refund(uuid,uuid,numeric,date,text)', true, '0f724955e24856a41844964d793736ba'), ('platform_correct_refund(uuid,integer,boolean,numeric,date,text,text)', true, '4326c58145f67f155704748f83ff17e4'), ('platform_refund_history(uuid)', true, '9ce57abe7614af02e925fb7e926956d2'), ('extension_refunds(uuid)', true, '338a8dc46065b110bba33510096d6a86'), ('office_payments(uuid)', true, 'f6e6a075fd63ab2b6ce9262f01d2751a'), ('subscription_refund_guard()', false, 'abfec8ca29ebf2f77c22e32f1afa5a0a'), ('subscription_refund_check()', true, '09952dda2727225e052f1695acb2a04c'), ('subscription_payment_refund_floor()', true, '38d11a59149d0e29eeb8d8deed79f056'), ('audit_is_platform_action(uuid,uuid,text)', true, 'edbcd90c21a43ea0994596bed607e319'), ('audit_logs_platform_actor()', true, '7a70d56f9725b4391ce637fa98f08c49')) f (imza, tanimlayan, ozet)
                           join pg_proc p on p.oid = to_regprocedure('public.' || f.imza)
                          where p.prosecdef = f.tanimlayan and p.proconfig @> array['search_path=""'] and md5(btrim(regexp_replace(p.prosrc, '\s+', ' ', 'g'))) = f.ozet) = 13
          and (select count(*) from pg_trigger t where t.tgenabled = 'O' and (t.tgrelid, t.tgname::text) in ((to_regclass('public.subscription_extension_refunds'), 'subscription_refund_guard'), (to_regclass('public.subscription_extension_refunds'), 'subscription_refund_check'),
                          (to_regclass('public.subscription_extension_corrections'), 'subscription_payment_refund_floor'), (to_regclass('public.audit_logs'), 'zz_audit_logs_platform_actor'))) = 4, false) then
    raise exception 'KONTROL: fonksiyon gövdesi (04 ile aynı özet) ya da tetikleyici beklenen değil; işlem geri alınıyor';
  end if;
  if not coalesce((select count(*) from (values ('platform_set_org_plan_typed(uuid,text,public.subscription_status,timestamp with time zone,text,numeric,date,text)', true), ('platform_set_trial_end_typed(uuid,timestamptz,text,numeric,date,text)', true), ('extension_event_write(uuid,uuid,timestamptz,text,numeric,date,text)', false), ('platform_add_refund(uuid,uuid,numeric,date,text)', true), ('platform_correct_refund(uuid,integer,boolean,numeric,date,text,text)', true), ('platform_refund_history(uuid)', true), ('extension_refunds(uuid)', true), ('office_payments(uuid)', true), ('subscription_refund_guard()', false), ('subscription_refund_check()', false), ('subscription_payment_refund_floor()', false), ('audit_is_platform_action(uuid,uuid,text)', false), ('audit_logs_platform_actor()', false), ('platform_set_org_plan(uuid,text,public.subscription_status,timestamp with time zone)', false), ('platform_set_trial_end(uuid,timestamptz)', false)) f (imza, acik)
                 where to_regprocedure('public.' || f.imza) is not null and has_function_privilege('authenticated', to_regprocedure('public.' || f.imza), 'execute') = f.acik
                   and not has_function_privilege('anon', to_regprocedure('public.' || f.imza), 'execute') and not has_function_privilege('service_role', to_regprocedure('public.' || f.imza), 'execute')) = 15
                and to_regprocedure('public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)') is not null and not has_function_privilege('authenticated', to_regprocedure('public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)'), 'execute') and not has_function_privilege('anon', to_regprocedure('public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)'), 'execute') and has_function_privilege('service_role', to_regprocedure('public.platform_apply_payment_event(text,text,public.payment_event_kind,timestamptz,text,uuid,timestamptz,numeric,public.currency_code,text)'), 'execute')
          and (select count(*) from pg_class c where c.oid in (to_regclass('public.subscription_extension_refunds'), to_regclass('public.audit_platform_actors')) and c.relrowsecurity) = 2
                and (select count(*) from pg_policies where schemaname = 'public' and tablename in ('subscription_extension_refunds', 'audit_platform_actors')) = 2
                and (select count(*) from pg_policies where schemaname = 'public' and tablename in ('subscription_extension_refunds', 'audit_platform_actors') and cmd = 'SELECT' and roles = '{authenticated}' and qual like '%is_super_admin%') = 2
                and not exists (select 1 from information_schema.role_table_grants where table_schema = 'public' and table_name in ('subscription_extension_refunds', 'audit_platform_actors')
                                  and (grantee in ('anon', 'PUBLIC') or (grantee in ('authenticated', 'service_role') and privilege_type <> 'SELECT')))
          and (select count(*) from pg_policies where schemaname = 'public' and permissive = 'RESTRICTIVE' and cmd = 'SELECT' and roles = '{authenticated}' and qual like '%is_super_admin%' and qual like '%aal2%'
                          and ((tablename = 'subscription_payment_events' and policyname = 'subscription_payment_events_actor_platform_only' and qual like '%created_by IS NULL%')
                            or (tablename = 'audit_logs' and policyname = 'audit_refund_platform_only' and qual like '%subscription.refund_added%' and qual like '%subscription.refund_corrected%'))) = 2, false) then
    raise exception 'KONTROL: yetki ya da okuma kuralı beklenen değil; işlem geri alınıyor';
  end if;
  if (case when to_regprocedure('public.audit_is_platform_action(uuid,uuid,text)') is not null then (select x.n from xmltable('/table/row' passing query_to_xml('select count(*)::text as n from public.audit_logs a where a.organization_id is not null and (a.actor_id is not null or a.actor_label is distinct from ''KARAYS'') and (a.actor_id is not null or a.actor_label is not null) and public.audit_is_platform_action(a.organization_id, a.actor_id, a.action)', false, false, '') columns n text path 'n') x limit 1) else 'fonksiyon yok' end) <> '0' then
    raise exception 'KONTROL: işlem kaydında açık kalan yönetici adı var; işlem geri alınıyor';
  end if;
end
$kontrol$;

commit;
