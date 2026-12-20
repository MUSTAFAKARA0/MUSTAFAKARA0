/**
 * Menü öğesinin etkin (geçerli sayfa) sayılıp sayılmadığı (saf fonksiyon; birim testli).
 *
 * Karar kiracı iç öneki (`/t/{anahtar}`) ayıklanmış yolla verilir: ISR ile üretilen bölge/ilan/blog
 * detayında sunucu iç yolu, tarayıcı dış yolu görür; ikisi aynı etkin öğeyi ve aynı
 * `aria-current` değerini üretmelidir (aksi hâlde React #418).
 */
import { stripTenantPrefix } from '@/platform/tenant/public-path';
import type { NavItem } from '@/site-config/nav';

export function isNavItemActive(pathname: string, item: NavItem): boolean {
  const path = stripTenantPrefix(pathname);
  return (item.match ?? [item.href]).some((m) => path === m || path.startsWith(`${m}-`) || path.startsWith(`${m}/`));
}

/** Masaüstü menüde üst öğe, kendisi ya da alt öğelerinden biri etkinse etkin görünür. */
export function isNavItemOrChildActive(pathname: string, item: NavItem): boolean {
  return isNavItemActive(pathname, item) || (item.children ?? []).some((c) => isNavItemActive(pathname, c));
}
