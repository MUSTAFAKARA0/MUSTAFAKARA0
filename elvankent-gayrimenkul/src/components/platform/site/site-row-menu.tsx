'use client';

import { useT } from '#i18n';
import { SITE_MENUSU } from '@/i18n/tr/konsol/site-menusu';
import Link from '@/components/common/intent-link';
import { Brush, ExternalLink, FileText, Globe, MoreHorizontal, Power, Search, Settings2, SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

/** Web Siteleri listesindeki hızlı işlemler (her biri Site Kontrol Merkezi'nin ilgili sekmesine gider) */
export function SiteRowMenu({ orgId, name, siteUrl, size = 'xs' }: { orgId: string; name: string; siteUrl: string | null; size?: 'xs' | 'sm' }) {
  const t = useT(SITE_MENUSU);
  const base = `/platform/siteler/${orgId}`;
  const items = [
    { href: base, label: t('ayarlar'), Icon: Settings2 },
    { href: `${base}/tema`, label: t('tema'), Icon: Brush },
    { href: `${base}/sayfalar`, label: t('sayfalar'), Icon: FileText },
    { href: `${base}/seo`, label: t('seo'), Icon: Search },
    { href: `${base}/alan-adi`, label: t('alanAdi'), Icon: Globe },
    { href: `${base}/ozellikler`, label: t('ozellikler'), Icon: SlidersHorizontal },
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size={size === 'xs' ? 'icon-xs' : 'icon-sm'} aria-label={t('diger', { ad: name })}>
          <MoreHorizontal />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="min-w-52">
        {siteUrl && (
          <>
            <DropdownMenuItem asChild>
              <a href={siteUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> {t('goruntule')}
              </a>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        {items.map(({ href, label, Icon }) => (
          <DropdownMenuItem key={href} asChild>
            <Link href={href}>
              <Icon /> {label}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild destructive>
          <Link href={`${base}#site-durumu`}>
            <Power /> {t('kapat')}
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
