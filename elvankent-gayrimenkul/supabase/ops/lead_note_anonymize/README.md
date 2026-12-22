# KVKK: anonimleştirilen müşterinin talep kayıp notu (LN)

`supabase/pending/20270614000001_lead_note_anonymize.sql` — 22.12.2026 KVKK kod denetimi bulgusu (OP22 D-02).

**Sorun:** `crm_anonymize_customer` (P2-A) talebin serbest metnini temizliyor, ama P2-B'nin sonradan eklediği
`leads.lost_note` ("Kaybedildi" notu, serbest metin, en çok 300 karakter) temizlenmiyordu. `leads_stage_guard`, aşama
değişmeyen her güncellemede notu eski değerine geri koyduğu için notu düz bir güncellemeyle silmek de mümkün değildi.
Anonimleştirilen müşterinin notu talep sayfasında görünmeye devam ediyordu; anonimleştirmeden sonra talep yeniden
"Kaybedildi" aşamasına taşınırsa yeni not da yazılabiliyordu.

**Çözüm:** `leads` üzerinde `leads_stage_guard`'dan sonra çalışan bir BEFORE UPDATE tetikleyicisi
(`zz_lead_lost_note_scrub`): müşterisi anonimleştirilmiş talepte not her güncellemede boşaltılır. `crm_anonymize_customer`
ve `privacy_reapply_erasures` aynı işlemde müşterinin bütün taleplerini güncellediği için not anonimleştirmeyle birlikte
silinir. Daha önce anonimleştirilmiş müşterilerin notları 03'te bir kez silinir.

**Değişmeyenler:** kayıp nedeni (sabit liste; istatistik için kalır), sonuç, aşama, aşama geçmişi; anonim olmayan
müşterilerin notları; anonimleştirme, kalıcı silme ve geri yükleme fonksiyonlarının gövdeleri.

| Adım | Dosya | Not |
|---|---|---|
| Ön kontrol | `01_preflight.sql` | Yalnız okur; 3. satır ön koşul (customer_management + sales_pipeline) |
| Durum kaydı | `02_save_state.sql` | Yalnız okur; 3. satır 03'ün sileceği not sayısı (metin okunmaz) |
| Uygulama | `03_apply.sql` | Tek işlem (~5 KB); bir fonksiyon, bir tetikleyici, anonim müşterilerin notları silinir |
| Son kontrol | `04_postflight.sql` | 1–3. satırlar TAMAM; 2. satır 0 |
| Geri alma | `05_rollback.sql` | Tetikleyici ve fonksiyon kaldırılır (açık yeniden oluşur); silinen notlar geri gelmez |

**Geri alma notu:** Silinen notlar kişisel veridir; KVKK gereği yedekten geri yüklenmemelidir.

**Yedekten geri yükleme sonrası:** Yedek 03'ten önce alınmışsa hem kural hem tek seferlik temizlik kaybolur ve silinmiş notlar
geri gelir. Sıra: geri yükleme → silme defteri (`supabase/ops/customer_management/README.md`) → **01 → 02 → 03 → 04 yeniden** →
`select public.privacy_reapply_erasures();` → 04 satır 2 = 0. `privacy_reapply_erasures()` tek başına yetmez: kural kurulu değilse
notu silmez; kural kuruluyken de yalnız yedekte henüz anonim **olmayan** müşterileri işler. Yedekte zaten anonim görünen müşterinin
notunu yalnız 03'ün tek seferlik temizliği siler. 03 yeniden çalıştırılabilir (kural varsa da zararsızdır).

Testler: `tests/security/lead-note-anonymize.test.mjs` (LN-01…06; LN-06 tek seferlik temizliği eski davranışla oluşturulmuş veride sınar).
