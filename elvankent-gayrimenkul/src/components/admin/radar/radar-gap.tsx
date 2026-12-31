import Link from '@/components/common/intent-link';
import { BarChart3, Building2, SearchX, Users } from 'lucide-react';
import { EmptyPanel, Panel, StatCard, TableWrap, Th, td } from '@/components/panel/ui';
import { formatDateTime, formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import { getDemandGap, type RadarResult } from '@/modules/crm/radar';
import { RADAR_K, RADAR_RANGE_TEXT, gapListingText, gapReasonText, gapShare, type RadarGap } from '@/modules/crm/radar-shared';
import { gapListingHref, radarGapView, radarHref, radarRpcFilters, type RadarGapView, type RadarQuery } from '@/modules/crm/radar-view';
import type { OrgContext } from '@/platform/auth/session';
import { CountText, SuppressedNote, cardHref, cardValue, type RadarListLink } from './radar-sections';

/**
 * P5-3 · Talep Radar boşluk bölümleri (sunucu bileşenleri): "Karşılanmamış talep" (M-14) ve "En çok aranan ilanlar" (M-15).
 * Veri ayrı RPC'den (crm_radar_gap) ve sayfadan BAĞIMSIZ yüklenir (Suspense); bu bölümdeki hata yalnız bu bölümü etkiler, süzgeç
 * ve bölüm gezinmesi çalışmaya devam eder. Sayılar yalnız veritabanı çıktısından yazılır (k = 5); müşteri adı / kimliği yoktur.
 */
export async function RadarGapSection({ ctx, q, visibility, list }: { ctx: OrgContext; q: RadarQuery; visibility: string; list: RadarListLink }) {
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
    <RadarGapRegions data={res.data} q={q} visibility={visibility} list={list} />
  );
}

/** Bölüm yüklenirken (Suspense yedeği): sekmenin kalanı hemen görünür */
export function RadarGapSkeleton({ q }: { q: RadarQuery }) {
  return (
    <div role="status" aria-live="polite" className="space-y-4" data-radar-gap="loading">
      <p className="text-[13px] text-muted-foreground">
        {q.section === 'ilanlar' ? 'En çok aranan ilanlar hesaplanıyor…' : 'Karşılanmamış talep hesaplanıyor…'} Kriterler ilanlarla KARAYS Match kuralıyla
        karşılaştırılıyor.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3" aria-hidden>
        <div className="h-28 animate-pulse rounded-2xl bg-surface-muted motion-reduce:animate-none" />
        <div className="h-28 animate-pulse rounded-2xl bg-surface-muted motion-reduce:animate-none" />
      </div>
      <div className="h-48 animate-pulse rounded-2xl bg-surface-muted motion-reduce:animate-none" aria-hidden />
    </div>
  );
}

const STATE: Record<Exclude<RadarGapView, 'ok'>, { title: string; text: string }> = {
  pending: {
    title: 'Karşılanmamış talep güncelleme uygulandığında açılacak',
    text: "Bu bölüm için veritabanı güncellemesi henüz uygulanmadı. Talep Radar'ın diğer bölümleri çalışmaya devam ediyor.",
  },
  upgrade: {
    title: 'Karşılanmamış talep KARAYS Match ile çalışır',
    text: "Bu bölüm müşteri kriterlerini ilanlarınızla KARAYS Match kuralıyla karşılaştırır. KARAYS Match paketinizde bulunmuyor; Profesyonel ya da Kurumsal pakete geçin. Talep Radar'ın diğer bölümleri çalışmaya devam ediyor.",
  },
  forbidden: { title: 'Bu bölümü görüntüleme yetkiniz yok', text: 'Karşılanmamış talep, talepleri görüntüleyebilen roller içindir.' },
  suspended: { title: 'Bu bölüm şu anda kapalı', text: 'Abonelik ya da deneme süreniz bittiği için bu bölüm kapalı. Aboneliği yenileyince açılır; kayıtlarınız silinmedi.' },
  too_broad: {
    title: 'Seçim bu analiz için çok geniş',
    text: 'Karşılanmamış talep her etkin kriteri her yayındaki ilanla karşılaştırır; bu seçimde hesap çok uzun sürer. Bir ilçe seçin ya da kapsamı "Kendi müşterilerim" yapın.',
  },
  invalid_filter: { title: 'Filtre geçersiz', text: 'Seçilen il, ilçe ya da kategori geçerli değil. Filtreleri temizleyip yeniden deneyin.' },
  failed: {
    title: 'Bu bölüm yüklenemedi',
    text: "Talep Radar'ın diğer bölümleri etkilenmedi. Sayfayı yenileyerek tekrar deneyin.",
  },
};

