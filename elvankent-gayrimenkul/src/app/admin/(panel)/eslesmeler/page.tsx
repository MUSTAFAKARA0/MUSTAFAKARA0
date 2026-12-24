import { getT } from '#i18n';
import { ESLESME_MODULLERI } from '@/i18n/panel-moduller';
import { ESLESMELER } from '@/i18n/tr/panel/eslesmeler';
import Link from '@/components/common/intent-link';
import { Info, Sparkles } from 'lucide-react';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, EmptyPanel, Panel } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { MatchMarkButtons } from '@/components/admin/crm/match-mark-buttons';
import { getFormat } from '@/hooks/use-format';
import { cn, firstParam } from '@/lib/utils';
import { getMatchInbox, isMatchTab, MATCH_TABS, type MatchEventItem, type MatchTab } from '@/modules/crm/match-events';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePageContext } from '@/platform/auth/session';

export const generateMetadata = panelBasligi(ESLESMELER, 'baslik');

const TAB_PARAM: Record<string, MatchTab> = { yeni: 'new', iletildi: 'forwarded', ilgisiz: 'dismissed', pasif: 'stale' };
const PARAM_OF: Record<MatchTab, string> = { new: 'yeni', forwarded: 'iletildi', dismissed: 'ilgisiz', stale: 'pasif' };
type Cur = 'TRY' | 'USD' | 'EUR';

/**
 * P3-2 · Eşleşme kutusu. Yalnız KESİN eşleşmeler (bütçeye yakın sonuçlar müşteri kartında ayrı bölümde kalır). Liste
 * çağıranın yetkisiyle gelir: danışman yalnız görebildiği müşterilerin eşleşmelerini görür. İlk kurulumda geriye dönük
 * olay yoktur; mevcut uygun ilanlar müşterinin Kriterler sekmesinde görünür.
 */
export default async function MatchesPage({ searchParams }: PageProps<'/admin/eslesmeler'>) {
  const ctx = await requirePageContext('/admin/eslesmeler');
  const t = getT(ESLESMELER);
  const { formatNumber } = getFormat();
  const sp = await searchParams;
  const raw = firstParam(sp.durum);
  const tab: MatchTab = raw && Object.hasOwn(TAB_PARAM, raw) && isMatchTab(TAB_PARAM[raw]) ? TAB_PARAM[raw] : 'new';
  if (!ctx.can('leads.read')) {
    return (
      <>
        <AdminPageHeader title={t('baslik')} />
        <Panel>
          <EmptyPanel
            icon={Sparkles}
            title={t('yetkiYok')}
            description={t('yetkiYokAciklama')}
          />
        </Panel>
      </>
    );
  }
  const box = await getMatchInbox(ctx, tab);
  const canWrite = ctx.can('leads.update') && ctx.canUseFeature('match.core');

  return (
    <>
      <AdminPageHeader
        title={t('baslik')}
        description={t('aciklama')}
      />
      {box.locked || box.suspended || !box.available ? (
        <Panel>
          <EmptyPanel
            icon={Sparkles}
            title={t(box.locked ? 'paketteYok' : box.suspended ? 'askida' : 'kurulmadi')}
            description={t(box.locked ? 'paketteYokAciklama' : box.suspended ? 'askidaAciklama' : 'kurulmadiAciklama')}
            action={
              <Button asChild variant="outline">
                <Link href="/admin/musteriler">{t('musterilereGit')}</Link>
              </Button>
            }
          />
        </Panel>
      ) : (
        <>
          <nav aria-label={t('durumSecimi')} className="mb-4">
            <ul className="flex flex-wrap gap-2">
              {MATCH_TABS.map((sekme) => (
                <li key={sekme}>
                  <Link
                    href={`/admin/eslesmeler?durum=${PARAM_OF[sekme]}`}
                    aria-current={sekme === tab ? 'page' : undefined}
                    className={cn(
                      'inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-[13.5px] font-semibold transition focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none',
                      sekme === tab ? 'border-primary bg-primary-soft text-primary-ink' : 'border-border bg-surface hover:border-border-strong',
                    )}
                  >
                    {t(`durum.${sekme}`)}
                    <span className="numeric tabular-nums text-muted-foreground">{formatNumber(box.counts[sekme])}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {tab === 'forwarded' && (
            <p className="mb-3 flex items-start gap-2 text-[13px] text-muted-foreground">
              <Info aria-hidden className="mt-0.5 size-4 shrink-0" /> {t('beyan')}
            </p>
          )}
          <Panel>
            <PanelSozluk moduller={ESLESME_MODULLERI}>
              {box.items.length === 0 ? (
                <p className="py-8 text-center text-[13.5px] text-muted-foreground">{t(`bos.${tab}`)}</p>
              ) : (
                <ul className="divide-y divide-border" aria-label={t('liste', { durum: t(`durum.${tab}`) })}>
                  {box.items.map((m) => (
                    <MatchRow key={m.id} m={m} canWrite={canWrite && m.live} />
                  ))}
                </ul>
              )}
              {box.truncated && (
                <p className="mt-3 border-t border-border pt-3 text-[12.5px] text-muted-foreground">
                  {t('dahaVar', { gosterilen: formatNumber(box.items.length), toplam: formatNumber(box.counts[tab]) })}
                </p>
              )}
            </PanelSozluk>
          </Panel>
        </>
      )}
    </>
  );
}

function MatchRow({ m, canWrite }: { m: MatchEventItem; canWrite: boolean }) {
  const t = getT(ESLESMELER);
  const { formatNumber, formatPrice, formatRelativeDate } = getFormat();
  const money = (v: number | null, c: string) =>
    v === null ? t('fiyatYok') : ['TRY', 'USD', 'EUR'].includes(c) ? formatPrice(v, c as Cur) : `${formatNumber(v)} ${c}`;
  const priceChanged = m.priceAtMatch !== null && m.price !== null && m.reappearedAt !== null;
  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between" data-match={m.id}>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link href={`/admin/ilanlar/${m.propertyId}`} className="font-semibold hover:underline">
            {m.referenceNo}
          </Link>
          <span className="truncate text-[13.5px] text-muted-foreground">{m.propertyTitle}</span>
          {m.reappearedAt && m.live && <Badge variant="info">{t('yenidenUygun')}</Badge>}
          {!m.live && <Badge variant="neutral">{t('durum.stale')}</Badge>}
          {!m.live && m.status !== 'new' && <Badge variant={m.status === 'forwarded' ? 'info' : 'neutral'}>{t(`durum.${m.status}`)}</Badge>}
        </p>
        <p className="mt-1 text-[13px]">
          <Link href={`/admin/musteriler/${m.customerId}?sekme=kriterler`} className="font-medium hover:underline">
            {m.customerName}
          </Link>
          <span className="text-muted-foreground">
            {' · '}
            <span className="numeric">{money(m.price, m.currency)}</span>
            {priceChanged ? ` · ${t('eslesmeFiyati', { tutar: money(m.priceAtMatch, m.currency) })}` : ''}
            {' · '}
            {formatRelativeDate(m.reappearedAt ?? m.firstMatchedAt)}
          </span>
        </p>
      </div>
      <MatchMarkButtons
        criteriaId={m.criteriaId}
        propertyId={m.propertyId}
        status={m.status}
        version={m.version}
        canWrite={canWrite}
        label={`${m.referenceNo} · ${m.customerName}`}
      />
    </li>
  );
}
