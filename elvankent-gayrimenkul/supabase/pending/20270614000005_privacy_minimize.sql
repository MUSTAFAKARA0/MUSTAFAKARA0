-- =============================================================================
-- KVKK veri azaltma (PM): form olayında IP özeti tutulmaz; denetim kaydında e-posta maskelenir
--
-- (1) KV-IP. Önce: submit_lead, iletişim formu ve randevu isteği olayını property_events'e yazarken session_hash sütununa
--     talebin IP özetini koyuyordu. Bu özet günlük DEĞİŞMEZ (leads.ip_hash ile aynı değer): aynı bağlantıdan gelen formlar
--     süresiz eşleştirilebiliyor, müşteri anonimleştirilse de özet olayda kalıyordu. Site
--     metinleri ve veri envanteri etkileşim kaydı için "günlük değişen özet" diyor.
--     Şimdi: bu iki olay türünde session_hash boş yazılır. Günlük bir özet türetilmedi: tek girdi leads.ip_hash olduğu için
--     talebi gören herkes yeniden hesaplayabilirdi. Görüntülenme, tıklama vb. olaylarda günlük değişen özet aynen kalır.
--     SINIR: olay ile talep aynı işlemde, aynı ilan ve aynı created_at ile yazılır; ikisini de okuyabilen biri zamandan
--     eşleştirmeyi yine yapabilir. Kaldırılan, IP özetiyle eşleştirme ve özetin olayda süresiz kalmasıdır.
--     Hız sınırı etkilenmez: submit_lead leads.ip_hash'e, track_event kendi günlük özetine bakar (IP özetiyle hiç
--     eşleşmez). Analitik etkilenmez: tekil ziyaretçi yalnız 'view' olaylarından sayılır.
-- (2) KV-MASK. Önce: adı olmayan üyenin denetim etiketi (audit_actor_label) ve davet kayıtlarının hedef etiketi tam e-posta
--     adresiydi (730 gün). Şimdi: YENİ kayıtlarda actor_label ve target_label içindeki e-posta a***@ornek.com olur.
--     KAYIP (sahip kabul etmeli): tam adres denetim kaydından bir daha okunamaz. Kimlik her zaman yerini tutmaz: actor_id üye
--     hesabı silinince NULL olur; member_invite.* kayıtlarında target_id kişinin değil DAVETİN kimliğidir (adres yalnız davet
--     satırı durdukça bulunur); member_invite.declined kaydında actor_id hiç yoktur.
--     Biçim sınırı: yalnız "metin@alan.uzantı" maskelenir. Alan adında nokta olmayan (x@y), "%40" ile kodlanmış ya da 200
--     karakterde alan adının ortasından kesilmiş adres maskelenmez; e-posta olmayan "a@b.c" biçimli metin maskelenir.
--
-- Değişmeyenler: submit_lead, track_event, write_audit ve davet fonksiyonlarının gövdeleri; mevcut denetim kayıtları (geçmiş
-- yeniden yazılmaz; 730 gün temizliğiyle düşer); metadata. leads.ip_hash saklama süresi bu dosyanın kapsamında değil.
-- Mevcut form olaylarındaki IP özetleri bir kez silinir; geri getirilemez.
--
-- GERİ DÖNÜŞ:
--   drop trigger if exists property_events_contact_hash_drop on public.property_events;
--   drop function if exists public.property_events_contact_hash_drop();
--   drop trigger if exists audit_logs_email_mask on public.audit_logs;
--   drop function if exists public.audit_logs_email_mask();
-- =============================================================================

create or replace function public.property_events_contact_hash_drop()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Form olayı talebin IP özetini taşıyordu (leads.ip_hash ile aynı, günlük değişmeyen değer)
  new.session_hash := null;
  return new;
end;
$$;
revoke all on function public.property_events_contact_hash_drop() from public, anon, authenticated, service_role;

drop trigger if exists property_events_contact_hash_drop on public.property_events;
create trigger property_events_contact_hash_drop before insert or update on public.property_events
  for each row when (new.event_type in ('contact_form', 'appointment_request') and new.session_hash is not null)
  execute function public.property_events_contact_hash_drop();

-- Mevcut form olaylarındaki IP özetleri (olay, ilan ve zaman kalır; sayılar değişmez)
update public.property_events set session_hash = null
 where event_type in ('contact_form', 'appointment_request') and session_hash is not null;

create or replace function public.audit_logs_email_mask()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- maskEmail (src/lib/format.ts) ile aynı biçim: a***@ornek.com. left(): sütun sınırı 200 (maske metni uzatabilir).
  -- Alan adında nokta aranır: "x@y" gibi e-posta olmayan metin değişmez
  new.actor_label := left(regexp_replace(new.actor_label, '([^[:space:]@])[^[:space:]@]*@(?=[^[:space:]@]+\.[^[:space:]@])', '\1***@', 'g'), 200);
  new.target_label := left(regexp_replace(new.target_label, '([^[:space:]@])[^[:space:]@]*@(?=[^[:space:]@]+\.[^[:space:]@])', '\1***@', 'g'), 200);
  return new;
end;
$$;
revoke all on function public.audit_logs_email_mask() from public, anon, authenticated, service_role;

drop trigger if exists audit_logs_email_mask on public.audit_logs;
create trigger audit_logs_email_mask before insert on public.audit_logs
  for each row when (new.actor_label like '%@%' or new.target_label like '%@%')
  execute function public.audit_logs_email_mask();

notify pgrst, 'reload schema';
