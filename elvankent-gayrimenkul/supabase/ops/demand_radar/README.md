# Talep Radar (P5-1, DR)

Kaynak: `supabase/pending/20270510000001_demand_radar.sql`. Sahip: "P5 kodlamasına başla" (16.12.2026); açık kararlarda plan varsayılanları
(OD-1…OD-16, sabah raporunda onaya sunulur). **Canlıya uygulama ayrı yazılı onaya tabidir.** Ön koşul: search_criteria (P2-D) ve
crm_analytics (P2-E: `_crm_an_window`).

## Ne değişir

- Yalnız OKUMA fonksiyonları: `crm_radar` (anlık bölgesel talep, arz, profil) ve `crm_radar_trend` (yeni / karşılanan / iptal
  zaman serisi) + yardımcılar `_crm_radar_gate`, `_crm_radar_cell`, `_crm_radar_count`, `_crm_radar_bands`, `_crm_radar_items`,
  `_crm_radar_stats`, `_crm_radar_secondary`, `_crm_radar_partition`, `_crm_radar_filters`, `_crm_radar_active`. Hepsi
  **SECURITY INVOKER**, boş search_path: satırlar çağıranın RLS'inden geçer (danışman own / own_pool / all aynen).
- Yeni paket anahtarı `analytics.demand` (Profesyonel + Kurumsal): bir katalog satırı + iki paket satırı.
- Eğilim için tek indeks: `search_criteria_events_org_action_idx` (organization_id, action, created_at).
- **Yeni tablo, görünüm, politika YOK; mevcut veri değişmez.**
- **Arşiv kuralı:** arşivlenmiş müşterinin (`customers.archived_at is not null`) etkin ve beklemedeki kriterleri HİÇBİR Radar çıktısında
  (üst kartlar, bölge tablosu, profil, eğilim, karşılanmayan talep, en çok aranan ilan) sayılmaz; müşteri listesi varsayılanı arşivlileri
  gizlediği için Radar'daki sayı listeyle uyuşur. k = 5 sınırı arşivli HARİÇ sayıyla hesaplanır. Silinmiş / anonimleştirilmiş / birleştirilmiş
  dışlamaları ve ikincil bastırma değişmez. Arşivden çıkarılan müşteri yeniden sayılır. Gövde özetleri (03, 03_parca_4, 04) bu kurala göre
  hesaplanmıştır; 04'ün 3. satırı (gövde özetleri) kural öncesi gövdede HATA verir, 03 yeniden çalıştırılır (tekrar çalıştırılabilir).
- Kişisel veri yok: çıktıda müşteri / kriter kimliği, ad, iletişim, başlık, not bulunmaz. k = 5: her sayı hücresinde (üst kartlar dahil) 1–4 müşteri
  bastırılır (fonksiyon çıktısında; arayüz ve CSV atlayamaz); bölüntü dışı hücrelerde yalnız müşteri sayısı döner; eğilim
  penceresi kova sınırlarına genişletilir (en az 28 gün) ve as_of gün başına yuvarlanır. Kabul edilen artıklar pending başlığında.

## Sıra

| Adım | Dosya | Ne yapar | Beklenen |
|---|---|---|---|
| 1 | `01_preflight.sql` | Yalnız okur | Hiçbir satırda **DUR** yok |
| 2 | `02_save_state.sql` | Yalnız okur; geri dönüş referansı | Çıktıyı saklayın |
| 3 | `03_apply.sql` | Tek işlem; kendi kontrolünü yapar (sayı, invoker, yetkiler, gövde özeti), tutmazsa geri alır | paket_satiri = 02 + 2 |
| 3 (telefon) | `03_parca_1…4.sql` | Aynı gövde, sırayla; her parça tek işlem; son parça bütünlük kontrolü | Son parçada paket_satiri = 02 + 2 |
| 4 | `04_postflight.sql` | Yalnız okur | 1–5 **TAMAM**; 6 = 02 + 2; 7 = 02 + 1; 8–9 = 02 |
| — | `05_rollback.sql` | Geri dönüş (gerekirse) | Ofise özel `analytics.demand` hakkı ya da başka pakette `analytics.demand` varsa **DURUR**; yoksa fonksiyonları, indeksi, iki paket satırını ve katalog satırını siler, sonda kalmadığını denetler |

## Kilit ve performans

Fonksiyon oluşturma tablo kilidi almaz; `plan_features` / `feature_catalog` satır eklemesi anlıktır. İndeks oluşturma
`search_criteria_events` üzerinde kısa bir SHARE kilidi alır (yazımlar bekler, okumalar sürer); lock_timeout 3 sn: kilit alınamazsa
hiçbir şey değişmez, birkaç dakika sonra yeniden çalıştırın. Her fonksiyonun yetkisi (anon / PUBLIC kapalı) kendi parçasında
verilir: yarım kalmış parçalı kurulumda da ziyaretçi çalıştıramaz. Yerel M ölçeğinde (5.000 etkin kriter, ~10.000 konum, 2.000 yayında ilan) `crm_radar` ve `crm_radar_trend` (366 gün) p95 ≤ 500 ms
(sahip ve own danışman; ölçüm P5-1 raporunda). Fonksiyonlar yalnız sekme açıldığında çalışır.

## Kayıt

`supabase/ops/canli_sema_tespiti.sql` satırı: bu dosya **66** numaralı (64 privilege_cleanup / G-5 ve 65 member_invites / G-4
ana dalda; demand_radar_gap 67). KT-02 numaraların ardışık olmasını ister; bu PR'dan önce yeni bir bekleyen migration
birleşirse DR ve DRG numaraları onun ardına kaydırılır.
