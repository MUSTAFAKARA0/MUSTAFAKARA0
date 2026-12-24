import { z } from 'zod';
import { trCevirici, type T } from '@/i18n/cekirdek';
import { OTURUM } from '@/i18n/tr/panel/oturum';

type OturumT = T<typeof OTURUM.tr>;
const TR = /* @__PURE__ */ trCevirici(OTURUM);

/**
 * Uygulamanın şifre kuralı (şifre değiştirme, şifre sıfırlama ve davetle hesap etkinleştirme AYNI
 * kuralı kullanır): en az 10 karakter, harf ve rakam. Supabase Auth kendi politikasını (asgari
 * uzunluk, sızdırılmış şifre denetimi vb.) ayrıca uygular; bu kural onun ÜZERİNE eklenir.
 */
const KURALLAR = ['sifre.enAz', 'sifre.uzun', 'sifre.harfRakam', 'sifre.tekrar'] as const;
export const passwordSchema = z
  .string()
  .min(10, { error: TR('sifre.enAz') })
  .max(200, { error: TR('sifre.uzun') })
  .refine((v) => /[A-Za-zÇĞİÖŞÜçğıöşü]/.test(v) && /\d/.test(v), { error: TR('sifre.harfRakam') })
  .refine((v) => !/^(.)\1+$/.test(v), { error: TR('sifre.tekrar') });

/** Uyulmayan ilk kuralın iletisi, `t`nin dilinde */
export function passwordRuleMessage(error: z.ZodError, t: OturumT): string | undefined {
  const metin = error.issues[0]?.message;
  const kural = KURALLAR.find((k) => OTURUM.tr[k] === metin);
  return kural ? t(kural) : metin;
}

/** Supabase Auth'un şifre güncelleme hatasını kullanıcı mesajına çevirir */
export function authPasswordErrorMessage(message: string, t: OturumT = TR): string {
  return /same|different/i.test(message)
    ? t('sifre.farkli')
    : /weak|pwned|leaked|characters|short/i.test(message)
      ? t('sifre.zayif')
      : t('sifre.olmadi');
}
