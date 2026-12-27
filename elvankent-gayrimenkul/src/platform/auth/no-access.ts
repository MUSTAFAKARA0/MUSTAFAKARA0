/**
 * Hiçbir etkin ofise giremeyen kişiye gösterilen açıklama; giriş ekranı ve "erişim yok" sayfası aynı kuralı kullanır.
 * Yalnız kişinin KENDİ etkin üyeliklerinin ofis durumu verilir (şifre doğrulandıktan sonra okunur); ofis adı yazılmaz.
 */

/** Üyeliklerin hepsi kapalı ofisteyse true. Üyelik yoksa ya da bir ofisin durumu okunamadıysa kesin bilinmez: false. */
export function allOfficesClosed(orgStatuses: readonly (string | null | undefined)[]): boolean {
  return orgStatuses.length > 0 && orgStatuses.every((s) => Boolean(s) && s !== 'active');
}

/** Giriş ekranındaki tek cümle; kesin değilse bütün olasılıklar yazılır */
export function noAccessMessage(orgStatuses: readonly (string | null | undefined)[]): string {
  return allOfficesClosed(orgStatuses)
    ? 'Bağlı olduğunuz ofisin hesabı şu anda kapalı; bu yüzden panel açılmıyor. Bilgi için ofis yöneticinizle görüşün.'
    : 'Hesabınız bir ofise bağlı değil, üyeliğiniz devre dışı bırakılmış ya da ofis kapatılmış olabilir. Ofis yöneticinizle görüşün.';
}
