-- =============================================================================
-- Elle dönem uzatmanın türü, ödeme bilgisi ve düzeltmesi (UT)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/extension_type/ betikleriyle alınır. PX'e (20270607000001_payment_manual_extension.sql) dayanır.
--
-- Sorun: elle uzatma "başarılı ödeme" satırını tutarsız yazar; aynı satır ücretsiz uzatma da olabilir, havale de.
--
--   * subscription_payment_events: extension_type ('free' ücretsiz / 'bank_transfer' havaleyle ödendi), paid_on (ödeme günü),
--     document_no (isteğe bağlı dekont / fatura numarası). Havalede KDV dahil tutar (amount, TRY) ve ödeme günü ZORUNLU; ücretsizde
--     hiçbiri olamaz. Eski satırlar boş kalır; tür TAHMİN EDİLMEZ.
--   * platform_extend_subscription_typed(...): tür zorunlu. Uzatmayı PX fonksiyonu yapar (yetki, tarih, askıdaki ofis, kilit ve
--     denetim kuralları aynen); ödeme bilgisi aynı işlemde satıra yazılır. Yazılamazsa uzatma da geri alınır.
--   * PX fonksiyonunun oturumla çağrılması kapatılır: türsüz yeni uzatma yapılamaz.
--   * subscription_extension_corrections: yanlış kayıt silinmez ve değişmez; düzeltme sıra numaralı AYRI satırdır (yeni değerler, neden,
--     kim, ne zaman). Geçerli değer son düzeltmedir. platform_correct_extension(...) dönemi uzatmaz; ekranda görülen son sıra
--     değişmişse 'correction_conflict' döner.
--   * Türü yazılı uzatma satırı ve düzeltmeler değiştirilemez ve silinemez (sunucu anahtarı dâhil). Yalnız ofis silme betikleri, silinen
--     ofisin kimliğini işlem içinde karays.ofis_silme ayarına yazarak silebilir. Hesap ya da abonelik silinince bağ boşalabilir.
--   * Yetki: yazma ve düzeltme geçmişi yalnız iki adımlı doğrulanmış süper yönetici. Ofis sahibi geçerli türü, tutarı, ödeme gününü ve
--     dönem sonunu yalnız extension_payments() ile okur; düzeltildiğini, eski değeri, belge numarasını, nedeni ve yazanı okuyamaz.
--     Bunun için iki sınırlayıcı (restrictive) okuma kuralı eklenir: türü yazılı ödeme satırı ve bu paketin iki işlem kaydı
--     (subscription.extension_type, subscription.extension_corrected) ofis üyesine kapalıdır. Uzatmanın kendisi (PX'in
--     subscription.extended kaydı: yeni dönem sonu ve uzatan) ofisin işlem kaydında eskisi gibi görünür.
--   * IBAN'a ya da kart numarasına benzeyen belge numarası, not ve neden reddedilir; gönderenin adı için alan yoktur.
--
-- Tekrar çalıştırılabilir. PX'in 03'ü sonradan yeniden çalıştırılırsa bu dosya da yeniden çalıştırılır (PX yetkiyi geri açar).
--
-- GERİ DÖNÜŞ: (05_rollback.sql; türü yazılı uzatma ya da düzeltme varsa DURUR)
--   drop policy if exists audit_extension_platform_only on public.audit_logs;
--   drop policy if exists subscription_payment_events_typed_platform_only on public.subscription_payment_events;
--   drop trigger if exists subscription_extension_guard on public.subscription_payment_events;
--   drop table if exists public.subscription_extension_corrections;
--   drop function if exists public.platform_correct_extension(uuid, integer, text, numeric, date, text, text);
--   drop function if exists public.platform_extension_history(uuid);
--   drop function if exists public.extension_payments(uuid);
--   drop function if exists public.platform_extend_subscription_typed(uuid, timestamptz, text, numeric, date, text, text);
--   drop function if exists public.extension_payment_check(text, numeric, date, text);
--   drop function if exists public.extension_text_problem(text);
--   drop function if exists public.subscription_extension_guard();
--   grant execute on function public.platform_extend_subscription(uuid, timestamptz, text) to authenticated;
--   alter table public.subscription_payment_events drop constraint if exists subscription_payment_events_extension_type_check;
--   alter table public.subscription_payment_events drop column if exists document_no;
--   alter table public.subscription_payment_events drop column if exists paid_on;
--   alter table public.subscription_payment_events drop column if exists extension_type;
-- =============================================================================

