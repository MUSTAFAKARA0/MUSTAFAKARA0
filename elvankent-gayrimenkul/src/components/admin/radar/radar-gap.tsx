import { getT } from '#i18n';
import Link from '@/components/common/intent-link';
import { BarChart3, Building2, SearchX, Users } from 'lucide-react';
import { EmptyPanel, Panel, StatCard, TableWrap, Th, td } from '@/components/panel/ui';
import { getFormat } from '@/hooks/use-format';
import { TALEP_RADAR } from '@/i18n/tr/panel/talep-radar';
import { cn } from '@/lib/utils';
import { getDemandGap, type RadarResult } from '@/modules/crm/radar';
import { RADAR_K, RADAR_RANGE_TEXT, gapListingText, gapReasonText, gapShare, type RadarGap, type RadarT } from '@/modules/crm/radar-shared';
import { gapListingHref, radarGapView, radarHref, radarRpcFilters, type RadarGapView, type RadarQuery } from '@/modules/crm/radar-view';
import type { OrgContext } from '@/platform/auth/session';
import { CountText } from './radar-sections';

/**
 * P5-3 · Talep Radar boşluk bölümleri (sunucu bileşenleri): "Karşılanmamış talep" (M-14) ve "En çok aranan ilanlar" (M-15).
 * Veri ayrı RPC'den (crm_radar_gap) ve sayfadan BAĞIMSIZ yüklenir (Suspense); bu bölümdeki hata yalnız bu bölümü etkiler, süzgeç
 * ve bölüm gezinmesi çalışmaya devam eder. Sayılar yalnız veritabanı çıktısından yazılır (k = 5); müşteri adı / kimliği yoktur.
 */
export async function RadarGapSection({ ctx, q, visibility }: { ctx: OrgContext; q: RadarQuery; visibility: string }) {
  let res: RadarResult<RadarGap>;
  try {
    res = await getDemandGap(ctx, radarRpcFilters(q.filters));
  } catch {
    // Beklenmeyen hata (ağ, ayrıştırma): yalnız bu bölüm "yüklenemedi" der
    res = { data: null, error: 'failed' };
  }
  const view = radarGapView(res.error);
  if (view !== 'ok' || !res.data) return <RadarGapState view={view === 'ok' ? 'failed' : view} q={q} />;
  return q.section === 'ilanlar' ? (
    <RadarGapListings data={res.data} visibility={visibility} />
  ) : (
    <RadarGapRegions data={res.data} q={q} visibility={visibility} />
  );
}

/** Bölüm yüklenirken (Suspense yedeği): sekmenin kalanı hemen görünür */
export function RadarGapSkeleton({ q }: { q: RadarQuery }) {
  const t = getT(TALEP_RADAR);
  return (
    <div role="status" aria-live="polite" className="space-y-4" data-radar-gap="loading">
      <p className="text-[13px] text-muted-foreground">
        {t('bosluk.bekleyin', { is: q.section === 'ilanlar' ? t('bosluk.ilanlarHesaplaniyor') : t('bosluk.hesaplaniyor') })}
      </p>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3" aria-hidden>
        <div className="h-28 animate-pulse rounded-2xl bg-surface-muted motion-reduce:animate-none" />
        <div className="h-28 animate-pulse rounded-2xl bg-surface-muted motion-reduce:animate-none" />
      </div>
      <div className="h-48 animate-pulse rounded-2xl bg-surface-muted motion-reduce:animate-none" aria-hidden />
    </div>
  );
}

const durumlar = (t: RadarT): Record<Exclude<RadarGapView, 'ok'>, { title: string; text: string }> => ({
  pending: {
    title: t('bosluk.bekleyen'),
    text: t('bosluk.bekleyenAciklama'),
  },
  upgrade: {
    title: t('bosluk.matchGerekli'),
    text: t('bosluk.matchGerekliAciklama'),
  },
  forbidden: { title: t('bosluk.yetkiYok'), text: t('bosluk.yetkiYokAciklama') },
  suspended: { title: t('bosluk.askida'), text: t('bosluk.askidaAciklama') },
  too_broad: {
    title: t('bosluk.genis'),
    text: t('bosluk.genisAciklama'),
  },
  invalid_filter: { title: t('suzgecGecersiz'), text: t('suzgecGecersizAciklama') },
  failed: {
    title: t('bosluk.yuklenemedi'),
    text: t('bosluk.yuklenemediAciklama'),
  },
});

