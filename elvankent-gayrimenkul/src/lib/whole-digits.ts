/** Yazılan ya da yapıştırılan tutarın tam sayı kısmı; sondaki kuruş (",00") atılır, yoksa tutar 100 katına çıkar. En çok 13 basamak. */
export const wholeDigits = (text: string) => text.replace(/,\d{1,2}\D*$/, '').replace(/\D/g, '').slice(0, 13).replace(/^0+(?=\d)/, '');
