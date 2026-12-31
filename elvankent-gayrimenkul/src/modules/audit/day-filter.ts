/**
 * Konsol › Sistem kayıtları gün süzgeci. Kayıtlar her gün artar; süzgeçsiz açılış bütün zamanları tarar. Bu yüzden seçim
 * yapılmamışsa son 30 gün gösterilir; "Tüm zamanlar" yalnız açıkça seçilirse (tarih=tumu) uygulanır.
 */
export const AUDIT_DAYS = [1, 7, 30, 90] as const;
export const AUDIT_DEFAULT_DAYS = 30;
export const AUDIT_ALL_DAYS = 'tumu';

/** Adresteki değer → gün sayısı; undefined = bütün zamanlar. Tanınmayan değer varsayılana döner. */
export function auditDays(param: string | undefined): number | undefined {
  if (param === AUDIT_ALL_DAYS) return undefined;
  return AUDIT_DAYS.find((d) => String(d) === param) ?? AUDIT_DEFAULT_DAYS;
}

export const auditDaysLabel = (days: number | undefined): string => (days === undefined ? 'Tüm zamanlar' : days === 1 ? 'Son 24 saat' : `Son ${days} gün`);
