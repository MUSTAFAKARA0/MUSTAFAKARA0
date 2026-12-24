'use client';

import { useT } from '#i18n';
import type { T } from '@/i18n/cekirdek';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import Link from '@/components/common/intent-link';
import { usePathname } from 'next/navigation';
import { Building2, CreditCard, Globe, Inbox, LayoutGrid, ScrollText, Settings, Users, type LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

const LINKS = (t: T<typeof KONSOL_KABUK.tr>): { href: string; label: string; exact?: boolean; icon: LucideIcon }[] => [
  { href: '/platform', label: t('bolum.genel'), exact: true, icon: LayoutGrid },
  { href: '/platform/organizasyonlar', label: t('bolum.organizasyonlar'), icon: Building2 },
  { href: '/platform/siteler', label: t('bolum.siteler'), icon: Globe },
  { href: '/platform/talepler', label: t('bolum.talepler'), icon: Inbox },
  { href: '/platform/planlar', label: t('bolum.planlar'), icon: CreditCard },
  { href: '/platform/kullanicilar', label: t('bolum.kullanicilar'), icon: Users },
  { href: '/platform/kayitlar', label: t('bolum.kayitlar'), icon: ScrollText },
  { href: '/platform/ayarlar', label: t('bolum.ayarlar'), icon: Settings },
];

/** Konsol yan menüsü (Gün Işığı): etiketler ve adresler değişmedi; geçerli sayfa aria-current ile ve sol şeritle işaretlenir. */
export function PlatformNav() {
  const t = useT(KONSOL_KABUK);
  const pathname = usePathname();
  return (
    <nav aria-label={t('menuAdi')} className="k-nav">
      {LINKS(t).map((l) => {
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
