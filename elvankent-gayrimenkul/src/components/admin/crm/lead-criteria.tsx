'use client';

import Link from '@/components/common/intent-link';
import { useState } from 'react';
import { useT } from '#i18n';
import { ListPlus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { CriteriaTaxonomy } from '@/components/crm/criteria-fields';
import { CriteriaEditor } from '@/components/admin/crm/criteria-editor';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { KRITER } from '@/i18n/tr/ortak/kriter';
import { TALEP_EKRANI } from '@/i18n/tr/panel/talep-ekrani';
import { CRITERIA_STATUS_TONES, type CriteriaInput, type CriteriaStatus } from '@/modules/crm/criteria-schema';

/**
 * P2-D · Talep detayında arama kriterleri: bu talepten oluşturulanlar ve kullanıcı onaylı dönüştürme. Talebin serbest metin bütçe
 * ve konum bilgisi tahminle çevrilmez; düzenleyicide başlangıç değeri ve referans olarak gösterilir, kullanıcı onaylayıp kaydeder.
 */
export function LeadCriteria({
  leadId,
  customerId,
  items,
  initial,
  reference,
  taxonomy,
  canCreate,
}: {
  leadId: string;
  customerId: string;
  items: { id: string; title: string | null; summary: string; status: CriteriaStatus }[];
  initial: CriteriaInput;
  reference: { label: string; value: string }[];
  taxonomy: CriteriaTaxonomy;
  canCreate: boolean;
}) {
  const t = useT(TALEP_EKRANI);
  const durumlar = etiketHaritasi(KRITER, 'durum', useT(KRITER));
  const [open, setOpen] = useState<number | null>(null);
  return (
    <div className="space-y-3">
      {items.length === 0 ? (
        <p className="text-[13.5px] text-muted-foreground">{t('kriterYok')}</p>
      ) : (
        <ul className="space-y-2">
          {items.map((c, i) => (
            <li key={c.id} className="flex items-start justify-between gap-3 rounded-xl border border-border px-3 py-2.5">
              <span className="min-w-0">
                <span className="block truncate text-[14px] font-semibold">{c.title ?? t('kriterNo', { no: i + 1 })}</span>
                <span className="block text-[12.5px] text-muted-foreground">{c.summary}</span>
              </span>
              <Badge variant={CRITERIA_STATUS_TONES[c.status]}>{durumlar[c.status]}</Badge>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        {canCreate && (
          <Button size="sm" variant="soft" onClick={() => setOpen(Date.now())}>
            <ListPlus /> {t('kritereDonustur')}
          </Button>
        )}
        <Button asChild size="sm" variant="ghost">
          <Link href={`/admin/musteriler/${customerId}?sekme=kriterler`}>{t('tumKriterler')}</Link>
        </Button>
      </div>
      {open && (
        <CriteriaEditor
          key={open}
          open
          onClose={() => setOpen(null)}
          customerId={customerId}
          leadId={leadId}
          criteriaId={null}
          version={null}
          initial={initial}
          taxonomy={taxonomy}
          reference={reference}
        />
      )}
    </div>
  );
}
