import { modul } from '@/i18n/cekirdek';

/** karays.com "Bilgi al / Demo talep et" formu: istemci (karay-lead-form) ve sunucu eyleminin (app/actions/karay) iletileri */
export const KARAY_FORMU = modul('karay/form', {
  istegeBagli: '(isteğe bağlı)',
  talepTuru: 'Talep türü',
  bilgiAl: 'Bilgi al',
  demoTalep: 'Demo talep et',
  adSoyad: 'Ad soyad',
  emlakOfisi: 'Emlak ofisi',
  eposta: 'E-posta',
  epostaIpucu: 'E-posta veya telefondan en az biri gerekli.',
  telefon: 'Telefon',
  sehir: 'Şehir',
  mesajiniz: 'Mesajınız',
  mesajOrnegi: 'Ofisinizi ve ihtiyaçlarınızı kısaca anlatın (ör. ilan sayısı, mevcut web siteniz, alan adınız).',
  webSitesi: 'Web sitesi',
  aydinlatmaMetni: 'Aydınlatma Metni',
  /** Okundu bildirimi, açık rıza DEĞİLDİR (kvkk-cookie.test.mjs KVKK-01) */
  okudum: "Talebimin yanıtlanması amacıyla kişisel verilerimin işlenmesine ilişkin {metin}'ni okudum.",
  gonderiliyor: 'Gönderiliyor…',
  demoGonder: 'Demo talebini gönder',
  bilgiGonder: 'Bilgi talebini gönder',
  basariAciklama: 'Bu talep KARAYS ekibine iletilir; herhangi bir emlak ofisiyle paylaşılmaz.',
  // Sunucu eylemi
  enFazla: 'En fazla {max} karakter.',
  adGerekli: 'Adınızı ve soyadınızı yazın.',
  epostaGecersiz: 'Geçerli bir e-posta adresi yazın.',
  telefonGecersiz: 'Geçerli bir telefon numarası yazın.',
  kvkkGerekli: 'Devam etmek için aydınlatma metnini okuduğunuzu işaretleyin.',
  iletisimGerekli: 'E-posta veya telefon bilgilerinden en az birini yazın.',
  alindi: 'Talebiniz alındı. En kısa sürede sizinle iletişime geçeceğiz.',
  demoAlindi: 'Demo talebiniz alındı. Uygun bir zaman için sizinle iletişime geçeceğiz.',
  cokHizli: 'Form çok hızlı gönderildi. Lütfen birkaç saniye bekleyip tekrar deneyin.',
  isaretliAlanlar: 'Lütfen işaretli alanları kontrol edin.',
  kullanilamiyor: 'Form şu anda kullanılamıyor. Lütfen daha sonra tekrar deneyin.',
  cokTalep: 'Kısa süre içinde çok sayıda talep gönderildi. Lütfen daha sonra tekrar deneyin.',
  gonderilemedi: 'Talebiniz gönderilemedi. Lütfen tekrar deneyin.',
});
