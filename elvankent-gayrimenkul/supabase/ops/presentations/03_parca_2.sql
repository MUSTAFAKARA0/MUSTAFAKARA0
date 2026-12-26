-- P4-1 03 · PARÇA 2/5 — sırayla çalıştırın; her parça kendi içinde tek işlemdir. Hata olursa DURUN ve hatayı iletin.
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

do $sira$ begin
  if to_regprocedure('public.listing_closed_visible(date,timestamp with time zone)') is not null then
    raise exception 'DUR: listing_fields kurulu — bu dosya onun sunum kuralını eski tanıma döndürür; önce listing_fields/05';
  end if;
  if to_regclass('public.collection_rate') is null then raise exception 'DUR: önce PARÇA 1 çalıştırılmalı'; end if; end $sira$;
-- -----------------------------------------------------------------------------
-- (2) Bağlantı tetikleyicisi, eski bağlantıların geçişi ve uyum fonksiyonu: düz anahtar saklanmaz, süresiz bağlantı olmaz
-- -----------------------------------------------------------------------------
-- aa0 / aa1 / aa2 korumalarından SONRA çalışır (ada göre): korumalar istemcinin gönderdiği satırı görür.
-- Oturumsuz çağrı (auth.uid() yok: geçiş, tanımlayıcı fonksiyonlar, service_role) korunan sütunları yazabilir.
create or replace function public.collection_link_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_member boolean := (select auth.uid()) is not null;
begin
  -- Biçim burada denetlenir: tablo kısıtı, token NULL yazıldıktan sonra çalıştığı için zayıf anahtarı yakalayamaz
  if new.token is not null and new.token !~ '^[A-Za-z0-9_-]{32,64}$' then
    raise exception 'invalid_token' using errcode = '22023', hint = 'Sunum bağlantı anahtarı biçimi geçersiz.';
  end if;
  if tg_op = 'INSERT' then
    if new.token is not null then
      new.token_hash := pg_catalog.sha256(pg_catalog.convert_to(new.token, 'UTF8'));
    elsif v_member or new.token_hash is null then
      raise exception 'link_required' using errcode = '23502', hint = 'Sunum bağlantı anahtarı gerekli.';
    end if;
    if v_member then
      new.first_opened_at := null;
      new.appt_requests := 0;
      new.legacy_grace_until := null;
    end if;
    if new.expires_at is null then
      new.expires_at := now() + interval '30 days';
    end if;
    if new.expires_at > now() + interval '180 days 1 hour' then
      raise exception 'invalid_expiry' using errcode = '22023', hint = 'Sunum bağlantısı en fazla 180 gün geçerli olabilir.';
    end if;
  else
    if new.token is not null then
      -- Yeni bağlantı üretimi: eski anahtar aynı ifadede geçersiz olur
      new.token_hash := pg_catalog.sha256(pg_catalog.convert_to(new.token, 'UTF8'));
    elsif v_member then
      new.token_hash := old.token_hash;
    end if;
    if v_member then
      new.first_opened_at := old.first_opened_at;
      new.appt_requests := old.appt_requests;
      new.legacy_grace_until := old.legacy_grace_until;
    end if;
    if new.token is not null then
      -- Yeni anahtar artık eski bağlantı değildir: ek süre sınırı kalkar (yoksa süresi dolan eski seçki bir daha paylaşılamazdı)
      new.legacy_grace_until := null;
    end if;
    if new.expires_at is null then
      new.expires_at := coalesce(old.expires_at, now() + interval '30 days');
    end if;
    if new.expires_at is distinct from old.expires_at and new.expires_at > now() + interval '180 days 1 hour' then
      raise exception 'invalid_expiry' using errcode = '22023', hint = 'Sunum bağlantısı en fazla 180 gün geçerli olabilir.';
    end if;
  end if;
  if new.token_hash is null then
    raise exception 'link_required' using errcode = '23502', hint = 'Sunum bağlantı anahtarı gerekli.';
  end if;
  new.token := null;
  return new;
end;
$$;
revoke all on function public.collection_link_guard() from public, anon, authenticated;
-- Eski bağlantıların geçişi (tetikleyiciden ÖNCE; tek yönlü). Yeniden çalıştırmada satır bulunmaz.
-- BU BLOK BÖLÜNMEZ (fonksiyon → geçiş → tetikleyici → izinler → uyum fonksiyonu arasında boş satır yok): telefon parçalarında
-- hepsi aynı işlemde kalır; arada eski sürüm düz anahtar yazamaz ve bağlantılar bir an bile kapalı kalmaz.
update public.collections
   set token_hash = pg_catalog.sha256(pg_catalog.convert_to(token, 'UTF8')),
       token = null,
       legacy_grace_until = case when expires_at is null then now() + interval '90 days' else legacy_grace_until end,
       expires_at = least(coalesce(expires_at, now() + interval '90 days'), now() + interval '365 days')
 where token is not null;
