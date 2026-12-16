# KARAYS · Yeni sohbet başlangıç bağlamı

> Tek başına okunur. Son güncelleme: 15.12.2026 22:55 UTC. Ayrıntı için: MASTER_STATUS.md, OPEN_ISSUES.md, DECISIONS.md, CHANGELOG.md. Önce MASTER_STATUS'u oku; geçmiş konuşmaları isteme.

## KARAYS nedir
Emlak ofisleri için çok kiracılı (multi-tenant) SaaS: ofis web siteleri, ofis yönetim paneli, CRM (müşteri, talep, satış aşamaları, görev, takvim, analitik, MATCH eşleştirme, Akıllı Sunum), platform yönetimi. Hedef: 5 Şubat 2027'ye kadar güvenli, test edilmiş, belgelenmiş, devredilebilir bir teknoloji varlığı. Öncelik yeni kod değil; riskleri kapatmak, bitenleri doğrulamak, satış / devir hazırlığı.

Sahip Türkçe konuşur, çoğu zaman telefondadır, maliyet ve kota konusunda hassastır. Yanıtlar kısa ve sade Türkçe olmalı.

## Teknik çerçeve
- Depo: `MUSTAFAKARA0/MUSTAFAKARA0` (Private). Uygulama: `elvankent-gayrimenkul/`. Ana (production) dal: `claude/elvankent-real-estate-platform-vxq9dj`, uç `d629b9b`.
- Next.js 16 (App Router), React 19, TypeScript, Supabase / PostgreSQL 17 (RLS, roller, MFA), Vercel, GitHub Actions, Playwright, Sentry.
- Veritabanı: `supabase/migrations` + `supabase/pending`; canlıya `supabase/ops/<modül>/01–05` runbook'larıyla elle uygulanır: yedek → 01 / 02 (salt okunur) → sahip onayı → 03 → 04 + 02b karşılaştırması.
- CI işleri: changes, quality, database (1/2), database (2/2), database-legacy-schema, ci-gate. Tam tur ≈ 73 faturalı dakika; GitHub harcama limiti 15 $.
- GitHub'a yalnız `gh api` (REST) ile erişilir; sır / değişken uçları kapalıdır.

## Son durum (15.12.2026)
- P0–P3 tamam ve canlıda. P4-1 (Akıllı Sunum veritabanı katmanı) canlıda.
- Canlı: şema sürümü `20261018000001`; RLS'si kapalı tablo 0; paket matrisi 48 satır; `enforce_subscription_policy` ve `enforce_feature_matrix` açık, `enforce_subscription_limits` KAPALI; son yedek #113 (15.12 17:25 UTC, başarılı).
- PR #54 (yönetici → yönetici hesap devralma düzeltmesi) `086fdcc` ile, PR #53 (P4-2 ziyaretçi sayfası) `d629b9b` ile birleşti; ikisi de yayında (Vercel READY, çalışma zamanı hatası yok). `d629b9b` birleştirme sonrası CI'ı 6/6 PASS. Açık KARAYS PR'ı yok.
- Durum belgeleri `claude/karays-durum-belgeleri` dalında; ana dala ayrı PR ile alınacak (sahip onayı).
- Son tam CI sayıları (`799b420`): birim 1732, güvenlik + RLS 443, E2E 238 + 118 (5 atlanan), eski şema — hepsi PASS.

## Açık işler (öncelik sırasıyla)
1. P4 kapanışı: sahibin panel kontrolü ve kapanış onayı. Ardından durum belgeleri PR'ı ve günlük salt okunur durum kontrolü görevi (ön koşullar MASTER_STATUS'ta).
2. Güvenlik: yönetici başka yöneticiyi düşürebiliyor / devre dışı bırakabiliyor / çıkarabiliyor (S-2, S-3). Migration gerekir → önce tasarım + test, sahip kararı.
3. CI kısa yolu (tasarruf 2/2): yarış durumu AÇIK. Yalnız tasarım + izole test + rapor; PR açma. Yön: doğrulamayı gönderim tarafına taşı (PR zaman çizelgesinde hedef dal değişikliği yoksa, production dalına zorla gönderim yoksa, CI denetim dosyaları değişmediyse kısa yol; aksi tam CI).
4. Uygulama katmanı bulguları A1–A4 için eksik testler; doğrulanmamış 6 iddia.
5. Teknik devir dosyası: 12 belge (mimari, kurulum, veritabanı envanteri, güvenlik modeli, paket hakları, API envanteri, test kapsamı, lisanslar, hak sahipliği, yedekleme, canlıya alma, alıcı inceleme dosyası).
6. P5 Talep Radar: yalnız teknik tasarım (taslak var). P6 Ticari Hazırlık: yalnız analiz; sağlayıcı araştırması için önce ağ izni iste.
7. Sürekli çalışma: iki salt okunur otomasyonun (günlük durum; haftalık bağımlılık / sır taraması) mimari belgesi; hiçbir şey kurma.

