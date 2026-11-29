# KARAYS 2.0 · Premium UI/UX dönüşümü — ana plan

> 28.11.2026 · dal `claude/karays-ui2-lab` (production `ce00896` üzerinden, izole) · ilerleme: [KARAYS_UI_PROGRESS.md](KARAYS_UI_PROGRESS.md)
> Sahip isteği: KARAYS'ın uluslararası düzeyde rekabet edebilecek, yaratıcı, akışkan, premium ve kendine özgü bir ürüne dönüşmesi.
> Production birleştirme ve dağıtım her aşamada **ayrı sahip onayı** ister. Canlı veri, sırlar, DNS, ödeme gerektiren işler kapsam dışı.

## 1. Çalışma düzeni

**Tasarım laboratuvarı:** `design-lab/karays-2/` (depo kökünde, uygulama klasörünün dışında → CI ve uygulama derlemesini etkilemez).
Prototipler ağ gerektirmeyen tek başına HTML/CSS/JS sayfalarıdır; uygulama koduna, veritabanına, canlıya dokunmaz. Yön seçilmeden ana
arayüz topluca değiştirilmez (sahip şartı).

**Ajan havuzu (gerçek, doğrulandı):** ortamın kurulum betiği `everything-claude-code` deposunun sabit commit'inden **71 ajan**
tanımı kopyalar (`/root/.claude/agents/*.md`, sayıldı: 71). Görev dağılımı yalnız bu ajanlarla:

| Sorumluluk | Ajan (gerçek ad) | Not |
| --- | --- | --- |
| Creative Direction | `gan-planner` | Referans analizi + yaratıcı yön (REFERENCES.md, KARAYS_CREATIVE_DIRECTION.md) |
| UI/UX Design, Brand Identity, Typography, Color Theory, Motion Design | `gan-generator` (konsept başına bir örnek, paralel) | ECC'de ayrı "marka", "tipografi", "renk", "hareket" ajanı **yok**; bu uzmanlıklar üretici ajanın brifinde ve `high-end-visual-design` skill'inin ilkeleriyle verilir, bağımsız değerlendirmeyle denetlenir |
| Design System, Frontend Architecture | `code-architect`, `architect` | UI-03'te belirteç ve bileşen mimarisi; uygulama katman kuralları (eslint sınırları) korunur |
| Responsive Design, Accessibility | `a11y-architect` | WCAG 2.2 AA; 320–1920 px |
| Performance Optimization | `performance-optimizer` | Lighthouse laboratuvar ölçümü (gerçek kullanıcı verisiyle karıştırılmaz) |
| Security, Tenant Isolation | `security-reviewer`, `database-reviewer` | Tema CSS enjeksiyonu, XSS, kiracılar arası sızıntı; RLS değişmez |
| Visual QA (bağımsız puanlama) | `gan-evaluator` | Gerçek tarayıcıda; 100 puanlık rubrik; üreten ajandan **ayrı** |
| E2E Testing | `e2e-runner` | Mevcut Playwright paketleri (258+ test) + yeni görsel testler |
| Code Review | `code-reviewer`, `react-reviewer`, `typescript-reviewer` | Her uygulama aşamasında |
| Token Optimization | ana oturum (orkestratör) | Ajanlara kısa, dosya tabanlı brif; görüntüler dosyada, sohbete taşınmaz. `harness-optimizer` yalnız gerekirse |
| Project Orchestration | ana oturum + `planner` | Görev kaydı: Mission Control rölesi (aşağıda) ve bu belgeler |

Aynı dosyayı iki ajan aynı anda değiştirmez: her üretici yalnız kendi klasörüne yazar; değerlendiriciler salt okur.

**Mission Control:** ortamda `MC_*` değişkenleri ve oturum düzeyi röle hook'ları kurulu; oturum, ajan ve görev olayları otomatik gider.
Ayrıca aşama başlangıç/bitişleri `TaskCreated/TaskCompleted` olayı olarak röleye elle gönderilir (`.claude/mission-control/relay.mjs`,
salt okunur kullanım; `.claude/` değiştirilmez). Panoda görünürlüğü sahip doğrular.

**KARAYS logosu değişmez (sahip kararı, 29.11.2026):** tüm aşamalarda yalnız mevcut logo dosyaları
(`src/platform/branding/assets/karays-logo-yatay.webp`, `karays-amblem.webp`) kullanılır; yeniden çizilmez, rengi/oranı değişmez,
yazıyla taklit edilmez; koyu zeminde beyaz plaka (`PlatformWordmark`). Prototiplerde ajanların çizdiği logolar gerçek logoyla değiştirildi.

**Ücret:** yalnız mevcut Claude aboneliği. Ücretli API, görsel üretimi, kredi, servis yok. Fontlar açık lisanslı (OFL) ve yerel.

