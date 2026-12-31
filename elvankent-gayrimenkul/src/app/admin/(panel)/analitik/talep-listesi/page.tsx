import type { Metadata } from 'next';
import Link from '@/components/common/intent-link';
import { ArrowLeft, BarChart3, SearchX, Users } from 'lucide-react';
import { CustomerRow } from '@/components/admin/crm/customer-row';
import { RadarNotices } from '@/components/admin/radar/radar-sections';
import { AdminPageHeader, EmptyPanel } from '@/components/panel/ui';
import { Pagination } from '@/components/common/pagination';
import { Button } from '@/components/ui/button';
import { formatDate, formatNumber } from '@/lib/format';
import { firstParam, parsePositiveInt } from '@/lib/utils';
import { resolvePeriod } from '@/modules/crm/analytics-period';
import { getAssignableMembers, getCrmMode, listCustomersV2 } from '@/modules/crm/customers';
import { getRadarCustomers, type RadarError } from '@/modules/crm/radar';
import { RADAR_LIST_PAGE_SIZE, isTrendCell, parseRadarCell, radarCellLabel, radarListHref, radarListNote } from '@/modules/crm/radar-list';
import { parseRadarQuery, radarHref, radarRpcFilters } from '@/modules/crm/radar-view';
import { placeLabel } from '@/modules/properties/location-search';
import { getTaxonomy, neighborhoodsByIds, type Taxonomy } from '@/modules/properties/taxonomy';
import { requirePagePermission } from '@/platform/auth/session';

export const metadata: Metadata = { title: 'Talep Radar listesi' };

const CATEGORY = { konut: 'Konut', ticari: 'Ticari', arsa: 'Arsa', diger: 'Diğer' } as const;
/** İstenen dönem ile sayılan pencere aynı değildir (Radar Eğilim ekranındaki kural) */
const TREND_NOTE = 'İstenen dönem hafta ya da ay sınırlarına genişletilir ve yalnız tamamlanmış hafta ya da aylar sayılır.';
const day = (iso: string) => formatDate(`${iso.slice(0, 10)}T12:00:00Z`);

const STATE: Record<RadarError, { title: string; text: string }> = {
  not_installed: { title: 'Bu liste güncelleme uygulandığında açılacak', text: 'Veritabanı güncellemesi henüz uygulanmadı. Talep Radar sayıları çalışmaya devam ediyor.' },
  feature_unavailable: { title: 'Bu liste paketinizde yok', text: 'Talep Radar ve KARAYS Match, Profesyonel ve Kurumsal pakettedir.' },
  forbidden: { title: 'Bu listeyi görüntüleme yetkiniz yok', text: 'Talep Radar, talepleri görüntüleyebilen roller içindir.' },
  subscription_suspended: { title: 'Bu liste şu anda kapalı', text: 'Abonelik ya da deneme süreniz bittiği için bu bölüm kapalı. Aboneliği yenileyince açılır; kayıtlarınız silinmedi.' },
  invalid_filter: { title: 'Bu seçim geçerli değil', text: "Bağlantıdaki filtre ya da sayı tanınmadı. Talep Radar'a dönüp sayıya yeniden tıklayın." },
  invalid_range: { title: 'Bu dönem için liste oluşturulamıyor', text: 'Eğilim en az 28 günlük bir dönem ve en az bir tamamlanmış hafta ya da ay ister.' },
  too_broad: { title: 'Seçim bu liste için çok geniş', text: 'Bir ilçe seçin ya da kapsamı "Kendi müşterilerim" yapın.' },
  failed: { title: 'Liste yüklenemedi', text: 'Sayfayı yenileyerek tekrar deneyin.' },
};

/**
 * Talep Radar'daki bir sayıyı oluşturan müşteriler. Seçimin tamamı adrestedir (Radar süzgeçleri + hucre + dönem + sayfa): geri tuşu,
 * yenileme ve paylaşılan bağlantı aynı seçimi açar. Küme ve toplam açan kişinin yetkisiyle hesaplanır (crm_radar_customers, RLS);
 * ayrıntı da müşteri tablosundan aynı yetkiyle okunur. Yetki dışındaki kayıtların varlığı ya da sayısı yazılmaz.
 */
