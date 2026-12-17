'use client';

import Link from '@/components/common/intent-link';
import { usePathname } from 'next/navigation';
import { Building2, CreditCard, Globe, Inbox, LayoutGrid, ScrollText, Settings, Users, type LucideIcon } from 'lucide-react';

type Section = 'musteri' | 'platform';

const LINKS: { href: string; label: string; exact?: boolean; icon: LucideIcon; section: Section }[] = [
  { href: '/platform', label: 'Genel bakış', exact: true, icon: LayoutGrid, section: 'musteri' },
  { href: '/platform/organizasyonlar', label: 'Organizasyonlar', icon: Building2, section: 'musteri' },
  { href: '/platform/siteler', label: 'Web Siteleri', icon: Globe, section: 'musteri' },
  { href: '/platform/talepler', label: 'KARAYS talepleri', icon: Inbox, section: 'musteri' },
  { href: '/platform/planlar', label: 'Planlar ve abonelikler', icon: CreditCard, section: 'platform' },
  { href: '/platform/kullanicilar', label: 'Tüm kullanıcılar', icon: Users, section: 'platform' },
  { href: '/platform/kayitlar', label: 'Sistem kayıtları', icon: ScrollText, section: 'platform' },
  { href: '/platform/ayarlar', label: 'KARAYS ayarları', icon: Settings, section: 'platform' },
];

const SECTIONS: { key: Section; title: string }[] = [
  { key: 'musteri', title: 'Müşteriler' },
  { key: 'platform', title: 'Platform' },
];

/**
 * Konsol yan menüsü (lacivert çerçeve): etiketler, adresler ve sıra değişmedi; yalnız iki bölüm başlığı altında gruplanır.
 * Geçerli sayfa aria-current ile ve mavi dolguyla işaretlenir.
 */
export function PlatformNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Platform menüsü" className="k-nav">
      {SECTIONS.map((sec) => (
        <div key={sec.key} className="k-nav__sec">
          <p className="k-nav__title">{sec.title}</p>
          {LINKS.filter((l) => l.section === sec.key).map((l) => {
            const active = l.exact ? pathname === l.href : pathname.startsWith(l.href);
            const Icon = l.icon;
            return (
              <Link key={l.href} href={l.href} aria-current={active ? 'page' : undefined} className="k-nav__a">
                <Icon className="size-[18px] shrink-0" aria-hidden />
                <span>{l.label}</span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
