-- =============================================================================
-- KVKK: anonimleştirilen müşterinin talep kayıp notu — 5/5 GERİ DÖNÜŞ (20270614000001_lead_note_anonymize.sql'i geri alır)
--
-- Tetikleyici ve fonksiyon kaldırılır: anonimleştirme talep kayıp notunu yeniden SİLMEZ ve anonim müşterinin talebine
-- yeni not yazılabilir (açık yeniden oluşur). 03'ün sildiği notlar GERİ GELMEZ (kişisel veri; yedekten de geri yüklenmemeli).
-- =============================================================================
begin;
set local lock_timeout = '3s';
set local statement_timeout = '30s';

drop trigger if exists zz_lead_lost_note_scrub on public.leads;
drop function if exists public.leads_lost_note_scrub();

notify pgrst, 'reload schema';
commit;