export default async function RadarListPage({ searchParams }: PageProps<'/admin/analitik/talep-listesi'>) {
  await requirePagePermission('analytics.read');
  const ctx = await requirePagePermission('leads.read');
  const sp = await searchParams;
  const q = parseRadarQuery(sp);
  const cell = parseRadarCell(firstParam(sp.hucre));
  const page = Math.max(1, parsePositiveInt(firstParam(sp.sayfa), 10_000) ?? 1);
  const { period, error: periodError } = resolvePeriod(q.period, new Date());
  const trend = cell !== null && isTrendCell(cell);
  const back = radarHref(q);
  const backLink = (
    <Button asChild variant="outline">
      <Link href={back}>
        <ArrowLeft className="size-4" aria-hidden /> Talep Radar&apos;a dön
      </Link>
    </Button>
  );
  const res = !ctx.hasFeature('crm.customers')
    ? ({ data: null, error: 'feature_unavailable' } as const)
    : cell === null
      ? ({ data: null, error: 'invalid_filter' } as const)
      : await getRadarCustomers(ctx, radarRpcFilters(q.filters), cell, trend ? period : null, page);
  if (!res.data || cell === null) {
    const s = STATE[res.error ?? 'failed'];
    return (
      <>
        <AdminPageHeader title="Talep Radar listesi" actions={backLink} />
        <div role={res.error === 'failed' ? 'alert' : 'status'} data-radar-list={res.error ?? 'failed'}>
          <EmptyPanel icon={BarChart3} title={s.title} description={s.text} />
        </div>
      </>
    );
  }

  const { total, ids } = res.data;
  const [rows, mode, members, tax] = await Promise.all([
    ids.length ? listCustomersV2(ctx, { page: 1, ids }).then((r) => r.rows) : [],
    getCrmMode(ctx),
    getAssignableMembers(ctx),
    // Yer adı okunamazsa liste yine açılır; ad yerine numara yazılır
    getTaxonomy().catch((): Taxonomy | null => null),
  ]);
  const f = q.filters;
  const city = f.city_id === null ? null : (tax?.cities.find((c) => c.id === f.city_id)?.name ?? `İl #${f.city_id}`);
  const district = f.district_id === null ? null : (tax?.districts.find((d) => d.id === f.district_id)?.name ?? `İlçe #${f.district_id}`);
  const [kind, value] = cell.split(':');
  const hood =
    f.district_id !== null && (kind === 'bolge' || kind === 'bolge_karsilanmamis') ? (await neighborhoodsByIds([Number(value)]).catch(() => []))[0] : undefined;
  const label = radarCellLabel(cell, f, {
    region: (id) =>
      (f.district_id !== null ? hood && placeLabel(hood) : f.city_id !== null ? tax?.districts.find((d) => d.id === id)?.name : tax?.cities.find((c) => c.id === id)?.name) ?? `#${id}`,
    upper: district ?? city,
    type: (id) => tax?.propertyTypes.find((t) => t.id === id)?.name ?? `#${id}`,
    feature: (id) => tax?.features.find((x) => x.id === id)?.label ?? `#${id}`,
    day,
  });
  const chips = [
    f.listing_type === 'sale' ? 'Satılık' : 'Kiralık',
    ...(f.category ? [CATEGORY[f.category]] : []),
    ...(city ? [district ? `${city} / ${district}` : city] : []),
    f.scope === 'mine' ? 'Kendi müşterilerim' : 'Ofis geneli',
    ...(trend ? [`İstenen dönem: ${day(period.from)} – ${day(period.to)}`] : []),
  ];
  const memberName = new Map(members.map((m) => [m.id, m.name]));
  const pageCount = Math.ceil(total / RADAR_LIST_PAGE_SIZE);

  return (
    <>
      <AdminPageHeader title="Talep Radar listesi" description={`${formatNumber(total)} müşteri`} actions={backLink} />
      <RadarNotices notices={trend && periodError ? [...q.notices, periodError] : q.notices} />
      <div className="rounded-2xl border border-border bg-surface shadow-xs">
        <div className="space-y-2.5 border-b border-border px-5 py-4 sm:px-6">
          <h2 className="text-[15px] font-bold break-words">{label}</h2>
          <ul aria-label="Seçili filtreler" className="flex flex-wrap gap-1.5">
            {chips.map((c) => (
              <li key={c} className="rounded-full bg-surface-muted px-2.5 py-1 text-[12.5px] font-semibold text-foreground/80">
                {c}
              </li>
            ))}
          </ul>
          <p className="text-[12.5px] leading-relaxed text-muted-foreground" data-testid="radar-list-note">
            {radarListNote(mode, f.scope)}
            {trend ? ` ${TREND_NOTE}` : ''} Liste şu anki kayıtlardan hesaplanır; siz Radar&apos;a baktıktan sonra değişen kayıtlar sayıyı değiştirebilir.
          </p>
        </div>
        {rows.length === 0 ? (
          total > 0 ? (
            <EmptyPanel
              icon={SearchX}
              title="Bu sayfada müşteri yok"
              description="Liste kısalmış olabilir."
              action={
                <Button asChild variant="outline">
                  <Link href={radarListHref(q, cell, trend ? period : null)}>İlk sayfaya git</Link>
                </Button>
              }
            />
          ) : (
            <EmptyPanel icon={Users} title="Bu seçimde müşteri yok" description="Görebildiğiniz kayıtlar arasında bu seçime uyan müşteri bulunamadı. Talep Radar'a dönüp başka bir sayı seçin." />
          )
        ) : (
          <ul aria-label="Müşteriler" className="divide-y divide-border">
            {rows.map((c) => (
              <CustomerRow key={c.id} c={c} owner={mode.available && mode.seesAll ? (c.assignedTo ? (memberName.get(c.assignedTo) ?? 'Ekip üyesi') : 'Havuz') : null} />
            ))}
          </ul>
        )}
      </div>
      <Pagination page={page} pageCount={pageCount} hrefFor={(n) => radarListHref(q, cell, trend ? period : null, n)} />
    </>
  );
}
