const BASE = 'http://site.invalid';

/** Tarayıcının çözeceği yol (".." ve "%2e%2e" uygulanmış); adres başka ana makineye gidiyorsa boş dize. Dönüş adresi bununla denetlenir. */
export function localPath(value: string): string {
  try {
    const url = new URL(value, BASE);
    return url.origin === BASE && !url.pathname.startsWith('//') ? url.pathname : '';
  } catch {
    return '';
  }
}