alter table public.subscription_payment_events
  add column if not exists extension_type text,
  add column if not exists paid_on date,
  add column if not exists document_no text;

comment on column public.subscription_payment_events.extension_type is
  'Elle dönem uzatmanın türü: free (ücretsiz, ödeme sayılmaz) / bank_transfer (havaleyle ödendi). Boş: elle uzatma değil ya da türü seçilmemiş eski satır.';
comment on column public.subscription_payment_events.paid_on is 'Havalenin günü (elle uzatmada; occurred_at konsola giriş anıdır).';
comment on column public.subscription_payment_events.document_no is 'Dekont ya da fatura numarası (isteğe bağlı; kişisel bilgi yazılmaz).';

alter table public.subscription_payment_events drop constraint if exists subscription_payment_events_extension_type_check;
alter table public.subscription_payment_events add constraint subscription_payment_events_extension_type_check
  check ((extension_type is null and paid_on is null and document_no is null)
      or (extension_type is not null and provider = 'manual' and status = 'succeeded' and extension_type in ('free', 'bank_transfer')
           and case when extension_type = 'free' then amount is null and currency is null and paid_on is null and document_no is null
                    else amount is not null and amount > 0 and amount <= 1000000 and currency is not null and currency = 'TRY'
                         and paid_on is not null and paid_on >= date '2020-01-01'
                         and (document_no is null or document_no ~ '^[0-9A-Za-zÇĞİÖŞÜçğıöşü./-]{1,40}$') end));

create table if not exists public.subscription_extension_corrections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  event_id uuid not null references public.subscription_payment_events (id) on delete cascade,
  seq integer not null check (seq >= 1),
  extension_type text not null,
  amount numeric(12, 2),
  currency public.currency_code,
  paid_on date,
  document_no text,
  -- Neden yalnız ofis silindikten sonra saklanan satırda boştur (serbest metin saklanmaz)
  reason text check (reason is null or char_length(reason) between 3 and 200),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint subscription_extension_corrections_event_seq_key unique (event_id, seq),
  constraint subscription_extension_corrections_values_check check (extension_type in ('free', 'bank_transfer')
           and case when extension_type = 'free' then amount is null and currency is null and paid_on is null and document_no is null
                    else amount is not null and amount > 0 and amount <= 1000000 and currency is not null and currency = 'TRY'
                         and paid_on is not null and paid_on >= date '2020-01-01'
                         and (document_no is null or document_no ~ '^[0-9A-Za-zÇĞİÖŞÜçğıöşü./-]{1,40}$') end)
);
comment on table public.subscription_extension_corrections is
  'Elle uzatma kaydının düzeltmeleri. seq = 1, 2, …; her satır bir öncekini (seq = 1 özgün kaydı) düzeltir. Değişmez, silinmez.';
create index if not exists subscription_extension_corrections_org_idx on public.subscription_extension_corrections (organization_id);
create index if not exists subscription_extension_corrections_created_by_idx on public.subscription_extension_corrections (created_by);

alter table public.subscription_extension_corrections enable row level security;
revoke all on public.subscription_extension_corrections from public, anon, authenticated, service_role;
grant select on public.subscription_extension_corrections to authenticated, service_role;
drop policy if exists subscription_extension_corrections_read on public.subscription_extension_corrections;
create policy subscription_extension_corrections_read on public.subscription_extension_corrections
  for select to authenticated
  using ((select public.is_super_admin()) and (select public.session_aal()) = 'aal2');

