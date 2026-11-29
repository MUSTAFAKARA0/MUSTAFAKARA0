# KARAYS Platform Konsolu · Gün Işığı (prototip)

Tek başına açılan HTML (ağ yok, harici kaynak yok). Üretim: `node build.cjs` (HTML'leri üretir). Denetim: `node check.mjs`. Ekran görüntüsü: `node ../tools/shoot.mjs .` (`shots/`).
Açılış: `konsol.html`. Tüm değerler **örnek veri**dir; ekranda "Prototip · örnek veri" şeridi var.

## Sayfalar
| Dosya | Gerçek karşılığı |
| --- | --- |
| `konsol.html` | `src/app/platform/(konsol)/page.tsx` Genel bakış |
| `organizasyonlar.html` | `.../organizasyonlar/page.tsx` + `components/platform/org-table.tsx` |
| `organizasyon-detay.html` | `.../organizasyonlar/[id]/page.tsx` |
| `talepler.html` | `.../talepler/page.tsx` |
| `kayitlar.html` | `.../kayitlar/page.tsx` + `components/panel/audit-list.tsx` |

Kabuk: `components/platform/platform-nav.tsx` (8 etiket birebir) + `(konsol)/layout.tsx` (KARAYS sitesi, e-posta, Çıkış). Planlar, Web Siteleri, Kullanıcılar, Ayarlar bu prototipte yok (menüde pasif, tıklanınca bilgi verir).

## Korunan gerçek etiketler
- Başlıklar/açıklamalar: Genel bakış, Organizasyonlar, KARAYS talepleri, Sistem kayıtları (page.tsx metinleri aynen); panel başlıkları: Müşteri operasyonları, Plan dağılımı (kapatılmış hariç), Web siteleri, Son işlemler, Müşteri durumu, Plan ve abonelik, Alan adları, KARAYS notları, Hesap durumu, Sahip hesabı, İlk kurulum, Kullanım, Üyeler.
- Organizasyon tablosu sütunları: Müşteri, Durum, Kurulum, Sahip, Site / alan adı, Plan, İlan (yayında), Son etkinlik. Durumlar `customer-status.ts` (Dikkat, Davet bekliyor, Kurulumda, Yayına hazır, Yayında, Askıda), abonelik `SUBSCRIPTION_LABELS`, site `SITE_LABEL`, 9 kurulum adımı `onboardingSteps`.
- Filtreler: durum çipleri (sıra `CUSTOMER_FILTERS`), arama yer tutucusu; talepler Açık/Yeni/Kapananlar/Tümü + `LEAD_STATUS` etiketleri; kayıtlar q/org/kategori/tarih (`AUDIT_CATEGORIES`, Son 24 saat/7/30/90 gün), "N kayıt". Boş durumlar: "Bu filtrede müşteri yok", "Bu filtrede talep yok", "Kayıt bulunamadı"; hata: `PanelError` metni. Denetim cümleleri `describeAudit` ile aynı.

## Tasarım / imza
- **Kadastro haritası**: Genel bakışta her müşteri ofisi kesik köşeli bir parsel; üst şerit rengi + rozet **şekli** (daire, halka, noktalı, baklava, üçgen, taramalı) durumu verir (renk tek başına değil). İçindeki alanlar yalnız gerçek alanlar. Boş parseller "yeni organizasyon" yeri. Seviye 3'te imleç ışığı ve parsel çizilişi.
- Ölçü cetveli (5 gerçek StatCard), operasyon şeridi, **Taslak → Önizleme → Canlı** yayın akışı (ofis detayı) + sürüm parselleri.
- Tablo: yapışkan başlık, satırda ↑ ↓ / Home / End, satır işlemleri; ≤900 px kart. Açık varsayılan, koyu isteğe bağlı (Görünüm menüsü).
- Hareket 0–3 (Görünüm menüsü, localStorage; reduced-motion → 0; ≤767 px veya ≤4 çekirdek → en çok 2; tümü bitişli/tek seferlik, iskelet 4 tur).
- Durum denetimleri (şerit): Normal / Yükleniyor (markalı iskelet) / Hata / Boş; veri: 1 örnek ofis / kurgusal çoklu ofis.

## Dürüstlük notları
- **Plan (gerçek seed)**: Elvankent = Kurumsal / Aktif (`20260926000002_v2_tenancy.sql`, `demo/03_v2_stage3.sql`): sınırsız kullanıcı ve ilan, 50 GB, özel alan adı var → kurulum 7/8 (Alan adı zorunlu adım, bekliyor). Çoklu modda yalnız gerçek planlar: Başlangıç 3/50/2 GB, Profesyonel 10/300/10 GB, Kurumsal ∞/∞/50 GB. Yerel `örnek` etiketi: depolama kullanımı, sürümler, tarihler, denetim satırları, üye adları, ölçü cetveli.
- Site durumu yalnız Taslak / Yayında / Bakımda; Önizleme ayrı bir bağlantı düğmesidir (durum değil).
- Denetim satırlarındaki durum çevirileri (Askıda → Aktif, Yeni → İletişime geçildi) tasarım tercihidir: gerçek `describeAudit` organizasyon/talep durumunu ham yazar.
- Boş durum: Genel bakış, Organizasyonlar, Talepler, Kayıtlar'da var; Ofis detayında yok (uygulamada 404).
- Prototip şeridi katlanır (dar ekranda kapalı başlar).
- Varsayılan veri tek ofis: Elvankent Gayrimenkul (12 ilan/12 yayında, 14 talep 30 gün — ofis paneli örneğiyle tutarlı). Diğer değerler (3 üye, 412 MB, v2, tarihler, 2 örnek KARAYS talebi, denetim kayıtları) **uydurma örnektir**, öyle etiketli; plan adları/sınırları artık gerçek seed'den.
- "Kurgusal çoklu ofis" modu yalnızca durumların nasıl göründüğünü gösterir ("Örnek Ofis …"); uyarı notu var. Günlük seri, trend, yüzde sağlık skoru, referans yok. Kurulum çubuğu gerçek `progress.percent` alanıdır.
- Uygulamada olmayan eklemeler: satır işlem düğmeleri (Organizasyonu aç / Web sitesini yönet — gerçek hedefler), üst çubuk arama (ofis arama alanını kısayol olarak yansıtır), "kayıtlar listesi tablo olarak sunuldu (uygulamada liste), sayfalama gösterilmedi (tek sayfa).

## Ölçümler (`check.mjs`, açık+koyu × 1440/390 × 5 sayfa)
Kontrast AA ihlali 0, hedef <44 px 0, tek h1, taşma 0, JS hatası 0, dış istek 0, JS 23 KB (data.js + konsol.js).
