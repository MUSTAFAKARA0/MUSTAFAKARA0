'use client';

import Link from '@/components/common/intent-link';
import { usePathname } from 'next/navigation';
import { Building2, CreditCard, Globe, Inbox, LayoutGrid, ScrollText, Settings, Users, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

const LINKS: { href: string; label: string; exact?: boolean; icon: LucideIcon }[] = [
  { href: '/platform', label: 'Genel bakış', exact: true, icon: LayoutGrid },
  { href: '/platform/organizasyonlar', label: 'Organizasyonlar', icon: Building2 },
  { href: '/platform/siteler', label: 'Web Siteleri', icon: Globe },
  { href: '/platform/talepler', label: 'KARAYS talepleri', icon: Inbox },
  { href: '/platform/planlar', label: 'Planlar ve abonelikler', icon: CreditCard },
  { href: '/platform/kullanicilar', label: 'Tüm kullanıcılar', icon: Users },
  { href: '/platform/kayitlar', label: 'Sistem kayıtları', icon: ScrollText },
  { href: '/platform/ayarlar', label: 'KARAYS ayarları', icon: Settings },
];

/** Konsol yan menüsü (Gün Işığı): etiketler ve adresler değişmedi; geçerli sayfa aria-current ile ve sol şeritle işaretlenir. */
export function PlatformNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Platform menüsü" className="k-nav">
      {LINKS.map((l) => {
        const active = l.exact ? pathname === l.href : pathname.startsWith(l.href);
        const Icon = l.icon;
        return (
          <Link key={l.href} href={l.href} aria-current={active ? 'page' : undefined} className={cn('k-nav__a')}>
            <Icon className="size-[18px] shrink-0" aria-hidden />
            <span>{l.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
