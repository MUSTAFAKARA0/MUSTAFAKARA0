/**
 * Tutarın tam sayı kısmı, en çok 13 basamak. Yapıştırılan metinde sondaki kuruş (",00") atılır, yoksa tutar 100 katına çıkar;
 * tuşla yazarken (typed) virgül yok sayılır, kutudaki sayı kısalmaz.
 */
export const wholeDigits = (text: string, typed = false) =>
  (typed ? text : text.replace(/,\d{1,2}\D*$/, '')).replace(/\D/g, '').slice(0, 13).replace(/^0+(?=\d)/, '');
