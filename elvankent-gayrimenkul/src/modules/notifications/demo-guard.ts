/**
 * P2-0 · Demo / sentetik test ofisleri gerçek kişilere e-posta GÖNDERMEZ.
 * Demo işareti merkezi özellik kataloğundaki `org.demo` ofis hakkıdır (org_feature_grants). İşaretli ofiste yalnız RFC 2606
 * ayrılmış test alan adlarına (example.test, *.test, example.com/org/net, *.invalid, *.localhost) gönderim yapılabilir;
 * diğer alıcılar düşülür. Adres tek ve tam bir adres olmalıdır (virgül, boşluk, satır sonu, ikinci @ ile atlatılamaz).
 */
const LOCAL = "[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+";
const LABEL = '[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?';
const RESERVED = new RegExp(`^${LOCAL}@(?:${LABEL}\\.)*(?:(?:${LABEL}\\.)?(?:test|invalid|localhost|example)|example\\.(?:com|org|net))$`, 'i');

export function isReservedTestAddress(email: string): boolean {
  return typeof email === 'string' && email.length <= 254 && RESERVED.test(email);
}

export function filterDemoRecipients(isDemo: boolean, emails: readonly string[]): string[] {
  return isDemo ? emails.filter(isReservedTestAddress) : [...emails];
}
