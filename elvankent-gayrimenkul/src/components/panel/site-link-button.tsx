import type { ComponentProps, ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SITE_ADDRESS_MISSING_HINT } from '@/modules/properties/site-links';

/**
 * Panelden ofis sitesindeki sayfaya bağlantı. `href` officeSiteHref ile üretilir; ofisin kendi adresi yoksa null gelir ve
 * düğme kapalı, nedeni ipucunda gösterilir (başka ofisin adresine giden bağlantı yazılmaz).
 */
export function SiteLinkButton({ href, children, ...props }: { href: string | null; children: ReactNode } & Pick<ComponentProps<typeof Button>, 'size' | 'variant'>) {
  if (!href)
    return (
      <Button {...props} disabled title={SITE_ADDRESS_MISSING_HINT}>
        <ExternalLink /> {children}
      </Button>
    );
  return (
    <Button asChild {...props}>
      <a href={href} target="_blank" rel="noopener noreferrer">
        <ExternalLink /> {children}
      </a>
    </Button>
  );
}
