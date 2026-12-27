import type { Metadata } from 'next';
import Link from '@/components/common/intent-link';
import { Info, Sparkles } from 'lucide-react';
import { AdminPageHeader, EmptyPanel, Panel } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { MatchMarkButtons } from '@/components/admin/crm/match-mark-buttons';
import { formatNumber, formatPrice, formatRelativeDate } from '@/lib/format';
import { cn, firstParam } from '@/lib/utils';
import { getMatchInbox, isMatchTab, MATCH_TAB_LABELS, MATCH_TABS, type MatchEventItem, type MatchTab } from '@/modules/crm/match-events';
import { requireCustomerAreaPage, requirePageContext } from '@/platform/auth/session';

export const metadata: Metadata = { title: 'Eşleşmeler' };

const TAB_PARAM: Record<string, MatchTab> = { yeni: 'new', iletildi: 'forwarded', ilgisiz: 'dismissed', pasif: 'stale' };
const PARAM_OF: Record<MatchTab, string> = { new: 'yeni', forwarded: 'iletildi', dismissed: 'ilgisiz', stale: 'pasif' };
type Cur = 'TRY' | 'USD' | 'EUR';
const money = (v: number | null, c: string) =>
  v === null ? 'Fiyat yok' : ['TRY', 'USD', 'EUR'].includes(c) ? formatPrice(v, c as Cur) : `${formatNumber(v)} ${c}`;

const EMPTY: Record<MatchTab, string> = {
  new: 'Yeni eşleşme yok. Bir ilan ya da müşteri kriteri kesin olarak eşleştiğinde burada görünür.',
  forwarded: 'İletildi olarak işaretlenen eşleşme yok.',
  dismissed: 'İlgisiz olarak işaretlenen eşleşme yok.',
  stale: 'Pasif eşleşme yok. Fiyatı değişen, yayından kalkan ya da kriteri değişen eşleşmeler burada saklanır.',
};

/**
 * P3-2 · Eşleşme kutusu. Yalnız KESİN eşleşmeler (bütçeye yakın sonuçlar müşteri kartında ayrı bölümde kalır). Liste
 * çağıranın yetkisiyle gelir: danışman yalnız görebildiği müşterilerin eşleşmelerini görür. İlk kurulumda geriye dönük
 * olay yoktur; mevcut uygun ilanlar müşterinin Kriterler sekmesinde görünür.
 */