## Sahibin kararları (özet; tamamı DECISIONS.md)
- Sıra P3 → P4 → P5 → P6 → FINAL → EXIT; önceki kapanmadan sonrakinin kodlamasına geçilmez. P6 bitince yeni özellik dönemi kapanır.
- AI asistanı ve mobil uygulama kapsam dışı. Kapsam dışı yeni özellik, yeni teknoloji, gereksiz refactoring yok.
- PR #53 ve #54 bağımsız kalır.
- Hesap sıfırlama: hedef yönetici / sahipse yalnız AAL2 oturumlu sahip. Eski erişim jetonunun süresi dolana kadar çalışması bilinen sınırdır; gizlenmez.
- Şirket kuruluşu ve satış kararları sahibe aittir. Marka, logo, maskot, alan adı hak sahipliği hakkında doğrulanmamış beyan yazılmaz.
- Bir bulgu test kanıtı olmadan kapatılmaz; önemli bulgu farklı bir ajanla doğrulanır; ajan kendi bulgusunu tek başına doğrulanmış sayamaz.

## Yasaklı işlemler (açık onay olmadan ASLA)
- PR birleştirme.
- Canlı veritabanında yazma, migration oluşturma / çalıştırma.
- Canlı Vercel / Supabase ayarı, production yayını ya da geri alma.
- GitHub Actions ayarı, depo sırları, dal koruma, harcama limiti değişikliği.
- Ücretli servis ya da abonelik.
- `enforce_subscription_limits` bayrağını açmak; sabah özeti gönderimini açan ortam ayarını eklemek; gerçek e-posta göndermek.
- Depoyu herkese açmak.
- Sır değerlerini göstermek ya da kaydetmek; gitleaks istisnası eklemek.
- Testi silerek / gevşeterek yeşil üretmek.
- Canlıda gerçek müşteri verisiyle test; canlıda test kaydı.
- KARAYS logosunu ve `.claude/` klasörünü değiştirmek. Firecrawl araçlarını kullanmak.

Serbest olanlar: depoyu okumak, yerel (sentetik veri) geliştirme ve test, ayrı dalda PR hazırlığı, canlıda salt okunur sorgu, belge ve tasarım.

## Çalışma kuralları
- Her görevde önce MASTER_STATUS.md; görev sonunda yalnız değişen satırları güncelle, CHANGELOG'a ekle. Güncel olmayan bilgiyi VERIFIED yazma.
- Bağımsız işleri paralel yürüt; aynı dosyaya ve aynı yerel veritabanına eşzamanlı yazma yok.
- Sonuçları PASS / FAIL / SKIPPED / NOT RUN diye ayır. Rapor tablosu: Görev | Yürüten | Bağımlılık | Dokunulan kaynak | Durum | Çıktı entegre mi? | Kanıt.
- Onay gereken noktada yalnız o işi beklet; diğer güvenli işlere devam et.
- Commit iletileri ve PR metinlerinde model adı yazılmaz.

## Doğrulanmamış / dikkat
- Canlı erişim jetonu süresi; UptimeRobot durumu; geri yükleme provası bayrağı; ödeme sağlayıcı ücretleri; marka / şirket / alan adı belgeleri; Viresta ofisinin neden kısıtlı göründüğü.
- Son gerçek geri yükleme provası 01.11 yedeğiyle; yeni modül tablolarını kapsamıyor.
- `docs/GELISTIRME_GUNLUGU.md` ve `docs/KALAN_ISLER.md` eski (25.11 ve 24.11); çelişkiler MASTER_STATUS sonunda.

## İlk iş
Ana dalın son commit'inin CI durumunu `gh api repos/MUSTAFAKARA0/MUSTAFAKARA0/commits/<sha>/check-runs` ile kontrol et ve Vercel production durumuna bak; sonucu raporla. Ardından OPEN_ISSUES'taki en yüksek öncelikli açık maddeyi (S-2 / S-3) yalnız tasarım ve test hazırlığı düzeyinde ele al. Birleştirme, migration ya da canlı değişiklik yapma.