**Referanslar:** linear.app, stripe.com, framer.com, vercel.com, apple.com — sahip isteğiyle ortam izin listesine eklendi (28.11),
gerçek Chromium'da masaüstü/mobil kaydırmalı görüntü + hesaplanmış stil verisi alındı. awwwards.com (bağlantı reddi/502),
godly.website (recent.design'a yönleniyor), lapa.ninja (Cloudflare bot doğrulaması) açılamadı — incelenmiş gibi raporlanmaz.

## 2. Aşamalar ve kabul ölçütleri

| Aşama | İş | Kabul ölçütü |
| --- | --- | --- |
| UI-00 | Proje ve ECC analizi | 71 ajan doğrulandı; mevcut arayüzün masaüstü/mobil görüntüleri; rota envanteri |
| UI-01 | Referans araştırması | Erişim tablosu dürüst; ulaşılan her site için gerçek görüntüye dayalı analiz; KARAYS'a çeviri ilkeleri |
| UI-02 | Üç çalışan prototip | A Obsidian, B Signature, C Future: her biri `index.html` + `panel.html`, belirteç dosyası, hareket motoru (0–3), 6 genişlikte görüntü, taşma 0, JS hatası 0; yapısal olarak farklı |
| UI-02 değ. | Bağımsız puanlama | `gan-evaluator` + `a11y-architect` (+ `performance-optimizer`): 100 puanlık rubrik, ekran görüntüsü kanıtlı; < 90 ekran için düzeltme turu; sahibe karşılaştırma |
| — | **Sahip yön seçimi** | Seçilmeden UI-03'e geçilmez |
| UI-03 | Design System + tipografi | Merkezi belirteçler (renk, tip, boşluk, yarıçap, gölge, hareket); bileşenlerde ham renk yok (test); Türkçe glif doğrulaması |
| UI-04 | Motion Engine | Seviye 0–3; `prefers-reduced-motion` → 0; mobilde ≤ 2; yalnız transform/opacity; WCAG 2.2.2 (≤ 5 sn bitişli) testle korunur |
| UI-05 | karays.com | Yeni yön; dürüstlük testleri geçer; Lighthouse mobil ≥ 90/95/95/95 (laboratuvar) |
| UI-06 | Kiracı tema dönüşümü | 18 aile korunur, altın parmak izleri yalnız bilinçli değişir; tema izolasyon testleri (SF/SURF/CL) geçer |
| UI-07 | İlan deneyimi | Liste, filtre, detay, galeri, iletişim; 404/yönlendirme davranışı korunur |
| UI-08 | Emlakçı paneli | Sidebar, dashboard (yalnız gerçek veri), tablolar, ilan/fotoğraf, ayarlar, abonelik, hata/yükleme, açık/koyu tema |
| UI-09 | Platform konsolu | Kiracı, abonelik, sistem sağlığı (mevcut verilerle), güvenlik ekranları |
| UI-10 | Brand Studio | Değerlendirme + uygulama planı; büyük veri modeli değişikliği onaysız yapılmaz; tema ayarlarında CSS enjeksiyonu/XSS/kiracı sızıntısı yok |
| UI-11 | Mobil + erişilebilirlik | 320/390/768/1024/1440/1920; AA; 44 px; klavye |
| UI-12 | Performans | LCP ≤ 2,5 sn, INP ≤ 200 ms, CLS ≤ 0,1 (laboratuvar ve sahadaki ayrı raporlanır) |
| UI-13 | Güvenlik + regresyon | RLS, MFA, yetki, depolama, kota, CSP, yedek, SEO/alan adı yönlendirmeleri; mevcut testler silinmez/gevşetilmez |
| UI-14 | Bağımsız görsel denetim | Her ana ekran ≥ 90 (öznel değerlendirme olduğu belirtilir); güvenlik/işlev testi kırmızıysa aşama tamamlanmış sayılmaz |
| UI-15 | Final rapor + önizleme | Önce/sonra, puanlar, testler, açık riskler |

## 3. Belgeler

`docs/ui2/`: KARAYS_UI_MASTER_PLAN, KARAYS_UI_PROGRESS, KARAYS_CREATIVE_DIRECTION, KARAYS_DESIGN_SYSTEM, KARAYS_MOTION_ENGINE,
KARAYS_VISUAL_QA, KARAYS_BEFORE_AFTER, KARAYS_PERFORMANCE_REPORT, KARAYS_SECURITY_REGRESSION, KARAYS_UI_FINAL_REPORT.
Her belge ilgili aşamada, gerçek bulgularla yazılır (boş şablon üretilmez). Kesinti sonrası devam: KARAYS_UI_PROGRESS.md'deki
"Sıradaki adım" satırından.