export function RadarGapState({ view, q }: { view: Exclude<RadarGapView, 'ok'>; q: RadarQuery }) {
  const t = getT(TALEP_RADAR);
  const s = durumlar(t)[view];
  const action =
    view === 'too_broad' && q.filters.scope !== 'mine' ? (
      <Link href={radarHref(q, { kapsam: 'benim' })} className="text-[13px] font-semibold text-primary-ink underline-offset-4 hover:underline">
        {t('bosluk.benimle')}
      </Link>
    ) : undefined;
  return (
    <Panel>
      <div role={view === 'failed' ? 'alert' : 'status'} data-radar-gap={view}>
        <EmptyPanel icon={view === 'upgrade' ? BarChart3 : SearchX} title={s.title} description={s.text} action={action} />
      </div>
    </Panel>
  );
}

function GapNotes({ asOf, visibility, listings }: { asOf: string; visibility: string; listings?: boolean }) {
  const t = getT(TALEP_RADAR);
  const { formatDateTime } = getFormat();
  return (
    <ul aria-label={t('okumaNotlari')} className="mt-6 space-y-1 rounded-xl bg-surface-muted/60 px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
      <li>
        <strong className="font-semibold text-foreground/80">{t('bosluk.tamBaslik')}</strong> {t('bosluk.tamNot')}
      </li>
      <li>
        <strong className="font-semibold text-foreground/80">{t('referansZamani')}</strong> {t('bosluk.referans', { zaman: formatDateTime(asOf) })}
      </li>
      <li>
        <strong className="font-semibold text-foreground/80">{t('gorunurlugunuz')}</strong> {visibility}
      </li>
      <li>
        <strong className="font-semibold text-foreground/80">{t('not.gizliBaslik', { k: RADAR_K })}</strong> {t('bosluk.gizliNot', { n: RADAR_K - 1 })}
      </li>
      {listings ? (
        <li>
          <strong className="font-semibold text-foreground/80">{t('bosluk.ilanBaslik')}</strong> {t('bosluk.ilanNot')}
        </li>
      ) : (
        <li>
          <strong className="font-semibold text-foreground/80">{t('bosluk.bolgeBaslik')}</strong> {t('bosluk.bolgeNot')}
        </li>
      )}
    </ul>
  );
}

