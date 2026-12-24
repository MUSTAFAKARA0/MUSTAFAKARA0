-- =============================================================================
-- Bildirim ayarı işlem kaydı düzeltmesi (BN)
--
-- BEKLEYEN migration: supabase/migrations/ altında DEĞİL, canlıya kendiliğinden uygulanmaz. Yayına sahibin yazılı onayı ve
-- supabase/ops/notification_audit_fix/ betikleriyle alınır.
--
-- Önce: kayıtlı bildirim ayarında adres ya da "yeni talep" seçimi değişince işlem kaydı fonksiyonu hata veriyor, ayar kaydedilmiyordu
-- (metin, diziye || ile eklenince PostgreSQL onu dizi olarak okumaya çalışır). İlk kayıt çalışıyordu.
-- Şimdi: aynı iki satır array_append kullanır. İşlem kaydına yine yalnız değişen alanın ADI yazılır, adresler yazılmaz.
--
-- Değişmeyenler: tablo, veri, politika, yetki, tetikleyici ve fonksiyonun öteki satırları. Kod sırası serbest. Tekrar çalıştırılabilir.
--
-- GERİ DÖNÜŞ: fonksiyon 20260928000001_stage3_notifications.sql tanımına BİREBİR döndürülür
-- (supabase/ops/notification_audit_fix/05_rollback.sql); ayar değiştirme hatası geri gelir:
--   alter function public.audit_notification_settings() set search_path = '';
-- =============================================================================

create or replace function public.audit_notification_settings()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fields text[] := '{}';
begin
  if tg_op = 'INSERT' then
    v_fields := array['notify_new_lead', 'notify_emails'];
  else
    if new.notify_new_lead is distinct from old.notify_new_lead then v_fields := array_append(v_fields, 'notify_new_lead'); end if;
    if new.emails is distinct from old.emails then v_fields := array_append(v_fields, 'notify_emails'); end if;
  end if;
  if cardinality(v_fields) > 0 then
    perform public.write_audit(new.organization_id, 'settings.updated', 'settings', new.organization_id::text, null,
      jsonb_build_object('fields', to_jsonb(v_fields)));
  end if;
  return null;
end;
$$;
