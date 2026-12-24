import { modul } from '@/i18n/cekirdek';

/** Çerez bildirimi ve tercih penceresi (common/cookie-consent.tsx, cookie-dialog-shell.tsx). KARAYS sayfası da kullanır (Türkçe). */
export const CEREZ = modul('site/cerez', {
  tercihler: 'Çerez tercihleri',
  bildirim: 'Çerez bildirimi',
  metin: 'Yalnızca zorunlu çerezler kullanılır; anonim ölçüm (Vercel Web Analytics, Speed\u00a0Insights) yalnızca izninizle çalışır.',
  politika: 'Çerez politikası',
  kabul: 'Kabul et',
  reddet: 'Reddet',
  tercihlerDugme: 'Tercihler',
  zorunlu: 'Zorunlu',
  zorunluAciklama:
    'Sitenin çalışması ve güvenliği için gereklidir (ör. çerez tercihinizin ve favorilerinizin tarayıcıda tutulması, yönetici oturumu). Kapatılamaz.',
  analitik: 'Analitik',
  analitikAciklama:
    'Vercel Web Analytics (anonim sayfa ziyareti istatistikleri) ve Vercel Speed Insights (sayfa hızı ölçümü). Çerez kullanmaz; ziyaretler kimliğinizle eşleştirilmeden toplu sayılır. Sağlayıcı Vercel Inc. (ABD). Yalnızca izin verirseniz yüklenir; izninizi buradan dilediğiniz zaman geri alabilirsiniz.',
  vazgec: 'Vazgeç',
  kaydet: 'Tercihleri kaydet',
  pencereAciklama: 'Hangi çerez türlerine izin verdiğinizi seçebilirsiniz.',
});
