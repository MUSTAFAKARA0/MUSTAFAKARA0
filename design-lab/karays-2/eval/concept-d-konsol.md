# Konsept D · KARAYS platform konsolu · Bağımsız değerlendirme

Kanıt: eval/concept-d-konsol/ (audit.mjs, interact.mjs, dump.mjs, audit-out.txt, interact-out.txt, text-dump.txt, PNG'ler). Gerçek Chromium. 5 sayfa x açık/koyu x 1440 (tek ofis + kurgusal çoklu x Normal/Yükleniyor/Hata) + 390 = 90 sayfa yükü, 6.874 metin düğümü; Genel bakış 6 genişlikte.

**Genel: 86/100.** Teknik engelleyici yok. **Dürüstlük: koşullu ENGEL (3 madde, aşağıda)**: plan adı/limitleri gerçek seed ile çelişiyor ve yalnız küresel şeritle "örnek veri" sayılıyor.

## Puan tablosu
| Ölçüt | Puan | Kanıt |
|---|---|---|
| Görsel /20 | 17 | Gün Işığı + kadastro parsel haritası (durum rozeti şekli + renk), ölçü cetveli, temiz hiyerarşi (konsol-light-normal-1440.png); koyu tema tutarlı (organizasyon-detay-dark-normal-1440.png). Düşürenler: Genel bakış tek ofiste parseller boş ve seyrek; 390'da prototip şeridi ~190 px yer kaplıyor ve üst çubukta tek satıra sıkışan 4 düğme; organizasyonlar 390 kartında yetim "· v2" ve "(12)" ayrık satırlara düşüyor (organizasyonlar-light-normal-390.png). |
| Marka /15 | 13 | Gerçek logo: `../shared/brand/karays-logo-yatay.webp` + `karays-amblem.webp` (yalnız bu iki dosya, yeniden çizim yok); KARAYS mavisi düğme/aktif öğede; dark'ta logo beyaz plakada. Platformda KARAYS mavisi istenen/izinlidir. |
| Özgünlük /15 | 13 | Parsel haritası + durum şekilleri kimlik veriyor; tablo/kart sayfaları standart panel. |
| UX /15 | 13 | Gerçek nav 8 etiketi birebir (Genel bakış, Organizasyonlar, Web Siteleri, KARAYS talepleri, Planlar ve abonelikler, Tüm kullanıcılar, Sistem kayıtları, KARAYS ayarları); 4'ü pasif ("bu prototipte yok"). Gerçek sütunlar/durumlar/filtreler korunmuş. Filtre ?durum=attention 1 satır, boş filtre "Bu filtrede müşteri yok". Hata/Yükleniyor durumları çalışır. "Boş" durum denetimi yalnız talepler sayfasında (README 5 sayfada Boş diyor, değil). Dürüstlük sorunları UX güvenini düşürüyor. |
| Hareket /10 | 9 | reduce: data-motion=0, çalışan animasyon 0; normal: seviye 2, 7 sn sonra çalışan/sonsuz animasyon 0; Görünüm menüsü 0-3 (3 çekirdekte devre dışı). |
| Mobil /10 | 8 | 320..1920 taşma 0 (Genel bakış), 90 yükte taşma 0; 5 sayfada 390'da 44 px altı hedef 0; çekmece: aria-expanded, 30/30 Tab menü içinde, Esc kapatır, odak burger'a döner. Kusur: satır kartında yetim "· v2"/"(12)", şerit yüksekliği. |
| Performans /10 | 9 | JS 23 KB (data.js 11,2 + konsol.js 11,8), CSS 41 KB; dış istek 0, hata 0; resimler gerçek webp logo/amblem. |
| Erişilebilirlik /5 | 4 | 6.874 düğümde AA altı 0 (açık/koyu, Yükleniyor/Hata dahil). Odak: 60 Tab durağında halkasız yalnız "İçeriğe geç" bağlantısı (outline none; görünürlüğü kontrol edilmeli) kayitlar'da 2 kez. Tablo satırında ↑ ↓ Home End çalışıyor (Home en üstte, ArrowUp en üstte sabit); Görünüm menüsü Esc ile kapanır, odak düğmede; tema Enter ile çalışır. Başlık sırası tek h1. |
| **Toplam** | **86** | |

## Dürüstlük denetimi (gerçek repo ile)
Gerçek planlar: `supabase/migrations/20260926000002_v2_tenancy.sql` ve `supabase/demo/03_v2_stage3.sql`: **Başlangıç** (3 kullanıcı, 50 ilan, 2.048 MB, özel alan adı yok), **Profesyonel** (10 kullanıcı, 300 ilan, 10.240 MB, özel alan adı yok), **Kurumsal** (sınırsız kullanıcı ve ilan, 51.200 MB, özel alan adı var). Elvankent Gayrimenkul'ün gerçek aboneliği seed'de **Kurumsal / aktif** (aynı migration, `subscriptions` insert).

| Değer (prototip) | Durum | Not |
|---|---|---|
| Plan adı "Profesyonel" (Elvankent) | Gerçek ad; atama uydurma | Gerçek plan adı ama seed'de Elvankent Kurumsal. Genel bakış "Plan dağılımı: Profesyonel 1", detayda "Profesyonel / Aktif" ve "Planınızda özel alan adı yok" hep Profesyonel varsayımına dayanıyor: seed ile çelişiyor. Yalnız küresel şeritle örnek. **ENGEL-1** |
| Sınırlar 5 / 100 / 5 GB ("Kullanıcı 3 / 5, İlan 12 / 100, Depolama 412 MB / 5 GB") | **Uydurma** | Hiçbir gerçek plan bu limitleri taşımıyor (3/50/2 GB, 10/300/10 GB, ∞/∞/50 GB). Başlıkta "(örnek veri)" var ama değerler gerçek limit gibi okunuyor. **ENGEL-2** |
| "412 MB" depolama (Genel bakış ölçü cetveli, detay) | Uydurma | Ölçü cetvelinde ayrı etiket yok (yalnız küresel şerit). |
| 3 üye (Elif/Kaan/Deniz Örnek), roller | Uydurma ama açık örnek adlar, `.example` e-postaları | Kabul edilebilir. |
| Sürüm v2, v1, "Bugün", oluşturma 26.09.2026, ".karays.example adresi" | Uydurma | "örnek adres" etiketi var (kısmen); sürüm/tarih etiketsiz. |
| Son işlemler (EKG-2026-0007 güncellendi, 29.11.2026 09:41 ...) | Uydurma | Tarihler "bugün" 29.11.2026 ile uyumlu; kayıtlarda tek tek "örnek" etiketi yok. |
| 2 KARAYS talebi (Selin/Mert/Ayşe Örnek) | Uydurma | "örnek veri" etiketli, `.example`, +90 500 000 00 xx: iyi. Nav sayacı "2 yeni (örnek veri)". |
| "Web siteleri: Yayın, bakım ve taslak durumu (gerçek kayıtlar)" | Yanıltıcı kopya | Gerçek sayfa metni birebir taşınmış ama prototipte kayıtlar örnek; **ENGEL-3** (örnek veriyi "gerçek kayıtlar" diye sunuyor). |
| 12 ilan / 12 yayında, 14 talep (30 gün) | Gerçek örnek değer (ofis paneli örneğiyle tutarlı) | OK. |
| "İlk müşteri" rozeti, "Varsayılan kiracı", durum/abonelik/site etiketleri, 9 kurulum adımı, filtre sırası | Gerçek (org-table.tsx, customer-status.ts) | OK. Kurulum 7/7 ve 8 adım karışık: gerçek `onboardingSteps` ile ofis detayında 8 adım listeleniyor, "7/7" tutarsız olabilir. |
| "Önizleme" (Taslak → Önizleme → Canlı akışı, Önizleme adımı tamamlandı işareti, "taslak önizleme bağlantısı (1 saat)") | **Kötüye kullanım riski** | Uygulamada site durumu yalnız active/draft/maintenance; önizleme bir bağlantı, durum değil. Akış "Örnek site durumu:" etiketiyle sunuluyor ama Önizleme adımı canlı sitede "tamamlandı" gösteriliyor ve durum çipi gibi seçilebiliyor. README de bunu itiraf ediyor. Major. |
| Denetim satırı "suspended → active" | Ham İngilizce enum | Gerçek `labels.ts` `status()` çevirir; prototip çevirmiyor, tutarsız. Minor. |

Değerlendirme: uydurma değerler küresel "Prototip · örnek veri" şeridi + bazı yerel etiketlerle işaretli, bu yüzden uydurma sayı "gerçek" diye sunulmuyor; ama plan atama/limit çelişkisi ve "gerçek kayıtlar" kopyası dürüstlük kuralını ihlal ediyor (ENGEL-1/2/3). Düzeltilirse engel kalkar.

## Kusurlar
1. ENGEL-1/2/3 (yukarıda).
2. "Önizleme" durum gibi sunuluyor.
3. "Boş" durum denetimi yalnız talepler sayfasında (README 5 sayfada diyor).
4. 390: yetim "· v2" ve "(12)", yüksek prototip şeridi, tek ofis Genel bakışında seyrek boş parseller.
5. "İçeriğe geç" odak görünürlüğü doğrulanamadı (outline none).
6. 4 / 8 nav ekranı yok (Web Siteleri, Planlar, Kullanıcılar, Ayarlar); planlar ekranı olsaydı gerçek planlar gösterilebilirdi.
7. Kurulum "7/7" ile 8 adım listesi arasında tutarsızlık.

## Öncelikli düzeltmeler (puan sırasıyla)
1. (+3, dürüstlük) Elvankent planını gerçek seed'e bağla: "Kurumsal · Aktif", limitler "sınırsız ilan/kullanıcı, 50 GB (51.200 MB)", özel alan adı var; 5/100/5 GB'ı sil. Plan dağılımı "Kurumsal 1". Kurgusal çoklu ofiste planlar Başlangıç/Profesyonel/Kurumsal gerçek limitlerle.
2. (+2, dürüstlük) "(gerçek kayıtlar)" kopyasını prototipte "(örnek kayıtlar)" yap; 412 MB, v2, tarihler ve son işlem satırlarına yerel "örnek" etiketi ekle.
3. (+1) "Önizleme"yi durum adımı olmaktan çıkar: akışı yalnız Taslak / Yayında (+ Bakımda) göster, önizleme bağlantısını ayrı "Önizleme bağlantısı" düğmesi yap.
4. (+1 mobil) 390 satır kartında "· v2" / "(12)" birleştir, prototip şeridini katlanır yap.
5. (+0,5) Her sayfada Boş durum veya README'yi düzelt; "suspended → active" çevir; kurulum adım sayısını (8/9) birleştir.
6. (+0,5 a11y) "İçeriğe geç" odak halkası.

---

# Tur 2 (bağımsız yeniden ölçüm)

Kanıt: eval/concept-d-konsol/ (güncel audit.mjs, interact.mjs, dump.mjs, skip.mjs, text-dump.txt, skip-focus.png, konsol-bos-1440.png, organizasyonlar-390-r2.png; Tur 1 çıktıları r1/). Aynı kapsam: 90 sayfa yükü (5 sayfa x açık/koyu x 1440 [tek/çoklu x Normal/Yükleniyor/Hata/Boş] + 390), 6.398 metin düğümü; Genel bakış 6 genişlikte.

**Genel: 90/100** (Tur 1: 86). **Engelleyici yok.** Dürüstlük engelleri kalktı.

## Puan tablosu
| Ölçüt | T1 -> T2 | Kanıt |
|---|---|---|
| Görsel /20 | 17 -> 18 | Boş durum çizimi (konsol-bos-1440.png) ve 390 kartı düzgün: "Plan: Kurumsal Aktif" yan yana, "12 (12)" tek satır, "Ziyaretçiye açık · v2" tek satır, "7/8" ilerleme çubuğu (organizasyonlar-390-r2.png). Kalan: tek ofiste Genel bakış parselleri hâlâ seyrek. |
| Marka /15 | 13 -> 13 | Gerçek logo/amblem dosyaları, aynı. |
| Özgünlük /15 | 13 -> 13 | Değişmedi. |
| UX /15 | 13 -> 14 | Dürüstlük çelişkileri giderildi; "Boş" durum 4 sayfada (konsol, organizasyonlar, talepler, kayıtlar; detay sayfasında yok: gerçek uygulamada 404, gerekçe makul). |
| Hareket /10 | 9 -> 9 | reduce: 0 çalışan; normal: seviye 2, 7 sn sonra 0 çalışan/sonsuz 0. |
| Mobil /10 | 8 -> 9 | Taşma 0 (6 genişlik + 90 yük), 44 px altı hedef 0 (5 sayfa), çekmece 30/30 Tab içeride, Esc kapatır ve odak burger'a döner. Prototip şeridi 390'da 45 px'e katlanıyor ("Denetimleri göster"), yetim satırlar gitti. |
| Performans /10 | 9 -> 9 | Dış istek 0, hata 0; resimler yalnız gerçek webp logo/amblem. |
| Erişilebilirlik /5 | 4 -> 5 | AA altı 0 (6.398 düğüm, açık/koyu/Yükleniyor/Hata/Boş). "İçeriğe geç" odağı artık görünür: 3 px beyaz çerçeve + koyu mavi 6 px halka, ekranın sol üstünde (skip-focus.png); anlık okuma geçiş sırasında "none" verebilir, 600 ms sonra halka var. Odak 60 Tab durağında halkalı. |
| **Toplam** | **86 -> 90** | |

## Dürüstlük yeniden kontrolü (seed ile)
Gerçek seed (migration 20260926000002 + demo/03): Başlangıç 3/50/2.048 MB, Profesyonel 10/300/10.240 MB, Kurumsal sınırsız/sınırsız/51.200 MB + özel alan adı; Elvankent = Kurumsal/aktif.
- **ENGEL-1 (plan ataması): giderildi.** Elvankent "Kurumsal · Aktif" (tüm sayfalarda), "Plan dağılımı: Kurumsal 1", kullanım bloğu "Sınırlar Kurumsal plandan gelir (sınırsız kullanıcı ve ilan, 50 GB). Kullanım değerleri örnek." ve "412 MB örnek / 50 GB". Çoklu modda planlar yalnız Başlangıç/Profesyonel/Kurumsal (README gerçek limitleri yazıyor; data.js'te uydurma limit kalmadı; 5/100/5 GB yok).
- **ENGEL-2 (limitler): giderildi.** 5/100/5 GB hiçbir yerde yok.
- **ENGEL-3 ("gerçek kayıtlar" kopyası): giderildi.** "Yayın, bakım ve taslak durumu (örnek kayıtlar)".
- **Yerel "örnek" etiketleri**: ölçü cetveli başlıkları (MÜŞTERİ OFİSİ/KULLANICI/İLAN/DEPOLAMA/TALEP örnek), yayın v2 örnek, oluşturma tarihi örnek, tüm denetim satırı tarihleri örnek, üye adları örnek (Elif/Kaan/Deniz Örnek), sürümler örnek. Gerçek değerler (12/12, 14) korunuyor.
- **"Önizleme": giderildi.** Site durumu yalnız Taslak / Yayında / Bakımda; "Önizleme bağlantısı" ayrı blokta, "site durumu değildir" notuyla. (Metinde "Önizleme" 1 kez geçiyor, o bağlantı bloğunda.)
- **Kurulum 7/8**: doğru. Gerçek `onboardingProgress` yalnız zorunlu adımları sayar; Kurumsal planda alan adı zorunlu (`required: flags.domain_available`), Elvankent 7/8 (Alan adı bekliyor). Tur 1'deki 7/7 yanlıştı; düzeltme gerçek koda uygun. Kopya "Kendi alan adınızı bağlayın" (gerçek hint).
- Denetim satırı artık "Taslak → Yayında" gibi Türkçe durum (gerçek `labels.ts` `status()` ile uyumlu); "suspended → active" kalmadı.

## Gerileme
Yok.

## Kalan (küçük)
1. Tek ofiste Genel bakış parsel haritası hâlâ seyrek (2 boş parsel + 1 kart); çoklu modda görsel ağırlık daha iyi, varsayılan görünüm zayıf.
2. 4 nav ekranı (Web Siteleri, Planlar ve abonelikler, Tüm kullanıcılar, KARAYS ayarları) pasif; özellikle Planlar ekranı gerçek planlarla yapılırsa konsol bütünlüğü artar (+1 UX/özgünlük).
3. Boş durum "(Prototip metni)" ibaresi gerçek metin gibi görünmüyor; gerçek uygulamadaki boş metni kullan.
4. Marka/özgünlük puanı artmadı: tablo/kart sayfaları standart panel dilinde, imza yalnız parsel haritasında.