drop trigger if exists ac_collection_link_guard on public.collections;
create trigger ac_collection_link_guard before insert or update on public.collections
  for each row execute function public.collection_link_guard();
-- Üyeler anahtar özetini okuyamaz: tablo düzeyi SELECT yerine sütun izni (yeni sütun eklenirse buraya da eklenmelidir)
revoke select on public.collections from authenticated;
grant select (id, organization_id, customer_id, title, message, token, expires_at, revoked_at, view_count, last_viewed_at, created_by,
              created_at, updated_at, source, legacy_grace_until, first_opened_at, appt_requests)
  on public.collections to authenticated;
-- Önceki uygulama sürümüyle uyum: ad ve imza aynı; özetle arar, paket / abonelik / süre denetler, SAYAÇ ARTIRMAZ
create or replace function public.get_public_collection(p_token text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_col public.collections;
begin
  if p_token is null or p_token !~ '^[A-Za-z0-9_-]{32,64}$' then
    return jsonb_build_object('status', 'not_found');
  end if;

  select c.* into v_col
    from public.collections c
    join public.organizations o on o.id = c.organization_id and o.status = 'active'
   where c.token_hash = pg_catalog.sha256(pg_catalog.convert_to(p_token, 'UTF8'))
     and c.organization_id in (select public.active_org_ids());

  if v_col.id is null
     or not coalesce((select e.site_open from public.org_entitlement_core(v_col.organization_id) e), false)
     or not exists (select 1 from public.org_feature_set_core(v_col.organization_id) f where f.feature_key = 'crm.collections') then
    return jsonb_build_object('status', 'not_found');
  end if;
  if v_col.revoked_at is not null then
    return jsonb_build_object('status', 'revoked', 'organization_id', v_col.organization_id);
  end if;
  if v_col.expires_at is null or v_col.expires_at < now()
     or (v_col.legacy_grace_until is not null and v_col.legacy_grace_until < now()) then
    return jsonb_build_object('status', 'expired', 'organization_id', v_col.organization_id);
  end if;

  return jsonb_build_object(
    'status', 'ok',
    'organization_id', v_col.organization_id,
    'title', v_col.title,
    'message', v_col.message,
    'created_at', v_col.created_at,
    'expires_at', v_col.expires_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('property_id', i.property_id, 'note', i.note) order by i.sort_order, i.created_at)
        from public.collection_items i
        join public.properties p on p.id = i.property_id and p.organization_id = v_col.organization_id
       where i.collection_id = v_col.id
         and p.status in ('published', 'sold', 'rented') and p.deleted_at is null
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.get_public_collection(text) from public;
grant execute on function public.get_public_collection(text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- (3) Okuma politikaları: sunumu görebilen (P2-A görünürlük, collections politikaları) olayını da görür
-- -----------------------------------------------------------------------------
drop policy if exists collection_events_read on public.collection_events;
create policy collection_events_read on public.collection_events for select to authenticated
  using (organization_id in (select public.user_org_ids('collections.manage'))
         and exists (select 1 from public.collections c where c.id = collection_id));
drop policy if exists collection_feedback_read on public.collection_feedback;
create policy collection_feedback_read on public.collection_feedback for select to authenticated
  using (organization_id in (select public.user_org_ids('collections.manage'))
         and exists (select 1 from public.collections c where c.id = collection_id));
drop policy if exists collection_appointment_requests_read on public.collection_appointment_requests;
create policy collection_appointment_requests_read on public.collection_appointment_requests for select to authenticated
  using (organization_id in (select public.user_org_ids('collections.manage'))
         and exists (select 1 from public.collections c where c.id = collection_id));
-- visitor_key ve contact_key üyelere kapalı; collection_rate istemciye tümüyle kapalı
grant select (id, organization_id, collection_id, property_id, kind, event_day, created_at) on public.collection_events to authenticated;
grant select on public.collection_feedback to authenticated;
grant select (id, organization_id, collection_id, property_id, lead_id, event_day, created_at)
  on public.collection_appointment_requests to authenticated;

-- Bildirim okuma: önceki kurallar aynen + sunum bildirimi yalnız seçki yönetebilen üyeye
drop policy if exists notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated
  using (
    user_id = (select auth.uid())
    and organization_id in (select public.member_org_ids())
    and (kind not like 'task\_%' or organization_id in (select public.crm_task_org_ids(false)))
    and (kind <> 'match_new' or organization_id in (select public.crm_match_org_ids(false)))
    and (kind not like 'collection\_%' or organization_id in (select public.user_org_ids('collections.manage')))
  );


commit;
select 'PARÇA 2/5 TAMAM' as durum;
