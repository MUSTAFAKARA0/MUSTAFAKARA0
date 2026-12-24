import { getT } from '#i18n';
import { Breadcrumbs, type Crumb } from '@/components/common/breadcrumbs';
import { CERCEVE } from '@/i18n/tr/site/cerceve';
import type { Tenant } from '@/platform/tenant/tenant';

export function PageHeader({
  tenant,
  title,
  description,
  crumbs,
  eyebrow,
  children,
}: {
  tenant: Tenant;
  title: string;
  description?: React.ReactNode;
  crumbs: Crumb[];
  eyebrow?: string;
  children?: React.ReactNode;
}) {
  // 2027: açık bantta büyük başlık; açıklama geniş ekranda sağ sütunda ofis rengi çizgisiyle (temalar .page-head kancasıyla değiştirir)
  return (
    <div className="page-head border-b border-border bg-surface-muted/60">
      <div className="container-page pt-7 pb-12 sm:pt-9 sm:pb-16">
        <Breadcrumbs tenant={tenant} items={[{ name: getT(CERCEVE)('anaSayfa'), path: '/' }, ...crumbs]} />
        <div className={`mt-10 grid gap-6 ${description ? 'lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:items-end lg:gap-16' : ''}`}>
          <div className="min-w-0">
            {eyebrow && <p className="eyebrow mb-3">{eyebrow}</p>}
            <h1 className="max-w-4xl font-display text-[clamp(2rem,5.6vw,4.5rem)] leading-[1.03] tracking-[-0.025em] text-balance [overflow-wrap:break-word] hyphens-auto text-foreground">{title}</h1>
          </div>
          {description && <div className="max-w-xl border-l-2 border-primary pl-5 text-[16px] leading-relaxed text-pretty text-muted-foreground sm:text-[17px]">{description}</div>}
        </div>
        {children}
      </div>
    </div>
  );
}
