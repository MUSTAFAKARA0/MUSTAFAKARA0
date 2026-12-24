import { getT } from '#i18n';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { KONSOL_DURUM } from '@/i18n/tr/konsol/durum';
import { KONSOL_OFISLER } from '@/i18n/tr/konsol/ofisler';
import Link from '@/components/common/intent-link';
import { TableWrap, Td, Th, Tr } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { StatusBadge } from '@/components/platform/status-badge';
import { getFormat } from '@/hooks/use-format';
import { cn } from '@/lib/utils';
import { subscriptionLabels } from '@/modules/platform/queries';
import type { CustomerRow } from '@/modules/platform/customers';

/** KARAY müşteri listesi (FAZ 1): müşteri durumu, kurulum, sahip, site ve alan adı tek satırda */
export function OrgTable({ orgs, plans }: { orgs: CustomerRow[]; plans: Map<string, string> }) {
  const t = getT(KONSOL_OFISLER);
  const { formatNumber, formatRelativeDate } = getFormat();
  const siteLabel: Record<CustomerRow['siteStatus'], string> = etiketHaritasi(KONSOL_OFISLER, 'site', t);
  const invitationLabel: Record<string, string> = etiketHaritasi(KONSOL_OFISLER, 'davet', t);
  const subscriptions = subscriptionLabels(getT(KONSOL_DURUM));
  // Müşteri ofisleri KARAY'ın müşterileridir; en eski kayıt "İlk ofis" olarak işaretlenir
  const firstCustomerId = [...orgs].sort((a, b) => a.created_at.localeCompare(b.created_at))[0]?.id;
  return (
    <TableWrap caption={t('tablo')} zebra cards className="k-tw lg:[&_td]:px-2.5 lg:[&_th]:px-2.5 lg:[&_td:last-child]:pr-5 lg:[&_th:last-child]:pr-5 [&_table]:min-w-[980px] max-sm:[&_table]:min-w-0">
      <thead role="rowgroup" className="border-b border-border bg-surface-muted/50">
        <Tr>
          <Th>{t('sutun.musteri')}</Th>
          <Th>{t('sutun.durum')}</Th>
          <Th>{t('sutun.kurulum')}</Th>
          <Th>{t('sutun.sahip')}</Th>
          <Th className="whitespace-nowrap">{t('sutun.site')}</Th>
          <Th>{t('sutun.plan')}</Th>
          <Th className="text-right">{t('sutun.ilan')} <span className="font-normal">{t('sutun.yayinda')}</span></Th>
          <Th className="whitespace-normal">{t('sutun.etkinlik')}</Th>
        </Tr>
      </thead>
      <tbody role="rowgroup" className="divide-y divide-border">
        {orgs.map((o) => {
          const sub = o.subscription_status ? subscriptions[o.subscription_status] : null;
          return (
            <Tr key={o.id} className="hover:bg-surface-muted/40 max-sm:py-3" data-customer-status={o.customer.key}>
              <Td label={t('sutun.musteri')} className="max-w-72 min-w-[190px]">
                <Link href={`/platform/organizasyonlar/${o.id}`} className="block truncate font-semibold hover:underline" title={o.name}>
                  {o.name}
                </Link>
                {o.id === firstCustomerId && (
                  <Badge variant="primary-soft" className="my-1 block w-fit">
                    {t('ilkOfis')}
                  </Badge>
                )}
                <p className="truncate text-[12.5px] text-muted-foreground">
                  {o.slug} · {formatRelativeDate(o.created_at)}
                </p>
              </Td>
              <Td className={cn('max-w-64')} label={t('sutun.durum')}>
                <StatusBadge status={o.customer.key} label={o.customer.label} />
                {o.customer.issues.length > 0 && (
                  <ul className="mt-1 space-y-0.5 text-[12px] whitespace-nowrap text-danger">
                    {o.customer.issues.map((i) => (
                      <li key={i}>{i}</li>
                    ))}
                  </ul>
                )}
              </Td>
              <Td label={t('sutun.kurulum')}>
                <span className="numeric text-[13px] font-semibold">
                  {o.progress.done}/{o.progress.total}
                </span>
                <span className="mt-1 block h-1.5 w-20 overflow-hidden rounded-full bg-surface-muted" aria-hidden>
                  <span className="block h-full rounded-full bg-primary" style={{ width: `${o.progress.percent}%` }} />
                </span>
              </Td>
              <Td className={cn('max-w-40')} label={t('sutun.sahip')}>
                <p className="truncate text-[13px]">{o.ownerEmail ?? '—'}</p>
                {o.ownerPending && <p className="text-[12px] text-muted-foreground">{invitationLabel[o.invitationStatus ?? 'not_sent'] ?? t('davet.etkinDegil')}</p>}
              </Td>
              <Td className={cn('max-w-48')} label={t('sutun.site')}>
                <p className="text-[13px] whitespace-nowrap">{siteLabel[o.siteStatus]}</p>
                <p className="truncate text-[12px] text-muted-foreground">
                  {o.publishedVersion > 0 ? `v${o.publishedVersion}` : t('yayinlanmadi')} · {o.primary_domain ?? (o.domainsWaiting > 0 ? t('alanAdiBekliyor', { n: o.domainsWaiting }) : t('alanAdiYok'))}
                </p>
              </Td>
              <Td label={t('sutun.plan')}>
                <span className="block font-medium">{o.plan_id ? (plans.get(o.plan_id) ?? o.plan_id) : '—'}</span>
                {sub && (
                  <Badge variant={sub.tone} className="mt-1 block w-fit">
                    {sub.label}
                  </Badge>
                )}
              </Td>
              <Td className={cn('numeric text-right')} label={t('sutun.ilanYayinda')}>
                {formatNumber(Number(o.property_count))} <span className="text-muted-foreground">({formatNumber(Number(o.published_count))})</span>
              </Td>
              <Td className={cn('whitespace-nowrap text-muted-foreground')} label={t('sutun.etkinlik')}>{o.last_activity_at ? formatRelativeDate(o.last_activity_at) : '—'}</Td>
            </Tr>
          );
        })}
      </tbody>
    </TableWrap>
  );
}