export function RadarGapRegions({ data, q, visibility }: { data: RadarGap; q: RadarQuery; visibility: string }) {
  const t = getT(TALEP_RADAR);
  const { formatDecimal, formatNumber } = getFormat();
  const level = data.meta.level;
  const childLabel = level === 'city' ? t('duzey.city') : level === 'district' ? t('duzey.district') : t('duzey.neighborhood');
  const drill = (id: number) =>
    level === 'city' ? radarHref(q, { il: String(id), ilce: null }) : level === 'district' ? radarHref(q, { ilce: String(id) }) : null;
  const share = gapShare(data.totals);
  return (
    <div className="space-y-6" data-radar-gap="ok">
      <section aria-labelledby="radar-bosluk-kartlar" className="space-y-3">
        <h2 id="radar-bosluk-kartlar" className="sr-only">
          {t('bosluk.ozet')}
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
          <StatCard
            label={t('etkinMusteri')}
            value={<CountText cell={data.totals.active} />}
            icon={Users}
            tone="primary"
            hint={t('bosluk.etkinIpucu')}
          />
          <StatCard
            label={t('bosluk.eslesmeyen')}
            value={<CountText cell={data.totals.unmet} />}
            icon={SearchX}
            hint={
              share === null
                ? t('bosluk.eslesmeyenIpucu')
                : t('bosluk.payi', { oran: formatDecimal(share, {}) })
            }
          />
        </div>
      </section>
      <Panel
        title={
          level === 'city'
            ? t('bosluk.illereGore')
            : level === 'district'
              ? t('bosluk.ilcelereGore')
              : t('bosluk.mahallelereGore')
        }
        description={t('bosluk.bolgeAciklama')}
        bodyClassName="p-0 sm:p-0"
      >
        {data.regions.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13.5px] text-muted-foreground sm:px-6">{t('bosluk.bolgeBos')}</p>
        ) : (
          <TableWrap caption={t('bosluk.tablo')} zebra className="[&_table]:min-w-0 [&_td]:px-3 [&_th]:px-3 sm:[&_td]:px-4 sm:[&_th]:px-4">
            <thead className="border-b border-border bg-surface-muted/50">
              <tr>
                <Th>{childLabel}</Th>
                <Th className="text-right whitespace-normal">
                  {t('talepSutunu')} <span className="block text-[11px] font-semibold tracking-normal normal-case">{t('tekilMusteri')}</span>
                </Th>
                <Th className="text-right whitespace-normal">{t('bosluk.karsilanmamis')}</Th>
                <Th className="text-right whitespace-normal">
                  {t('arzSutunu')} <span className="block text-[11px] font-semibold tracking-normal normal-case">{t('yayindakiIlan')}</span>
                </Th>
                <Th className="whitespace-normal">{t('bosluk.neden')}</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.regions.map((r) => {
                const href = !r.demand.suppressed ? drill(r.id) : null;
                const name = r.name ?? `#${r.id}`;
                return (
                  <tr key={r.id}>
                    <th scope="row" className={cn(td, 'text-left font-semibold')}>
                      {href ? (
                        <Link href={href} className="hover:underline">
                          {name}
                        </Link>
                      ) : (
                        name
                      )}
                    </th>
                    <td className={cn(td, 'text-right')}>
                      <CountText cell={r.demand} />
                    </td>
                    <td className={cn(td, 'text-right')}>
                      <CountText cell={r.unmet} className="font-semibold" />
                    </td>
                    <td className={cn(td, 'numeric text-right')}>{formatNumber(r.supply)}</td>
                    <td className={cn(td, 'text-[12.5px] text-muted-foreground')}>{gapReasonText(r, t) || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </Panel>
      <GapNotes asOf={data.meta.as_of} visibility={visibility} />
    </div>
  );
}

export function RadarGapListings({ data, visibility }: { data: RadarGap; visibility: string }) {
  const t = getT(TALEP_RADAR);
  return (
    <div className="space-y-6" data-radar-gap="ok">
      <Panel
        title={t('bolum.ilanlar')}
        description={t('ilanlar.aciklama', { n: data.meta.listing_limit })}
        bodyClassName="p-0 sm:p-0"
      >
        {data.listings.length === 0 ? (
          <EmptyPanel
            icon={Building2}
            title={t('ilanlar.bos')}
            description={t('ilanlar.bosAciklama')}
          />
        ) : (
          <TableWrap caption={t('bolum.ilanlar')} zebra className="[&_table]:min-w-0 [&_td]:px-3 [&_th]:px-3 sm:[&_td]:px-4 sm:[&_th]:px-4">
            <thead className="border-b border-border bg-surface-muted/50">
              <tr>
                <Th>{t('ilan')}</Th>
                <Th className="whitespace-normal">{t('konum')}</Th>
                <Th className="text-right whitespace-normal">
                  {t('ilanlar.tamEslesen')} <span className="block text-[11px] font-semibold tracking-normal normal-case">{t('tekilMusteri')}</span>
                </Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.listings.map((l) => (
                <tr key={l.id}>
                  <th scope="row" className={cn(td, 'max-w-80 text-left')}>
                    <Link href={gapListingHref(l.id)} className="block truncate font-semibold hover:underline" title={t('ilanlar.uygunMusteriler', { baslik: l.title })}>
                      {l.title}
                    </Link>
                    <span className="mt-0.5 block text-[12.5px] font-normal text-muted-foreground">{l.reference_no}</span>
                  </th>
                  <td className={cn(td, 'text-[13px] text-muted-foreground')}>{[l.district, l.neighborhood].filter(Boolean).join(' / ') || l.city || '—'}</td>
                  <td className={cn(td, 'text-right')}>
                    {l.customers.suppressed || l.customers.customers === null ? (
                      <span className="text-[12.5px] font-medium text-muted-foreground" title={t('ilanlar.gizliIpucu', { n: RADAR_K - 1 })}>
                        {RADAR_RANGE_TEXT}
                      </span>
                    ) : (
                      <span className="numeric font-semibold">{gapListingText(l.customers, t.locale)}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Panel>
      <GapNotes asOf={data.meta.as_of} visibility={visibility} listings />
    </div>
  );
}
