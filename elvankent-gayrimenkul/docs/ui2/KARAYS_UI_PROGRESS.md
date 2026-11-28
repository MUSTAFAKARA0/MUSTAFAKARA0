# KARAYS 2.0 · İlerleme kaydı

> Yalnız gerçekleşen işler yazılır; tahmini yüzde yok. Plan: [KARAYS_UI_MASTER_PLAN.md](KARAYS_UI_MASTER_PLAN.md).
> Dal: `claude/karays-ui2-lab`. Laboratuvar: `design-lab/karays-2/`.

## Sıradaki adım

UI-02: üç prototipin üretimi (paralel `gan-generator`), ardından bağımsız değerlendirme ve sahibe karşılaştırma.

## Kayıt

### 28.11.2026 · UI-00 · Analiz — tamam
- Dal `claude/karays-ui2-lab` production `ce00896` üzerinden açıldı (izole).
- ECC: `/root/.claude/agents` altında 71 ajan tanımı sayıldı; görev dağılımı ana planda (yalnız gerçek ajanlar).
- Mission Control: röle çalışıyor (oturum olayları kayıtlı); aşama olayları elle `TaskCreated/TaskCompleted` olarak gönderiliyor.
- Mevcut arayüz ekran görüntüleri (yerel sunucu, örnek ofis verisi, 1440 ve 390 px): karays.com, ofis sitesi ana sayfa/ilanlar/ilan
  detayı, ofis ve platform girişleri; panel ve konsol için 25.11 (Aşama 3) görüntüleri.
- Tasarım laboratuvarı kuruldu: yerel fontlar (OFL; latin + latin-ext → Türkçe), gerçek ürün ekran görüntüleri (`shared/shots`),
  ekran görüntüsü ve taşma aracı (`tools/shoot.mjs`), brif (`BRIEF.md`).

### 28.11.2026 · UI-01 · Referans araştırması — sürüyor
- İlk denemede tüm referans siteler ağ izni dışında (DNS düzeyinde engel). Sahip isteğiyle ortamın izin listesine siteler ve
  varlık sunucuları eklendi.
- Gerçek Chromium ile açılan: linear.app, stripe.com, framer.com, vercel.com, apple.com (masaüstü 7, mobil 4 kaydırma noktası +
  hesaplanmış stil verisi). Açılamayan: awwwards.com (bağlantı reddi / 502), godly.website (recent.design'a yönleniyor; o alan izinli
  değil), lapa.ninja (Cloudflare bot doğrulaması — atlatılmadı).
- Analiz `gan-planner` ajanında (REFERENCES.md).
