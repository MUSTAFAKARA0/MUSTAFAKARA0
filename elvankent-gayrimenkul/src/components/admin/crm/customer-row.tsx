import Link from '@/components/common/intent-link';
import { Badge } from '@/components/ui/badge';
import { formatDate, formatPhoneDisplay } from '@/lib/format';
import { LEAD_SOURCE_LABELS, LIFECYCLE_LABELS, LIFECYCLE_TONES } from '@/modules/crm/constants';
import type { CustomerListRow } from '@/modules/crm/customers';

/** Müşteri listesi satırı (Müşteriler ve Talep Radar listesi). owner: sorumlu adı; yalnız bütün kayıtları görene verilir */
export function CustomerRow({ c, owner }: { c: CustomerListRow; owner: string | null }) {
  return (
    <li>
      <Link href={`/admin/musteriler/${c.id}`} className="flex flex-col gap-1.5 px-5 py-4 transition hover:bg-surface-muted/50 sm:flex-row sm:items-center sm:gap-5 sm:px-6">
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-[15px] font-semibold">{c.fullName}</span>
            {c.stage && <Badge variant={LIFECYCLE_TONES[c.stage]}>{LIFECYCLE_LABELS[c.stage]}</Badge>}
            {c.anonymized && <Badge variant="warning">Anonim</Badge>}
          </span>
          <span className="numeric block truncate text-[13px] text-muted-foreground">{[c.phone ? formatPhoneDisplay(c.phone) : null, c.email].filter(Boolean).join(' · ')}</span>
          {c.tags.length > 0 && (
            <span className="mt-1 flex flex-wrap gap-1">
              {c.tags.slice(0, 4).map((t) => (
                <span key={t.id} className="rounded-full bg-surface-muted px-2 py-0.5 text-[11.5px] font-semibold text-muted-foreground">
                  {t.name}
                </span>
              ))}
            </span>
          )}
        </span>
        <span className="flex shrink-0 flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted-foreground">
          <span>{c.leads} talep</span>
          {owner && <span>{owner}</span>}
          {c.source && <span>{LEAD_SOURCE_LABELS[c.source]}</span>}
          <span>{formatDate(c.createdAt)}</span>
        </span>
      </Link>
    </li>
  );
}
