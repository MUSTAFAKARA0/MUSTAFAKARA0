/** E-postadaki hesap bağlantısının sayfaları: tek kullanımlık kod adrestedir, bu adresler ölçüm servisine gönderilmez */
export function isAccountLinkUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  try {
    return new URL(url, 'http://x').pathname.startsWith('/admin/auth/');
  } catch {
    return url.includes('/admin/auth/');
  }
}
