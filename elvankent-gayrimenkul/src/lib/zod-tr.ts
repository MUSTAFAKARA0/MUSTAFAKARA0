/**
 * KT-09 · Şemalarda özel mesajı olmayan Zod hataları İngilizce kalmasın.
 * Türkçe yerel ayar + sık görülen durumlar için kullanıcıya dönük kısa mesajlar. Yan etkili içe aktarma:
 * sunucu eylemleri (platform/actions.ts) ve istemcide Zod şeması çalıştıran form bileşenleri yükler (yalnız tr yerel ayarı). Şemadaki `error:` metinleri önceliklidir.
 */
import { z } from 'zod';
import tr from 'zod/v4/locales/tr.js';

type Issue = z.core.$ZodRawIssue;

export function zodMessageTr(iss: Issue): string | undefined {
  const i = iss as unknown as { code: string; origin?: string; minimum?: number | bigint; maximum?: number | bigint; format?: string; input?: unknown };
  if (i.code === 'invalid_type') {
    if (i.input === undefined || i.input === null) return 'Bu alan zorunludur.';
    return 'Girilen değer beklenen türde değil.';
  }
  if (i.code === 'too_small' && i.origin === 'string') {
    return Number(i.minimum) <= 1 ? 'Bu alan boş bırakılamaz.' : `En az ${i.minimum} karakter girin.`;
  }
  if (i.code === 'too_big' && i.origin === 'string') return `En fazla ${i.maximum} karakter girebilirsiniz.`;
  if (i.code === 'too_small' && i.origin === 'number') return `Değer en az ${i.minimum} olmalıdır.`;
  if (i.code === 'too_big' && i.origin === 'number') return `Değer en çok ${i.maximum} olabilir.`;
  if (i.code === 'invalid_format') {
    if (i.format === 'email') return 'Geçerli bir e-posta adresi girin.';
    if (i.format === 'url') return 'Geçerli bir web adresi girin.';
    if (i.format === 'uuid' || i.format === 'guid') return 'Geçersiz seçim; sayfayı yenileyip tekrar deneyin.';
    return 'Girilen değer beklenen biçimde değil.';
  }
  if (i.code === 'invalid_value') return 'Geçersiz seçim; listeden bir değer seçin.';
  return undefined; // kalan durumlar Türkçe yerel ayardan
}

z.config({ ...tr(), customError: zodMessageTr });
