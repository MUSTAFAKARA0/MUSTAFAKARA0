/**
 * karays.com'da bilgi / demo başvurusu ve satış çağrıları açık mı? TEK anahtar: sayfa, yasal sayfalar, konsol ve sunucu eylemi buna bakar.
 *
 * Kapalıyken form ve onu çağıran düğmeler çizilmez ("Yakında" yazar); submitKarayLead doğrudan çağrılsa da kayıt yazmaz,
 * e-posta göndermez, IP özeti çıkarmaz. Ortam değişkeni ya da tarihle açılmaz: açmak için bu satır `true` yapılır.
 * Açmadan önce yasal sayfaların (legal-public.ts) formu anlatan metni tamamlanmış olmalıdır.
 */
export const KARAY_LEADS_OPEN: boolean = false;