-- Türü yazılı satır özgün (düzeltilmiş olabilecek) değeri, belge numarasını ve yazanı taşır: ofis geçerli değeri extension_payments() ile okur
drop policy if exists subscription_payment_events_typed_platform_only on public.subscription_payment_events;
create policy subscription_payment_events_typed_platform_only on public.subscription_payment_events
  as restrictive for select to authenticated
  using (extension_type is null or ((select public.is_super_admin()) and (select public.session_aal()) = 'aal2'));

-- audit_org_read ofis sahibine ve yöneticisine ofisin bütün işlem kaydını açar; tür ve düzeltme platformun iç kaydıdır
drop policy if exists audit_extension_platform_only on public.audit_logs;
create policy audit_extension_platform_only on public.audit_logs
  as restrictive for select to authenticated
  using (action not in ('subscription.extension_type', 'subscription.extension_corrected')
         or ((select public.is_super_admin()) and (select public.session_aal()) = 'aal2'));

create or replace function public.subscription_extension_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_old jsonb := to_jsonb(old);
  v_new jsonb;
begin
  if v_old ->> 'extension_type' is null then
    if tg_op = 'DELETE' then return old; end if;
    return new;
  end if;
  if tg_op = 'DELETE' then
    if current_setting('karays.ofis_silme', true) = v_old ->> 'organization_id' then return old; end if;
  else
    -- Yalnız silinen hesabın ya da aboneliğin bağı boşalabilir
    v_new := to_jsonb(new);
    if v_new - array['created_by', 'subscription_id'] = v_old - array['created_by', 'subscription_id']
       and (v_new ->> 'created_by' is null or v_new ->> 'created_by' = v_old ->> 'created_by')
       and (v_new ->> 'subscription_id' is null or v_new ->> 'subscription_id' = v_old ->> 'subscription_id') then
      return new;
    end if;
  end if;
  raise exception 'extension_record_immutable' using errcode = 'P0001',
    hint = 'Elle uzatma kaydı ve düzeltmeleri değiştirilemez, silinemez; yanlış kayıt için düzeltme eklenir.';
end;
$$;
revoke all on function public.subscription_extension_guard() from public, anon, authenticated, service_role;

drop trigger if exists subscription_extension_guard on public.subscription_payment_events;
create trigger subscription_extension_guard before update or delete on public.subscription_payment_events
  for each row execute function public.subscription_extension_guard();
drop trigger if exists subscription_extension_guard on public.subscription_extension_corrections;
create trigger subscription_extension_guard before update or delete on public.subscription_extension_corrections
  for each row execute function public.subscription_extension_guard();

