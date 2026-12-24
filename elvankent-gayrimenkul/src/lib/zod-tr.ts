/**
 * KT-09 · Şemalarda özel mesajı olmayan Zod hataları İngilizce kalmasın.
 * Türkçe yerel ayar + sık görülen durumlar için kullanıcıya dönük kısa mesajlar. Yan etkili içe aktarma:
 * sunucu eylemleri (platform/actions.ts) ve istemcide Zod şeması çalıştıran form bileşenleri yükler (yalnız tr yerel ayarı). Şemadaki `error:` metinleri önceliklidir.
 */
import { z } from 'zod';
import tr from 'zod/v4/locales/tr.js';
import { trCevirici, type T } from '@/i18n/cekirdek';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';

type Issue = z.core.$ZodRawIssue;

/** Bilinen durumun kısa iletisi, `t`nin dilinde; bilinmeyen durumda undefined */
function ileti(iss: Issue, t: T<typeof DOGRULAMA.tr>): string | undefined {
  const i = iss as unknown as { code: string; origin?: string; minimum?: number | bigint; maximum?: number | bigint; format?: string; input?: unknown };
  if (i.code === 'invalid_type') {
    if (i.input === undefined || i.input === null) return t('zorunlu');
    return t('tur');
  }
  if (i.code === 'too_small' && i.origin === 'string') {
    return Number(i.minimum) <= 1 ? t('bos') : t('enAzKarakter', { n: String(i.minimum) });
  }
  if (i.code === 'too_big' && i.origin === 'string') return t('enFazlaKarakter', { n: String(i.maximum) });
  if (i.code === 'too_small' && i.origin === 'number') return t('enAzDeger', { deger: String(i.minimum) });
  if (i.code === 'too_big' && i.origin === 'number') return t('enCokDeger', { deger: String(i.maximum) });
  if (i.code === 'invalid_format') {
    if (i.format === 'email') return t('eposta');
    if (i.format === 'url') return t('webAdresi');
    if (i.format === 'uuid' || i.format === 'guid') return t('secimYenile');
    return t('bicim');
  }
  if (i.code === 'invalid_value') return t('secimListeden');
  return undefined;
}

const TR = trCevirici(DOGRULAMA);
/** Kalan durumlar (undefined) Türkçe yerel ayardan gelir */
export const zodMessageTr = (iss: Issue): string | undefined => ileti(iss, TR);

/**
 * Başka dilde çağrı başına ileti: `schema.safeParse(veri, { error: zodHatasi(t) })`. `z.config` süreç geneldir ve isteğe göre
 * DEĞİŞTİRİLMEZ (eşzamanlı istekler karışırdı). Şemadaki `error:` metinleri yine önceliklidir: şema da `t` ile kurulur.
 */
export const zodHatasi = (t: T<typeof DOGRULAMA.tr>) => (iss: Issue): string | undefined => ileti(iss, t) ?? (t.locale === 'tr' ? undefined : t('gecersiz'));

/**
 * Ayrıştırılmış bir sorunun iletisi istenen dilde: genel ileti (şemada `error:` yoksa z.config'in Türkçesi) çevrilir, şemanın
 * kendi metni aynen döner (şema zaten `t` ile kurulur).
 */
export function zodIletisi(issue: z.core.$ZodIssue, t: T<typeof DOGRULAMA.tr>): string {
  if (t.locale === 'tr') return issue.message;
  // Ayrıştırmadan sonra `input` taşınmaz: "zorunlu" ile "yanlış tür" iletiden ayırt edilir
  const olasi = [issue, { ...issue, input: '' }] as unknown as Issue[];
  const i = olasi.find((x) => ileti(x, TR) === issue.message);
  return i ? (ileti(i, t) ?? issue.message) : issue.message;
}

z.config({ ...tr(), customError: zodMessageTr });
