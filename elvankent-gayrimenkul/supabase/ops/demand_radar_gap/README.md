# Talep Radar boşluk (P5-3, DRG)

Kaynak: `supabase/pending/20270517000001_demand_radar_gap.sql`. Sahip: "P5 kodlamasına başla" (16.12.2026); plan P5-3 (M-14a/b/c, M-15), OD-2 (boşluk
ayrıca `match.core`), OD-16 (±%10 yakın eşleşme hariç). **Canlıya uygulama ayrı yazılı onaya tabidir.** Ön koşul: demand_radar
(P5-1) ve KARAYS Match (match_core P3-1 + match_events P3-2).

## Ne değişir

- Tek OKUMA fonksiyonu: `crm_radar_gap(org, filters)` — etkin müşteri ve hiçbir ilanla tam eşleşmeyen müşteri (M-14a), bölgede
  karşılanmamış müşteri ve nedeni ("Portföyde ilan yok" / "İlan var, kriterlere uyan yok"; M-14b/c), en çok tam eşleşen müşteriye
  sahip ilk 50 yayındaki ilan (M-15).
- **SECURITY INVOKER**, stable, boş search_path: satırlar çağıranın RLS'inden geçer. Kapılar: `_crm_radar_gate` (Talep Radar) ve
  `_crm_match_gate` (KARAYS Match). Match kuralı tekrarlanmaz: `_crm_match_pairs` çağrılır, yalnız `kind = 'exact'` sayılır.
- **Arşiv kuralı (DR'den gelir):** küme `_crm_radar_active` ile kurulduğu için arşivlenmiş müşterinin (`customers.archived_at is not null`)
  kriterleri etkin, karşılanmamış ve ilan müşteri sayılarına girmez; k = 5 arşivli hariç sayıyla hesaplanır. Bu fonksiyonun gövdesi değişmedi
  (gövde özeti aynı); kural DR'nin güncel sürümünü (03) gerektirir. Maliyet tahmini (aday çift sayısı) arşivli kriterleri de içerebilir:
  yalnız yol seçimini etkiler, sonucu değil.
- **Yeni tablo, indeks, politika, paket anahtarı YOK; veri değişmez.** Kişisel veri yok; k = 5 (bölüntülerde ikincil bastırma).
- Ölçek: aday çift (görünür etkin kriter × yayındaki ilan) ≤ 1,5 M ise (ofisin tamamını görmeyen danışman — own / own_pool — için ≤ 0,8 M; ön süzme tahmini de 1,2 ile ağırlıklandırılır) tek toplu Match çağrısı; değilse seçili bölgeye uyabilecek
  kriterler için kriter başına çağrı (en çok kriter × (ilan + 6.000) ≤ 1 M); o da aşılırsa `too_broad` (ekran: "bir ilçe seçin ya da
  Kendi müşterilerim"). Yerel ölçüm P5-3 raporunda.

## Sıra

| Adım | Dosya | Ne yapar | Beklenen |
|---|---|---|---|
| 1 | `01_preflight.sql` | Yalnız okur | Hiçbir satırda **DUR** yok |
| 2 | `02_save_state.sql` | Yalnız okur; geri dönüş referansı | Çıktıyı saklayın |
| 3 | `03_apply.sql` | Tek işlem; kendi kontrolünü yapar (invoker, stable, yetkiler, gövde özeti), tutmazsa geri alır | crm_radar_gap_var = true; paket_satiri = 02 |
| 3 (telefon) | `03_parca_1.sql`, `03_parca_2.sql` | Aynı gövde: PARÇA 1 koruma + fonksiyon, PARÇA 2 bütünlük kontrolü | PARÇA 2'de crm_radar_gap_var = true |
| 4 | `04_postflight.sql` | Yalnız okur | 1–4 **TAMAM**; 5–7 = 02 |
| — | `05_rollback.sql` | Geri dönüş (gerekirse) | Fonksiyonu siler, kalmadığını denetler; veri yok, DURMAZ |

Geri dönüş sırası: demand_radar (P5-1) ya da match_core / match_events geri alınacaksa **önce bu runbook'un 05'i** çalıştırılır
(demand_radar/05, match_core/05 ve match_events/05 crm_radar_gap varken DURUR).

## Kilit ve performans

Fonksiyon oluşturma tablo kilidi almaz. Fonksiyon yalnız "Karşılanmamış talep" ya da "En çok aranan ilanlar" bölümü açıldığında,
sekmenin geri kalanından ayrı çalışır; hatası yalnız o bölümü etkiler.

## Kayıt

`supabase/ops/canli_sema_tespiti.sql` satırı: bu dosya **67** numaralı (demand_radar 66; 64 privilege_cleanup ve
65 member_invites ana dalda). KT-02 numaraların ardışık olmasını ister; bu PR'dan önce yeni bir bekleyen migration birleşirse
DR ve DRG numaraları onun ardına kaydırılır.