export function RadarGapState({ view, q }: { view: Exclude<RadarGapView, 'ok'>; q: RadarQuery }) {
  const s = STATE[view];
  const action =
    view === 'too_broad' && q.filters.scope !== 'mine' ? (
      <Link href={radarHref(q, { kapsam: 'benim' })} className="text-[13px] font-semibold text-primary-ink underline-offset-4 hover:underline">
        Kendi müşterilerimle hesapla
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
  return (
    <ul aria-label="Okuma notları" className="mt-6 space-y-1 rounded-xl bg-surface-muted/60 px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
      <li>
        <strong className="font-semibold text-foreground/80">Yalnız tam eşleşme sayılır:</strong> KARAYS Match&apos;in ±%10 bütçe toleransıyla bulduğu yakın
        eşleşmeler karşılanmış sayılmaz. Eşleşme kuralı Eşleşmeler ve ilan ekranındakiyle aynıdır.
      </li>
      <li>
        <strong className="font-semibold text-foreground/80">Referans zamanı:</strong> {formatDateTime(asOf)}. Etkin kriterler ve yayındaki ilanlar o andaki
        hâliyle karşılaştırılır.
      </li>
      <li>
        <strong className="font-semibold text-foreground/80">Görünürlüğünüz:</strong> {visibility}
      </li>
      <li>
        <strong className="font-semibold text-foreground/80">&lt;{RADAR_K} hücreler gösterilmez:</strong> 1–{RADAR_K - 1} tekil müşteri içeren hücrede sayı
        yazılmaz; karşılanan müşteri sayısı talepten çıkarılıp bulunamasın diye bazen karşılanmamış sayı da gizlenir.
      </li>
      {listings ? (
        <li>
          <strong className="font-semibold text-foreground/80">Sayı = ilana tam uyan etkin kriteri olan tekil müşteri.</strong> Bir müşteri birden çok ilana
          uyabilir; satırlar toplanmaz. Müşterileri görmek için ilanın &quot;Uygun müşteriler&quot; bölümünü açın.
        </li>
      ) : (
        <li>
          <strong className="font-semibold text-foreground/80">Bölgede karşılanmamış:</strong> o bölgeyi arayan ve o bölgedeki hiçbir yayındaki ilanla tam
          eşleşmeyen müşteri. Arz = ofisinizin yayındaki ilanları (piyasa değil). Bir müşteri birden çok bölgede yer alabilir; satırlar toplanmaz.
        </li>
      )}
    </ul>
  );
}

export function RadarGapRegions({ data, q, visibility, list }: { data: RadarGap; q: RadarQuery; visibility: string; list: RadarListLink }) {
  const level = data.meta.level;
  const childLabel = level === 'city' ? 'İl' : level === 'district' ? 'İlçe' : 'Mahalle';
  const drill = (id: number) =>
    level === 'city' ? radarHref(q, { il: String(id), ilce: null }) : level === 'district' ? radarHref(q, { ilce: String(id) }) : null;
  const share = gapShare(data.totals);
  return (
    <div className="space-y-6" data-radar-gap="ok">
      <section aria-labelledby="radar-bosluk-kartlar" className="space-y-3">
        <h2 id="radar-bosluk-kartlar" className="sr-only">
          Karşılanmamış talep özeti
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
          <StatCard
            href={cardHref(list, 'etkin', data.totals.active)}
            label="Etkin müşteri"
            value={cardValue(data.totals.active)}
            icon={Users}
            tone="primary"
            hint="Seçili kümede etkin kriteri olan tekil müşteri"
          />
          <StatCard
            href={cardHref(list, 'karsilanmamis', data.totals.unmet)}
            label="Hiçbir ilanla tam eşleşmeyen"
            value={cardValue(data.totals.unmet)}
            icon={SearchX}
            hint={
              share === null
                ? 'Kriterlerinin hiçbiri yayındaki bir ilanla tam eşleşmeyen tekil müşteri'
                : `Etkin müşterilerin %${share.toLocaleString('tr-TR')}'i`
            }
          />
        </div>
      </section>
      <Panel
        title={
          level === 'city'
            ? 'İllere göre karşılanmamış talep'
            : level === 'district'
              ? 'İlçelere göre karşılanmamış talep'
              : 'Mahallelere göre karşılanmamış talep'
        }
        description="Bölgeyi arayan müşterilerden o bölgedeki hiçbir yayındaki ilanla tam eşleşmeyenler ve nedeni. Bölge adına tıklayarak alt düzeye inin."
        bodyClassName="p-0 sm:p-0"
      >
        {data.regions.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13.5px] text-muted-foreground sm:px-6">Bu filtrede bölgesel talep yok.</p>
        ) : (
          <TableWrap caption="Bölgelere göre karşılanmamış talep" zebra className="[&_table]:min-w-0 [&_td]:px-3 [&_th]:px-3 sm:[&_td]:px-4 sm:[&_th]:px-4">
            <thead className="border-b border-border bg-surface-muted/50">
              <tr>
                <Th>{childLabel}</Th>
                <Th className="text-right whitespace-normal">
                  Talep <span className="block text-[11px] font-semibold tracking-normal normal-case">tekil müşteri</span>
                </Th>
                <Th className="text-right whitespace-normal">Karşılanmamış</Th>
                <Th className="text-right whitespace-normal">
                  Arz <span className="block text-[11px] font-semibold tracking-normal normal-case">yayındaki ilan</span>
                </Th>
                <Th className="whitespace-normal">Neden</Th>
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
                      <CountText cell={r.demand} href={list?.(`bolge:${r.id}`)} />
                    </td>
                    <td className={cn(td, 'text-right')}>
                      <CountText cell={r.unmet} className="font-semibold" href={list?.(`bolge_karsilanmamis:${r.id}`)} />
                    </td>
                    <td className={cn(td, 'numeric text-right')}>{formatNumber(r.supply)}</td>
                    <td className={cn(td, 'text-[12.5px] text-muted-foreground')}>{gapReasonText(r) || '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
        <SuppressedNote cells={data.regions.flatMap((r) => [r.demand, r.unmet])} className="border-t border-border px-5 py-3 sm:px-6" />
      </Panel>
      <GapNotes asOf={data.meta.as_of} visibility={visibility} />
    </div>
  );
}

export function RadarGapListings({ data, visibility }: { data: RadarGap; visibility: string }) {
  return (
    <div className="space-y-6" data-radar-gap="ok">
      <Panel
        title="En çok aranan ilanlar"
        description={`Yayındaki ilanlarınız, kriterlerine tam uyan tekil müşteri sayısına göre (ilk ${data.meta.listing_limit}). İlana tıklayarak uygun müşterileri görün.`}
        bodyClassName="p-0 sm:p-0"
      >
        {data.listings.length === 0 ? (
          <EmptyPanel
            icon={Building2}
            title="Bu filtrede tam eşleşen ilan yok"
            description="Seçili bölgede, ilan türünde ve kategoride hiçbir yayındaki ilan bir müşteri kriterine tam uymuyor."
          />
        ) : (
          <TableWrap caption="En çok aranan ilanlar" zebra className="[&_table]:min-w-0 [&_td]:px-3 [&_th]:px-3 sm:[&_td]:px-4 sm:[&_th]:px-4">
            <thead className="border-b border-border bg-surface-muted/50">
              <tr>
                <Th>İlan</Th>
                <Th className="whitespace-normal">Konum</Th>
                <Th className="text-right whitespace-normal">
                  Tam eşleşen <span className="block text-[11px] font-semibold tracking-normal normal-case">tekil müşteri</span>
                </Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.listings.map((l) => (
                <tr key={l.id}>
                  <th scope="row" className={cn(td, 'max-w-80 text-left')}>
                    <Link href={gapListingHref(l.id)} className="block truncate font-semibold hover:underline" title={`${l.title} — uygun müşteriler`}>
                      {l.title}
                    </Link>
                    <span className="mt-0.5 block text-[12.5px] font-normal text-muted-foreground">{l.reference_no}</span>
                  </th>
                  <td className={cn(td, 'text-[13px] text-muted-foreground')}>{[l.district, l.neighborhood].filter(Boolean).join(' / ') || l.city || '—'}</td>
                  <td className={cn(td, 'text-right')}>
                    {l.customers.suppressed || l.customers.customers === null ? (
                      <span className="text-[12.5px] font-medium text-muted-foreground" title={`1–${RADAR_K - 1} tekil müşteri: tam sayı gösterilmez`}>
                        {RADAR_RANGE_TEXT}
                      </span>
                    ) : (
                      <span className="numeric font-semibold">{gapListingText(l.customers)}</span>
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
