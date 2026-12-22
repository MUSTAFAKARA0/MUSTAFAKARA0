import type { ComponentProps, ReactNode } from 'react';
import { ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { SITE_ADDRESS_MISSING_NOTE } from '@/modules/properties/site-links';

/**
 * Panelden ofis sitesindeki sayfaya bağlantı. `href` officeSiteHref ile üretilir; ofisin kendi adresi yoksa null gelir ve
 * düğme kapalı, nedeni hemen altında görünür yazıyla gösterilir (başka ofisin adresine giden bağlantı yazılmaz).
 */
export function SiteLinkButton({ href, children, ...props }: { href: string | null; children: ReactNode } & Pick<ComponentProps<typeof Button>, 'size' | 'variant'>) {
  if (!href)
    return (
      <span className="inline-flex flex-col items-center gap-0.5">
        <Button {...props} disabled>
          <ExternalLink /> {children}
        </Button>
        <span className="text-[12px] leading-tight text-muted-foreground">{SITE_ADDRESS_MISSING_NOTE}</span>
      </span>
    );
  return (
    <Button asChild {...props}>
      <a href={href} target="_blank" rel="noopener noreferrer">
        <ExternalLink /> {children}
      </a>
    </Button>
  );
}
