/**
 * İngilizce ekranda kalan Türkçeyi tanır: Türkçe harf ya da Türkçe harfi olmayan yaygın arayüz sözcüğü ("Kaydet", "Talep").
 * Birim testi (tests/unit/i18n-kalan.test.mjs) sözlükte, e2e testi (tests/e2e/dil-kalan.spec.ts) ekranda aynı ölçütü kullanır.
 */
const HARF = /[çğıöşüÇĞİÖŞÜâîûÂÎÛ]/;
const SOZCUK =
  /(?<![\p{L}\d./@_-])(ve|veya|ile|bir|bu|yok|yeni|ilan|ilanlar|ilanlara|talep|talepler|kaydet|sil|iptal|kapat|ekle|devam|tamam|evet|telefon|adres|ofis|oda|daire|arsa|konut|ticari|fiyat|konum|harita|randevu|randevular|sunum|takvim|bekleyen|sonraki|sahibi|yetki|hesap|sayfa|tarih|saat|notlar|durum|liste|filtre|temizle|detay|gizle|bilgi|marka|renk|rehber|hizmet|mahalle|toplam|adet|metin|dosya|belge|resim|kapak|taslak|paket|deneme|fatura|kurumsal|danisman|zemin|balkon|otopark|satilik|kiralik|hepsi|hafta|dakika|olarak|gelen|giden|onay|kabul|zorunlu|merhaba|musteri|goster|duzenle|geri|gorev|gorevler|ara|ay)(?![\p{L}\d/@_-]|\.\w)/iu;

/** Bilerek Türkçe kalan sözler: dilin kendi adı, marka, kanun ve belge kısaltması, İngilizcede açıklanan Türk emlak terimi */
export const IZINLI_SOZLER = ['Türkçe', 'KVKK', 'KARAYS', 'Block no. (ada)', 'havale'];

/** Metindeki ilk Türkçe izi ya da null. `izinli`: ofis içeriği, yer ve kişi adları (büyük-küçük harf aynen) */
export function turkceIzi(metin, izinli = []) {
  let s = metin.normalize('NFC');
  for (const x of [...IZINLI_SOZLER, ...izinli].filter(Boolean).sort((a, b) => b.length - a.length)) s = s.split(x).join(' ');
  const satir = s.split('\n').find((l) => HARF.test(l) || SOZCUK.test(l));
  return satir === undefined ? null : satir.trim().slice(0, 160);
}
