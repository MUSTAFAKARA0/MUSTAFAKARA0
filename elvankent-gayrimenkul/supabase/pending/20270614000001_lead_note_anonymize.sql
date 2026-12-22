-- =============================================================================
-- KVKK: anonimleştirilen müşterinin talebindeki kayıp notu silinir (LN)
--
-- Önce: crm_anonymize_customer (P2-A, customer_management) talebin serbest metnini (message, details, desired_location,
-- ip_hash, user_agent) temizliyordu; P2-B (sales_pipeline) sonradan leads.lost_note sütununu ekledi ("Kaybedildi" notu,
-- en çok 300 karakter, serbest metin: "Mehmet Bey bütçeyi eşine danışacak" gibi kişiyi tanıtabilir). Anonimleştirme bu
-- sütuna dokunmuyordu; ayrıca leads_stage_guard aşama değişmeyen her güncellemede notu eski değerine geri koyduğu için
-- notu düz bir UPDATE ile silmek de mümkün değildi. Anonimleştirilen müşterinin notu talep sayfasında görünmeye devam
-- ediyordu; anonimleştirmeden sonra talep yeniden "Kaybedildi" aşamasına taşınırsa yeni not da yazılabiliyordu.
-- Şimdi: müşterisi anonimleştirilmiş talepte lost_note her güncellemede boşaltılır (leads_stage_guard'dan SONRA çalışan
-- tetikleyici). crm_anonymize_customer ve privacy_reapply_erasures zaten aynı işlemde müşterinin bütün taleplerini
-- güncellediği için not anonimleştirmeyle birlikte silinir; sonradan yeni not yazılamaz. Daha önce anonimleştirilmiş
-- müşterilerin notları bu dosyanın sonunda bir kez silinir (yalnız anonimleştirilmiş müşterinin talepleri).
--
-- Değişmeyenler: kayıp NEDENİ (lost_reason, sabit liste; istatistik için kalır), sonuç, aşama, aşama geçmişi; anonim olmayan
-- müşterilerin notları; crm_anonymize_customer / crm_purge_customer / privacy_reapply_erasures gövdeleri.
-- Silinen not geri getirilemez (KVKK gereği; geri dönüş yalnız kuralı kaldırır).
--
-- GERİ DÖNÜŞ:
--   drop trigger if exists zz_lead_lost_note_scrub on public.leads;
--   drop function if exists public.leads_lost_note_scrub();
-- =============================================================================

create or replace function public.leads_lost_note_scrub()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Tanımlayıcı: danışmanın göremediği müşteri kaydı da (RLS) denetlenir
  if new.lost_note is not null
     and exists (select 1 from public.customers c where c.id = new.customer_id and c.anonymized_at is not null) then
    new.lost_note := null;
  end if;
  return new;
end;
$$;
revoke all on function public.leads_lost_note_scrub() from public, anon, authenticated, service_role;

-- Ad sırası: leads_stage_guard (notu eski değerine geri koyar) ve diğer leads_* korumalarından SONRA çalışır
drop trigger if exists zz_lead_lost_note_scrub on public.leads;
create trigger zz_lead_lost_note_scrub before update on public.leads
  for each row execute function public.leads_lost_note_scrub();

-- Önceden anonimleştirilmiş müşterilerin talep notları (tetikleyici boşaltır; yalnız notu olan satırlar)
update public.leads l set lost_note = null
 where l.lost_note is not null
   and exists (select 1 from public.customers c where c.id = l.customer_id and c.anonymized_at is not null);

notify pgrst, 'reload schema';
