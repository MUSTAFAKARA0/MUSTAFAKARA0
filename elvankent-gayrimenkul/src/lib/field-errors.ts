/** Sunucu işleminin alan hataları → alan başına ilk ileti (formda alanın altında gösterilir) */
export function firstFieldErrors(fieldErrors: Record<string, string[]> | undefined): Record<string, string> {
  return Object.fromEntries(Object.entries(fieldErrors ?? {}).map(([k, v]) => [k, v[0]]));
}

/**
 * Kayıt reddedilince ilk hatalı alana gider (hata alanı ekran dışında kalabilir). İşaret ekrana yansımış olmalıdır:
 * çağıran, hataları `flushSync` içinde yazar.
 */
export function focusFirstInvalid(root: HTMLElement | null): void {
  root?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
}