export default async function MatchesPage({ searchParams }: PageProps<'/admin/eslesmeler'>) {
  const ctx = await requirePageContext('/admin/eslesmeler');
  requireCustomerAreaPage(ctx);
  const sp = await searchParams;
  const raw = firstParam(sp.durum);
  const tab: MatchTab = raw && Object.hasOwn(TAB_PARAM, raw) && isMatchTab(TAB_PARAM[raw]) ? TAB_PARAM[raw] : 'new';
  if (!ctx.can('leads.read')) {
    return (
      <>
        <AdminPageHeader title="Eşleşmeler" />
        <Panel>
          <EmptyPanel
            icon={Sparkles}
            title="Bu sayfayı görme yetkiniz yok"
            description="Eşleşmeleri görmek için müşteri ve talep görüntüleme yetkisi gerekir."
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
        title="Eşleşmeler"
        description="Müşteri arama kriterleriyle ilanlarınızın kesin eşleşmeleri. Müşteriye otomatik mesaj gönderilmez; ilettiğinizi siz işaretlersiniz."
      />
      {box.locked || box.suspended || !box.available ? (
        <Panel>
          <EmptyPanel
            icon={Sparkles}
            title={box.locked ? 'KARAYS Match paketinizde yok' : box.suspended ? 'Eşleştirme şu anda kapalı' : 'Eşleşme kutusu henüz kurulmadı'}
            description={
              box.locked
                ? 'Eşleşme bildirimleri Profesyonel ve Kurumsal paketlerde. Müşterilerinizin arama kriterleri korunur.'
                : box.suspended
                  ? 'Abonelik ya da deneme süreniz bittiği için eşleştirme ve eşleşme kutusu şu anda kapalı. Aboneliği yenileyince kayıtlarınız olduğu gibi geri gelir.'
                  : 'İlgili güncelleme uygulandığında yeni eşleşmeler burada görünür. Uygun ilanlar müşterinin Kriterler sekmesinde görünmeye devam eder.'
            }
            action={
              <Button asChild variant="outline">
                <Link href="/admin/musteriler">Müşterilere git</Link>
              </Button>
            }
          />
        </Panel>
      ) : (
        <>
          <nav aria-label="Eşleşme durumu" className="mb-4">
            <ul className="flex flex-wrap gap-2">
              {MATCH_TABS.map((t) => (
                <li key={t}>
                  <Link
                    href={`/admin/eslesmeler?durum=${PARAM_OF[t]}`}
                    aria-current={t === tab ? 'page' : undefined}
                    className={cn(
                      'inline-flex min-h-10 items-center gap-2 rounded-full border px-4 text-[13.5px] font-semibold transition focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none',
                      t === tab ? 'border-primary bg-primary-soft text-primary-ink' : 'border-border bg-surface hover:border-border-strong',
                    )}
                  >
                    {MATCH_TAB_LABELS[t]}
                    <span className="numeric tabular-nums text-muted-foreground">{formatNumber(box.counts[t])}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
          {tab === 'forwarded' && (
            <p className="mb-3 flex items-start gap-2 text-[13px] text-muted-foreground">
              <Info aria-hidden className="mt-0.5 size-4 shrink-0" /> &ldquo;İletildi&rdquo; danışmanın beyanıdır; KARAYS müşteriye mesaj göndermez ve
              müşterinin gördüğünü bilmez.
            </p>
          )}
          <Panel>
            {box.items.length === 0 ? (
              <p className="py-8 text-center text-[13.5px] text-muted-foreground">{EMPTY[tab]}</p>
            ) : (
              <ul className="divide-y divide-border" aria-label={`${MATCH_TAB_LABELS[tab]} eşleşmeler`}>
                {box.items.map((m) => (
                  <MatchRow key={m.id} m={m} canWrite={canWrite && m.live} />
                ))}
              </ul>
            )}
            {box.truncated && (
              <p className="mt-3 border-t border-border pt-3 text-[12.5px] text-muted-foreground">
                En yeni {formatNumber(box.items.length)} eşleşme gösteriliyor ({formatNumber(box.counts[tab])} kayıttan). Eskileri işaretledikçe sıradakiler
                görünür.
              </p>
            )}
          </Panel>
        </>
      )}
    </>
  );
}

function MatchRow({ m, canWrite }: { m: MatchEventItem; canWrite: boolean }) {
  const priceChanged = m.priceAtMatch !== null && m.price !== null && m.reappearedAt !== null;
  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between" data-match={m.id}>
      <div className="min-w-0">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <Link href={`/admin/ilanlar/${m.propertyId}`} className="font-semibold hover:underline">
            {m.referenceNo}
          </Link>
          <span className="truncate text-[13.5px] text-muted-foreground">{m.propertyTitle}</span>
          {m.reappearedAt && m.live && <Badge variant="info">Yeniden uygun</Badge>}
          {!m.live && <Badge variant="neutral">Pasif</Badge>}
          {!m.live && m.status !== 'new' && <Badge variant={m.status === 'forwarded' ? 'info' : 'neutral'}>{MATCH_TAB_LABELS[m.status]}</Badge>}
        </p>
        <p className="mt-1 text-[13px]">
          <Link href={`/admin/musteriler/${m.customerId}?sekme=kriterler`} className="font-medium hover:underline">
            {m.customerName}
          </Link>
          <span className="text-muted-foreground">
            {' · '}
            <span className="numeric">{money(m.price, m.currency)}</span>
            {priceChanged ? ` · eşleşmedeki fiyat ${money(m.priceAtMatch, m.currency)}` : ''}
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
