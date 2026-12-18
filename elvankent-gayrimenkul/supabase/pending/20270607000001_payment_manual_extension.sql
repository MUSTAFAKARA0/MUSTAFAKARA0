-- =============================================================================
-- P6-2 · Elle dönem uzatma (PX): platform_extend_subscription(org, period_end, note)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/payment_extension/ betikleriyle alınır. PP'ye (20270531000001_payment_provider.sql) dayanır: olay
-- platform_apply_payment_event() üzerinden uygulanır (aynı tekillik, aynı kurum kilidi, aynı durum kuralları).
--
-- Neden ayrı dosya: PP (P6-1) henüz birleşmedi ve incelemesi/provası o dosyanın gövde özetine bağlı. Uzatma ayrı dosyada
-- olunca PP'nin gövdesi ve 04 özeti değişmez; uzatma tek başına geri alınabilir (veri kaldırmaz) ve PP'den önce geri alınır.
--
-- Havale / EFT modelinin konsoldaki karşılığı. GERÇEK TAHSİLAT YOKTUR; tutar alınmaz, sağlayıcıya bağlanılmaz.
--   * Yalnız aal2 oturumlu süper yönetici (is_super_admin() VE session_aal() = 'aal2'; MFA zorunluluğu kapalı olsa bile aal1
--     REDDEDİLİR). service_role, SQL Editor (postgres) ve kiracı kullanıcıları çağıramaz.
--   * Olay kimliğini SUNUCU üretir ('manual-ext-' || rastgele uuid); istemci olay kimliği veremez (tekrar oynatma yok).
--   * Yalnız ileri tarih: dönem sonu şimdiden ve mevcut dönem sonundan sonra, en çok 400 gün ileride. Süresi bitmiş /
--     iptal edilmiş abonelik uzatılmaz (plan atamasıyla yenilenir). Süresiz aktif abonelik (dönem sonu yok) bu yolla dönem
--     sonu kazanır. Deneme ve ödeme gecikmesi 'active' olur. Uygulama 'applied' dönmezse işlem bütünüyle geri alınır.
--   * Askıdaki / kapalı ofis (organizations.status <> 'active') uzatılmaz (sahip kararı). Sıra: yetki → not_found → dönem sonu /
--     not doğrulaması → kurum kilidi → ofis durumu (satır 'for share' ile; eşzamanlı askıya alma kaçmaz) → abonelik. Ret KALICI denetime yazılır ('subscription.extension_rejected': reason, org_status, istenen dönem sonu, notun
--     varlığı; not metni yok) ve HATA FIRLATILMADAN {"result": "org_not_active", "org_status": ...} döner: raise aynı
--     işlemdeki denetim satırını da geri alırdı (otonom işlem / dblink kullanılmaz). Bu yolda denetim dışında hiçbir satır
--     yazılmaz (abonelik, ödeme olayı, not, ofis değişmez). Önce ofis etkinleştirilir. Yetkisiz çağrı (42501) önce reddedilir
--     ve denetim yazmaz.
--   * Denetim: audit_logs 'subscription.extended' — olay kimliği, eski/yeni dönem sonu, eski/yeni durum (status_from/_to; yeni
--     durum uzatmadan sonra tablodan okunur), iptal kaydı önce/sonra (cancelled_at_from/_to: geçmiş tarihli iptal kaydı PP
--     kuralıyla uzatmada kalkar, silinmeden önceki değer burada kalır) ve notun varlığı. Dönüşte 'status' = uzatma sonrası
--     gerçek durum (ileri tarihli başarısız ödeme varsa 'applied' olsa da past_due kalabilir).
--     Not METNİ denetim kaydına yazılmaz; varsa yalnız süper yöneticinin gördüğü KARAYS notlarına (platform_org_notes) eklenir.
--     Notta denetim karakteri, yön denetim karakteri (U+202A–202E, U+2066–2069) (B-3) ve görünmez karakterler (U+0080–009F,
--     U+00AD, U+061C, U+115F, U+1160, U+180E, U+200B–200F, U+2028, U+2029, U+2060–2064, U+206A–206F, U+3164, U+FE00–FE0F,
--     U+FEFF, U+FFF9–FFFB, U+E0000–E007F) reddedilir; satır sonu ve sekme kabul edilir.
--
-- DEĞİŞMEYENLER: platform_apply_payment_event, platform_record_payment_event, platform_set_org_plan, ödeme olayı okuma kuralı,
-- accept_online_payments, enforce_subscription_limits, enforce_feature_matrix, enforce_subscription_policy. Mevcut veri
-- güncellenmez (yalnız fonksiyon eklenir).
--
-- Tekrar çalıştırılabilir.
--
-- GERİ DÖNÜŞ: (05_rollback.sql; veri kaldırmaz: yazılmış elle olaylar, notlar ve denetim kayıtları kalır. PP'den ÖNCE geri alınır)
--   drop function if exists public.platform_extend_subscription(uuid, timestamptz, text);
-- =============================================================================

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