-- 'iban' (TR + 24 rakam ya da bitişik 24 rakam) / 'card' (13-19 rakam, Luhn) / null. İstemci karşılığı: accountNumberIn()
create or replace function public.extension_text_problem(p_text text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_run text;
  v_sum integer;
  v_digit integer;
begin
  if p_text ~* 'TR[ .-]*([0-9][ .-]*){24}' or p_text ~ '[0-9]{24}' then
    return 'iban';
  end if;
  for v_run in select regexp_replace(m[1], '[ -]', '', 'g') from regexp_matches(p_text, '([0-9](?:[ -]?[0-9]){12,18})', 'g') m loop
    v_sum := 0;
    for i in 1 .. length(v_run) loop
      v_digit := substr(v_run, length(v_run) - i + 1, 1)::integer;
      if i % 2 = 0 then
        v_digit := v_digit * 2;
        if v_digit > 9 then v_digit := v_digit - 9; end if;
      end if;
      v_sum := v_sum + v_digit;
    end loop;
    if v_sum % 10 = 0 then
      return 'card';
    end if;
  end loop;
  return null;
end;
$$;
revoke all on function public.extension_text_problem(text) from public, anon, authenticated, service_role;

-- Uzatma ve düzeltmenin ortak denetimi; belge numarasını kırpılmış döndürür (boş: null)
create or replace function public.extension_payment_check(p_type text, p_amount numeric, p_paid_on date, p_document_no text)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_no text := nullif(btrim(coalesce(p_document_no, '')), '');
  v_bare text := regexp_replace(coalesce(p_document_no, ''), '[^0-9A-Za-z]', '', 'g');
  v_problem text;
begin
  if p_type is null or p_type not in ('free', 'bank_transfer') then
    raise exception 'extension_type_required' using errcode = '22023',
      hint = 'Uzatmanın ücretsiz mi, havaleyle mi ödendiği seçilmelidir.';
  end if;
  if p_type = 'free' then
    if p_amount is not null or p_paid_on is not null or v_no is not null then
      raise exception 'free_with_payment' using errcode = '22023', hint = 'Ücretsiz uzatmada tutar, ödeme tarihi ve belge numarası olmaz.';
    end if;
    return null;
  end if;
  if p_amount is null then
    raise exception 'amount_required' using errcode = '22023', hint = 'KDV dahil toplam tutar zorunludur.';
  end if;
  if p_amount <= 0 or p_amount > 1000000 or p_amount <> round(p_amount, 2) then
    raise exception 'invalid_amount' using errcode = '22023', hint = 'Tutar 0,01 ile 1.000.000,00 TL arasında, en çok iki kuruş haneli olmalıdır.';
  end if;
  if p_paid_on is null then
    raise exception 'paid_on_required' using errcode = '22023', hint = 'Ödeme tarihi zorunludur.';
  end if;
  if p_paid_on > (now() at time zone 'Europe/Istanbul')::date or p_paid_on < date '2020-01-01' then
    raise exception 'invalid_paid_on' using errcode = '22023', hint = 'Ödeme tarihi 2020 ile bugün (Türkiye) arasında olmalıdır.';
  end if;
  if v_no is not null then
    v_problem := public.extension_text_problem(v_bare);
    -- e-Fatura / e-Arşiv numarası (3 karakterlik seri + yıl + 9 hane) kart numarası sayılmaz
    if v_problem = 'card' and v_bare ~ '^[0-9A-Z]{3}20[0-9]{11}$' and v_bare ~ '[A-Z]' then
      v_problem := null;
    end if;
    if v_problem is not null then
      raise exception 'document_no_personal' using errcode = '22023', detail = v_problem,
        hint = 'Bu alana IBAN ya da kart numarası yazılmaz; dekont ya da fatura numarasını yazın.';
    end if;
    if v_no !~ '^[0-9A-Za-zÇĞİÖŞÜçğıöşü./-]{1,40}$' then
      raise exception 'invalid_document_no' using errcode = '22023', hint = 'Belge numarası en çok 40 karakter; harf, rakam ve - / . içerebilir.';
    end if;
  end if;
  return v_no;
end;
$$;
revoke all on function public.extension_payment_check(text, numeric, date, text) from public, anon, authenticated, service_role;

create or replace function public.platform_extend_subscription_typed(
  p_org uuid,
  p_period_end timestamptz,
  p_type text,
  p_amount numeric default null,
  p_paid_on date default null,
  p_document_no text default null,
  p_note text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_no text;
  v_result jsonb;
  v_rows integer;
begin
  if not (coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2') then
    raise exception 'forbidden' using errcode = '42501',
      hint = 'Dönem uzatma yalnız iki adımlı doğrulanmış platform yöneticisine açıktır.';
  end if;
  v_no := public.extension_payment_check(p_type, p_amount, p_paid_on, p_document_no);
  if public.extension_text_problem(coalesce(p_note, '')) is not null then
    raise exception 'note_personal' using errcode = '22023', hint = 'Nota IBAN ya da kart numarası yazılmaz.';
  end if;
  v_result := public.platform_extend_subscription(p_org, p_period_end, p_note);
  -- Askıdaki ofis: ret PX tarafından denetime yazıldı, satır yok
  if v_result ->> 'result' is distinct from 'applied' then
    return v_result;
  end if;
  update public.subscription_payment_events
     set extension_type = p_type, amount = p_amount, currency = case when p_type = 'bank_transfer' then 'TRY'::public.currency_code end,
         paid_on = p_paid_on, document_no = v_no
   where organization_id = p_org and provider = 'manual' and provider_event_id = v_result ->> 'event_id' and extension_type is null;
  get diagnostics v_rows = row_count;
  if v_rows <> 1 then
    raise exception 'extension_not_applied' using errcode = 'P0001', hint = 'Uzatmanın ödeme bilgisi yazılamadı; hiçbir kayıt yazılmadı.';
  end if;
  -- Tutar, tarih ve belge numarası işlem kaydına yazılmaz (kayıt satırdadır)
  perform public.write_audit(p_org, 'subscription.extension_type', 'subscription', null, null,
    jsonb_build_object('event_id', v_result ->> 'event_id', 'extension_type', p_type));
  return v_result || jsonb_build_object('extension_type', p_type);
end;
$$;

-- p_expected_seq: ekranda görülen son düzeltmenin sırası (düzeltme yoksa 0). Arada başka düzeltme eklendiyse çakışma döner.
create or replace function public.platform_correct_extension(
  p_event uuid,
  p_expected_seq integer,
  p_type text,
  p_amount numeric,
  p_paid_on date,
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
  v_event record;
  v_last record;
  v_no text;
begin
  if not (coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2') then
    raise exception 'forbidden' using errcode = '42501',
      hint = 'Düzeltme yalnız iki adımlı doğrulanmış platform yöneticisine açıktır.';
  end if;
  v_no := public.extension_payment_check(p_type, p_amount, p_paid_on, p_document_no);
  if v_reason is null or char_length(v_reason) not between 3 and 200 or v_reason ~ '[\x01-\x1f\x7f]'
     or v_reason ~ '[\u0080-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b-\u200f\u2028-\u202e\u2060-\u206f\u3164\ufe00-\ufe0f\ufeff\ufff9-\ufffb\U000e0000-\U000e007f]' then
    raise exception 'invalid_reason' using errcode = '22023', hint = 'Düzeltmenin nedeni 3-200 karakter, tek satır olmalıdır.';
  end if;
  if public.extension_text_problem(v_reason) is not null then
    raise exception 'reason_personal' using errcode = '22023', hint = 'Nedene IBAN ya da kart numarası yazılmaz.';
  end if;

  select e.id, e.organization_id, e.provider_event_id, e.extension_type, e.amount, e.paid_on, e.document_no into v_event
    from public.subscription_payment_events e where e.id = p_event;
  -- Türü seçilmemiş eski satır ve ofis silindikten sonra saklanan kayıt düzeltilmez
  if v_event.id is null or v_event.extension_type is null or not starts_with(v_event.provider_event_id, 'manual-ext-') then
    raise exception 'not_correctable' using errcode = 'P0001', hint = 'Yalnız türü yazılı elle uzatma kaydı düzeltilebilir.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('payment:' || v_event.organization_id::text, 0));
  select k.* into v_last
    from (select 0 as seq, v_event.extension_type, v_event.amount, v_event.paid_on, v_event.document_no
          union all
          select c.seq, c.extension_type, c.amount, c.paid_on, c.document_no from public.subscription_extension_corrections c where c.event_id = p_event) k
   order by k.seq desc limit 1;
  if p_expected_seq is distinct from v_last.seq then
    raise exception 'correction_conflict' using errcode = 'P0001', hint = 'Bu kayıt siz bakarken düzeltildi; sayfayı yenileyin.';
  end if;
  if (p_type, p_amount, p_paid_on, v_no) is not distinct from (v_last.extension_type, v_last.amount, v_last.paid_on, v_last.document_no) then
    raise exception 'correction_unchanged' using errcode = '22023', hint = 'Yeni değerler geçerli kayıtla aynı.';
  end if;

  insert into public.subscription_extension_corrections (organization_id, event_id, seq, extension_type, amount, currency, paid_on, document_no, reason, created_by)
  values (v_event.organization_id, p_event, v_last.seq + 1, p_type, p_amount, case when p_type = 'bank_transfer' then 'TRY'::public.currency_code end,
          p_paid_on, v_no, v_reason, (select auth.uid()));
  perform public.write_audit(v_event.organization_id, 'subscription.extension_corrected', 'subscription', null, null,
    jsonb_build_object('event_id', v_event.provider_event_id, 'seq', v_last.seq + 1, 'extension_type', p_type));
  return jsonb_build_object('result', 'corrected', 'seq', v_last.seq + 1);
end;
$$;

-- Uzatmaların GEÇERLİ değerleri (son düzeltme, yoksa özgün kayıt). Süper yönetici hepsini, ofis sahibi yalnız kendi ofisini okur.
-- corrections (düzeltme sayısı) yalnız süper yöneticiye döner; ofis sahibinde null'dır.
create or replace function public.extension_payments(p_org uuid default null)
returns table (id uuid, organization_id uuid, created_at timestamptz, occurred_at timestamptz, period_end timestamptz, extension_type text, amount numeric, currency public.currency_code, paid_on date, corrections integer)
language sql
stable
security definer
set search_path = ''
as $$
  select e.id, e.organization_id, e.created_at, e.occurred_at, e.period_end,
         case when c.seq is null then e.extension_type else c.extension_type end,
         case when c.seq is null then e.amount else c.amount end,
         case when c.seq is null then e.currency else c.currency end,
         case when c.seq is null then e.paid_on else c.paid_on end,
         case when coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2' then coalesce(c.seq, 0) end
    from public.subscription_payment_events e
    left join lateral (select x.* from public.subscription_extension_corrections x where x.event_id = e.id order by x.seq desc limit 1) c on true
   where e.extension_type is not null and (p_org is null or e.organization_id = p_org)
     and ((coalesce((select public.is_super_admin()), false) and (select public.session_aal()) = 'aal2')
          or e.organization_id in (select public.user_org_ids('billing.manage')));
$$;

-- Bir ofisin uzatma kayıtları ve düzeltme zinciri (seq 0: özgün kayıt), kim ve ne zaman yazdığıyla
create or replace function public.platform_extension_history(p_org uuid)
returns table (event_id uuid, seq integer, extension_type text, amount numeric, currency public.currency_code, paid_on date, document_no text,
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
    select k.event_id, k.seq, k.extension_type, k.amount, k.currency, k.paid_on, k.document_no, k.reason, k.created_at,
           coalesce(nullif(btrim(p.full_name), ''), u.email::text)
      from (select e.id as event_id, 0 as seq, e.extension_type, e.amount, e.currency, e.paid_on, e.document_no, null::text as reason, e.created_at, e.created_by
              from public.subscription_payment_events e where e.organization_id = p_org and e.extension_type is not null
            union all
            select c.event_id, c.seq, c.extension_type, c.amount, c.currency, c.paid_on, c.document_no, c.reason, c.created_at, c.created_by
              from public.subscription_extension_corrections c where c.organization_id = p_org) k
      left join auth.users u on u.id = k.created_by
      left join public.profiles p on p.id = k.created_by
     order by k.event_id, k.seq;
end;
$$;

revoke all on function public.platform_extend_subscription_typed(uuid, timestamptz, text, numeric, date, text, text) from public, anon, authenticated, service_role;
grant execute on function public.platform_extend_subscription_typed(uuid, timestamptz, text, numeric, date, text, text) to authenticated;
revoke all on function public.platform_correct_extension(uuid, integer, text, numeric, date, text, text) from public, anon, authenticated, service_role;
grant execute on function public.platform_correct_extension(uuid, integer, text, numeric, date, text, text) to authenticated;
revoke all on function public.extension_payments(uuid) from public, anon, authenticated, service_role;
grant execute on function public.extension_payments(uuid) to authenticated;
revoke all on function public.platform_extension_history(uuid) from public, anon, authenticated, service_role;
grant execute on function public.platform_extension_history(uuid) to authenticated;
revoke execute on function public.platform_extend_subscription(uuid, timestamptz, text) from authenticated;

notify pgrst, 'reload schema';
