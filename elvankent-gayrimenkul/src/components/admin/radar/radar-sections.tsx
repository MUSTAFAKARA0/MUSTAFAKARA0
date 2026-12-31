import Link from '@/components/common/intent-link';
import { CalendarClock, Download, Globe2, Hourglass, ListChecks, MapPinOff, Users } from 'lucide-react';
import { RadarRegionFields } from '@/components/admin/region-filter-fields';
import { Panel, StatCard, TableWrap, Th, td } from '@/components/panel/ui';
import { formatDate, formatDateTime, formatNumber, formatShortDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { formatMoney } from '@/modules/crm/criteria-schema';
import {
  RADAR_K,
  RADAR_NO_SUPPLY_TEXT,
  RADAR_OTHER_CURRENCIES_TEXT,
  RADAR_SOURCE_LABELS,
  RADAR_SUPPRESSED_NOTE,
  RADAR_SUPPRESSED_SHORT,
  RADAR_SUPPRESSED_TEXT,
  bandLabel,
  ratioText,
  roomLabel,
  type RadarCell,
  type RadarCount,
  type RadarSnapshot,
  type RadarTrend,
} from '@/modules/crm/radar-shared';
import {
  RADAR_CATEGORIES,
  RADAR_CURRENCIES,
  RADAR_SECTIONS,
  RADAR_SECTION_LABELS,
  isGapSection,
  radarHref,
  visibleCriteria,
  type RadarMapPoint,
  type RadarQuery,
} from '@/modules/crm/radar-view';
import { radarCellLinkable } from '@/modules/crm/radar-list';
import { DemandMap } from './demand-map';

/**
 * P5-2 · Talep Radar bölümleri (sunucu bileşenleri). Sayılar yalnız veritabanı çıktısından yazılır; bastırılmış hücre "<5 ·
 * yetersiz veri" metnidir ve hiçbir zaman bağlantı değildir. Görünür sayı, onu oluşturan müşterilerin listesine gider (`list`;
 * veritabanı fonksiyonu kurulu değilse verilmez, sayı bağlantısız kalır); bölge adı alt bölgeye iner.
 */

/** Hücre adı → liste adresi; null: liste bu veritabanında yok */
export type RadarListLink = ((cell: string) => string) | null;
export const cardHref = (list: RadarListLink, cell: string, c: RadarCount) => (list && radarCellLinkable(c) ? list(cell) : undefined);

const CATEGORY_LABELS: Record<(typeof RADAR_CATEGORIES)[number], string> = { konut: 'Konut', ticari: 'Ticari', arsa: 'Arsa', diger: 'Diğer' };
const CURRENCY_LABELS: Record<string, string> = { TRY: '₺ TL', USD: '$ USD', EUR: '€ EUR', GBP: '£ GBP' };
const day = (d: string | null | undefined) => (d ? formatDate(`${d.slice(0, 10)}T12:00:00Z`) : '—');
const shortDay = (d: string) => formatShortDate(`${d.slice(0, 10)}T12:00:00Z`);

/** Hücre: bastırılmışsa ekranda "<5", ekran okuyucuda "<5 · yetersiz veri"; değilse sayı. Açıklama tablonun altındadır (SuppressedNote) */
export function CountText({ cell, className, href }: { cell: RadarCount | null | undefined; className?: string; href?: string | null }) {
  if (!cell || cell.suppressed || cell.customers === null)
    return (
      <span className={cn('numeric relative text-[12.5px] font-medium whitespace-nowrap text-muted-foreground', className)} title={`1–${RADAR_K - 1} tekil müşteri: sayı gösterilmez`}>
        {RADAR_SUPPRESSED_SHORT}
        <span className="sr-only">{RADAR_SUPPRESSED_TEXT.slice(RADAR_SUPPRESSED_SHORT.length)}</span>
      </span>
    );
  if (href && radarCellLinkable(cell))
    return (
      // Dokunma hedefi görünmez ::after ile satır yüksekliğine genişler
      <Link
        href={href}
        className={cn(
          "numeric relative rounded text-primary-ink underline decoration-primary/40 underline-offset-4 after:absolute after:-inset-x-3 after:-inset-y-3 after:content-[''] hover:decoration-current",
          className,
        )}
      >
        {formatNumber(cell.customers)}
        <span className="sr-only"> müşteri, listeyi aç</span>
      </Link>
    );
  return <span className={cn('numeric', className)}>{formatNumber(cell.customers)}</span>;
}
/** Tabloda gizlenen hücre varsa altında tek satır açıklama */
export function SuppressedNote({ cells, className }: { cells: readonly (RadarCount | null | undefined)[]; className?: string }) {
  if (!cells.some((c) => !c || c.suppressed || c.customers === null)) return null;
  return <p className={cn('text-[12px] text-muted-foreground', className)}>{RADAR_SUPPRESSED_NOTE}</p>;
}
function CriteriaText({ cell }: { cell: RadarCell }) {
  const n = visibleCriteria(cell);
  return n === null ? <CountText cell={null} /> : <span className="numeric">{formatNumber(n)}</span>;
}
export const cardValue = (cell: RadarCount) =>
  cell.suppressed || cell.customers === null ? (
    <span className="text-[1.05rem] font-semibold text-muted-foreground">{RADAR_SUPPRESSED_TEXT}</span>
  ) : (
    formatNumber(cell.customers)
  );

/** Görünür sayıya göre azalan, bastırılmışlar sonda (kendi sıralarında: sayıya göre DİZİLMEZ) */
function byVisible<T extends RadarCount>(items: T[]): T[] {
  const shown = items.filter((i) => !i.suppressed && i.customers !== null).sort((a, b) => (b.customers ?? 0) - (a.customers ?? 0));
  return [...shown, ...items.filter((i) => i.suppressed || i.customers === null)];
}

// -----------------------------------------------------------------------------------------------------------------------------
// Ortak üst kısım: bölüm gezinmesi ve süzgeç formu
// -----------------------------------------------------------------------------------------------------------------------------
export function RadarSectionNav({ q }: { q: RadarQuery }) {
  return (
    <nav aria-label="Talep Radar bölümleri" className="mb-4 flex flex-wrap gap-1 border-b border-border">
      {RADAR_SECTIONS.map((s) => (
        <Link
          key={s}
          href={radarHref(q, { bolum: s === 'genel' ? null : s })}
          aria-current={q.section === s ? 'page' : undefined}
          className={cn(
            '-mb-px border-b-2 px-3 py-2 text-[13.5px] font-semibold transition-colors motion-reduce:transition-none',
            q.section === s ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
          )}
        >
          {RADAR_SECTION_LABELS[s]}
        </Link>
      ))}
    </nav>
  );
}

const field = 'mt-1 block h-9 w-full min-w-0 rounded-lg border border-field bg-surface px-2 text-[13px] text-foreground';
const fieldLabel = 'min-w-0 text-[12px] font-semibold text-muted-foreground';

export function RadarFilterForm({
  q,
  cities,
  districts,
}: {
  q: RadarQuery;
  cities: { id: number; name: string }[];
  districts: { id: number; city_id: number; name: string }[];
}) {
  const f = q.filters;
  return (
    <form
      method="get"
      action="/admin/analitik"
      aria-label="Talep Radar filtreleri"
      className="mb-5 rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-1)]"
    >
      <input type="hidden" name="sekme" value="talep" />
      {q.section !== 'genel' && <input type="hidden" name="bolum" value={q.section} />}
      {q.section === 'egilim' && Object.entries(q.period).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <label className={fieldLabel}>
          İlan türü
          <select name="tur" defaultValue={f.listing_type === 'rent' ? 'kiralik' : 'satilik'} className={field}>
            <option value="satilik">Satılık</option>
            <option value="kiralik">Kiralık</option>
          </select>
        </label>
        <label className={fieldLabel}>
          Kategori
          <select name="kategori" defaultValue={f.category ?? ''} className={field}>
            <option value="">Tümü</option>
            {RADAR_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <RadarRegionFields labelClassName={fieldLabel} cities={cities} districts={districts} cityId={f.city_id} districtId={f.district_id} />
        {q.section !== 'egilim' && !isGapSection(q.section) && (
          <label className={fieldLabel}>
            Para birimi
            <select name="pb" defaultValue={f.currency} className={field}>
              {RADAR_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {CURRENCY_LABELS[c]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={fieldLabel}>
          Kapsam
          <select name="kapsam" defaultValue={f.scope === 'mine' ? 'benim' : 'ofis'} className={field}>
            <option value="ofis">Ofis geneli</option>
            <option value="benim">Kendi müşterilerim</option>
          </select>
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="submit" className="h-9 rounded-lg bg-surface-inverse px-4 text-[13px] font-semibold text-inverse-foreground hover:opacity-90">
          Uygula
        </button>
        <Link
          href={radarHref({
            ...q,
            filters: { ...q.filters, listing_type: 'sale', category: null, city_id: null, district_id: null, currency: 'TRY', scope: 'office' },
          })}
          className="text-[13px] font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          Filtreleri temizle
        </Link>
        <p className="text-[12px] text-muted-foreground">
          Satılık ve kiralık talepler hiçbir zaman birlikte sayılmaz.
        </p>
      </div>
    </form>
  );
}

export function RadarNotices({ notices }: { notices: string[] }) {
  if (notices.length === 0) return null;
  return (
    <div role="status" className="mb-4 space-y-1 rounded-xl border border-warning/40 bg-warning-soft px-4 py-2.5 text-[13px] text-warning">
      {notices.map((n) => (
        <p key={n}>{n}</p>
      ))}
    </div>
  );
}

/** Sabit okuma notları (her bölümde aynı sözcüklerle) */
function ReadingNotes({ asOf, visibility, supply }: { asOf: string; visibility: string; supply?: boolean }) {
  return (
    <ul aria-label="Okuma notları" className="mt-6 space-y-1 rounded-xl bg-surface-muted/60 px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
      <li>
        <strong className="font-semibold text-foreground/80">Referans zamanı:</strong> {formatDateTime(asOf)}. Bütün kartlar, tablolar ve harita aynı andaki
        aynı kümeden hesaplanır.
      </li>
      <li>
        <strong className="font-semibold text-foreground/80">Görünürlüğünüz:</strong> {visibility}
      </li>
      <li>
        <strong className="font-semibold text-foreground/80">&lt;{RADAR_K} hücreler gösterilmez:</strong> 1–{RADAR_K - 1} tekil müşteri içeren hücrede sayı yerine &quot;
        {RADAR_SUPPRESSED_SHORT}&quot; yazılır; toplamdan çıkarılıp bulunamasın diye bazen yanındaki küçük bir hücre de gizlenir.
      </li>
      {supply && (
        <li>
          <strong className="font-semibold text-foreground/80">Arz = ofisinizin yayındaki ilanları (piyasa değil).</strong> Aynı ilan türü ve seçili kategori
          sayılır.
        </li>
      )}
      <li>
        <strong className="font-semibold text-foreground/80">Kırılım toplamları toplanmaz:</strong> bir müşteri birden çok bölgede, türde, odada ya da özellikte
        yer alabilir. Birim tekil müşteridir; kriter sayısı ikincildir.
      </li>
    </ul>
  );
}

// -----------------------------------------------------------------------------------------------------------------------------
// Genel
// -----------------------------------------------------------------------------------------------------------------------------
export function RadarGeneral({
  data,
  q,
  cityName,
  districtName,
  visibility,
  map,
  exportHref,
  list,
}: {
  data: RadarSnapshot;
  q: RadarQuery;
  cityName: string | null;
  districtName: string | null;
  visibility: string;
  map: { points: RadarMapPoint[]; missing: { id: number; name: string }[]; attribution: string; maxZoom: number };
  exportHref: string | null;
  list: RadarListLink;
}) {
  const level = data.meta.level;
  const t = data.totals;
  const childLabel = level === 'city' ? 'İl' : level === 'district' ? 'İlçe' : 'Mahalle';
  const tableTitle =
    level === 'city'
      ? 'İllere göre talep'
      : level === 'district'
        ? `${cityName ?? 'İl'} ilçelerine göre talep`
        : `${districtName ?? 'İlçe'} mahallelerine göre talep`;
  const drill = (id: number) =>
    level === 'city' ? radarHref(q, { il: String(id), ilce: null }) : level === 'district' ? radarHref(q, { ilce: String(id) }) : null;
  const crumbs = [
    { label: 'Tüm iller', href: level === 'city' ? null : radarHref(q, { il: null, ilce: null }) },
    ...(level !== 'city' ? [{ label: cityName ?? 'İl', href: level === 'neighborhood' ? radarHref(q, { ilce: null }) : null }] : []),
    ...(level === 'neighborhood' ? [{ label: districtName ?? 'İlçe', href: null }] : []),
  ];
  return (
    <div className="space-y-6">
      <section aria-labelledby="radar-kartlar" className="space-y-3">
        <h2 id="radar-kartlar" className="sr-only">
          Özet
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
          <StatCard href={cardHref(list, 'etkin', t)} label="Etkin müşteri" value={cardValue(t)} icon={Users} tone="primary" hint="Etkin kriteri olan tekil müşteri (arşivlenmişler sayılmaz)" />
          <StatCard
            label="Etkin kriter"
            value={visibleCriteria(t) === null ? cardValue({ customers: null, suppressed: true }) : formatNumber(visibleCriteria(t)!)}
            icon={ListChecks}
            hint="Durumu etkin ve süresi dolmamış arama kriterleri"
          />
          <StatCard href={cardHref(list, 'beklemede', t.on_hold)} label="Beklemede" value={cardValue(t.on_hold)} icon={Hourglass} hint="Beklemedeki kriteri olan tekil müşteri (etkin sayıya dahil değil)" />
          <StatCard
            href={cardHref(list, 'konum_farketmez', data.buckets.location_any)}
            label="Konum fark etmez"
            value={cardValue(data.buckets.location_any)}
            icon={Globe2}
            hint="Bölge tablosuna girmez; coğrafi filtreden bağımsız"
          />
          <StatCard
            href={cardHref(list, 'konumsuz', data.buckets.location_unknown)}
            label="Konumsuz"
            value={cardValue(data.buckets.location_unknown)}
            icon={MapPinOff}
            hint="Konum belirtilmemiş kriterler; bölge tablosuna girmez"
          />
          <StatCard
            label="Veri başlangıcı"
            value={<span className="text-[1.3rem]">{data.meta.data_since ? formatDate(data.meta.data_since) : '—'}</span>}
            icon={CalendarClock}
            hint="Ofisteki ilk arama kriterinin tarihi"
          />
        </div>
      </section>

      <Panel
        title={tableTitle}
        description={
          list
            ? 'Bölge adına tıklayarak bir alt düzeye inin. Sayılar tekil müşteridir; sayıya tıklayarak o müşterileri listeleyin.'
            : 'Bölge adına tıklayarak bir alt düzeye inin. Sayılar tekil müşteridir ve müşteri listesine bağlantı vermez. Bir bölgenin müşterilerini görmek için Müşteriler sayfasındaki il, ilçe ve mahalle filtresini kullanın.'
        }
        bodyClassName="p-0 sm:p-0"
        actions={
          exportHref ? (
            <a
              href={exportHref}
              download
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[13px] font-semibold hover:bg-surface-muted"
            >
              <Download className="size-4" aria-hidden /> CSV indir
            </a>
          ) : undefined
        }
      >
        <nav aria-label="Bölge düzeyi" className="border-b border-border px-5 py-2.5 text-[13px] sm:px-6">
          <ol className="flex flex-wrap items-center gap-1.5">
            {crumbs.map((c, i) => (
              <li key={c.label + i} className="flex items-center gap-1.5">
                {i > 0 && (
                  <span aria-hidden className="text-muted-foreground">
                    ›
                  </span>
                )}
                {c.href ? (
                  <Link href={c.href} className="font-semibold text-primary-ink hover:underline">
                    {c.label}
                  </Link>
                ) : (
                  <span aria-current="location" className="font-semibold text-foreground">
                    {c.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
        {data.regions.length === 0 && !data.upper ? (
          <p className="px-5 py-8 text-center text-[13.5px] text-muted-foreground sm:px-6">Bu filtrede bölgesel talep ya da yayında ilan yok.</p>
        ) : (
          <TableWrap caption={tableTitle} zebra className="[&_table]:min-w-0 [&_td]:px-3 [&_th]:px-3 sm:[&_td]:px-4 sm:[&_th]:px-4">
            <thead className="border-b border-border bg-surface-muted/50">
              <tr>
                <Th>{childLabel}</Th>
                <Th className="text-right whitespace-normal">
                  Talep <span className="block text-[11px] font-semibold tracking-normal normal-case">tekil müşteri</span>
                </Th>
                <Th className="text-right whitespace-normal">
                  Arz <span className="block text-[11px] font-semibold tracking-normal normal-case">yayındaki ilan</span>
                </Th>
                <Th className="text-right whitespace-normal">Talep / arz</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.regions.map((r) => {
                const href = !r.suppressed ? drill(r.id) : null;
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
                      <CountText cell={r} className="font-semibold" href={list?.(`bolge:${r.id}`)} />
                    </td>
                    <td className={cn(td, 'numeric text-right')}>{formatNumber(r.supply)}</td>
                    <td className={cn(td, 'text-right', r.no_supply ? 'text-[12.5px] text-muted-foreground' : 'numeric')}>{ratioText(r)}</td>
                  </tr>
                );
              })}
              {data.regions.length === 0 && (
                <tr>
                  <td colSpan={4} className={cn(td, 'text-center text-muted-foreground')}>
                    Alt bölgesi belirtilmiş talep ya da ilan yok.
                  </td>
                </tr>
              )}
            </tbody>
            {data.upper && (
              <tbody className="border-t-2 border-border bg-surface-muted/40">
                <tr>
                  <th scope="row" className={cn(td, 'text-left font-semibold')}>
                    {data.upper.name ?? `#${data.upper.id}`} geneli
                    <span className="block text-[12px] font-normal text-muted-foreground">
                      {data.upper.level === 'city' ? 'İlçesi' : 'Mahallesi'} belirtilmemiş talep ve ilan; alt bölgelere dağıtılmaz
                    </span>
                  </th>
                  <td className={cn(td, 'text-right')}>
                    <CountText cell={data.upper} className="font-semibold" href={list?.('ust')} />
                  </td>
                  <td className={cn(td, 'numeric text-right')}>{formatNumber(data.upper.supply_unspecified)}</td>
                  <td className={cn(td, 'text-right text-muted-foreground')}>—</td>
                </tr>
              </tbody>
            )}
          </TableWrap>
        )}
        <div className="space-y-1 border-t border-border px-5 py-3 sm:px-6">
          <SuppressedNote cells={[...data.regions, ...(data.upper ? [data.upper] : [])]} />
          <p className="text-[12px] text-muted-foreground">
            Talep / arz: bölgedeki tekil müşteri ÷ ofisinizin yayındaki ilan sayısı. Talep gizliyse oran gösterilmez; arz 0 ise &quot;{RADAR_NO_SUPPLY_TEXT}
            &quot;.
          </p>
        </div>
      </Panel>

      <Panel title="Talep haritası" description="Bölge merkezlerinde daireler. Tablo birincil görünümdür; aynı sayıları içerir.">
        <DemandMap
          points={map.points}
          missing={map.missing}
          attribution={map.attribution}
          maxZoom={map.maxZoom}
          singleZoom={level === 'city' ? 7 : level === 'district' ? 10 : 13}
          levelLabel={childLabel}
        />
      </Panel>

      <ReadingNotes asOf={data.meta.as_of} visibility={visibility} supply />
    </div>
  );
}

// -----------------------------------------------------------------------------------------------------------------------------
// Profil
// -----------------------------------------------------------------------------------------------------------------------------
type Row = { key: string; label: React.ReactNode; cell: RadarCount | RadarCell; criteria?: boolean; muted?: boolean; list?: string };

function BreakdownTable({
  caption,
  head,
  rows,
  criteria = false,
  empty = 'Kayıt yok.',
  list,
}: {
  caption: string;
  head: string;
  rows: Row[];
  criteria?: boolean;
  empty?: string;
  list: RadarListLink;
}) {
  if (rows.length === 0) return <p className="py-2 text-[13.5px] text-muted-foreground">{empty}</p>;
  return (
    <>
      <TableWrap caption={caption} className="-mx-5 sm:-mx-6 [&_table]:min-w-0">
        <thead className="border-b border-border">
          <tr>
            <Th className="w-full">{head}</Th>
            <Th className="text-right">Müşteri</Th>
            {criteria && <Th className="text-right">Kriter</Th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row" className={cn(td, 'py-2.5 text-left font-medium', r.muted && 'text-muted-foreground')}>
                {r.label}
              </th>
              <td className={cn(td, 'py-2.5 text-right font-semibold')}>
                <CountText cell={r.cell} href={r.list ? list?.(r.list) : null} />
              </td>
              {criteria && (
                <td className={cn(td, 'py-2.5 text-right')}>
                  {'criteria' in r.cell ? <CriteriaText cell={r.cell as RadarCell} /> : <span className="text-muted-foreground">—</span>}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </TableWrap>
      <SuppressedNote cells={rows.map((r) => r.cell)} className="mt-3" />
    </>
  );
}

export function RadarProfile({
  data,
  q,
  typeName,
  featureName,
  visibility,
  list,
}: {
  data: RadarSnapshot;
  q: RadarQuery;
  typeName: (id: number) => string;
  featureName: (id: number) => string;
  visibility: string;
  list: RadarListLink;
}) {
  const p = data.profile;
  const b = p.budget;
  const cur = b.currency;
  const money = (v: number | null) => (v === null ? null : formatMoney(v, cur));
  const budgetRows: Row[] = [
    ...b.bands.map((x) => ({
      key: `b${x.min}`,
      label: cur === 'TRY' ? bandLabel(x.min, x.max) : 'Üst sınırı belirtilmiş (tek bant)',
      cell: x,
      criteria: true,
      list: `butce:${x.min}`,
    })),
    { key: 'min', label: 'Yalnız alt sınır ("en az")', cell: b.min_only, muted: true, list: 'butce:en_az' },
    { key: 'any', label: 'Fark etmez', cell: b.any, muted: true, list: 'butce:farketmez' },
    { key: 'uns', label: 'Belirtilmemiş', cell: b.unspecified, muted: true, list: 'butce:yok' },
    ...b.other_currencies.map((o, i) =>
      o.insufficient
        ? { key: `o${i}`, label: RADAR_OTHER_CURRENCIES_TEXT, cell: { customers: null, criteria: null, suppressed: true } as RadarCell, muted: true }
        : { key: `o${o.currency}`, label: `Diğer para birimi: ${o.currency}`, cell: o as RadarCell, muted: true, list: `butce:${o.currency}` },
    ),
  ];
  const m = p.m2;
  const m2Rows: Row[] = [
    ...m.bands.map((x) => ({ key: `m${x.min}`, label: bandLabel(x.min, x.max, 'm2'), cell: x, list: `m2:${x.min}` })),
    { key: 'min', label: 'Yalnız alt sınır ("en az")', cell: m.min_only, muted: true, list: 'm2:en_az' },
    { key: 'any', label: 'Fark etmez', cell: m.any, muted: true, list: 'm2:farketmez' },
    { key: 'uns', label: 'Belirtilmemiş', cell: m.unspecified, muted: true, list: 'm2:yok' },
  ];
  const typeRows: Row[] = [
    ...byVisible(p.property_types.items).map((x) => ({ key: `t${x.id}`, label: typeName(x.id), cell: x, list: `tur:${x.id}` })),
    { key: 'any', label: 'Fark etmez', cell: p.property_types.any, muted: true, list: 'tur:farketmez' },
    { key: 'uns', label: 'Belirtilmemiş', cell: p.property_types.unspecified, muted: true, list: 'tur:yok' },
  ];
  const roomRows: Row[] | null = p.rooms
    ? [
        ...p.rooms.items.map((x) => ({ key: `r${x.rooms}`, label: roomLabel(x.rooms), cell: x, list: `oda:${x.rooms}` })),
        { key: 'any', label: 'Fark etmez', cell: p.rooms.any, muted: true, list: 'oda:farketmez' },
        { key: 'uns', label: 'Belirtilmemiş', cell: p.rooms.unspecified, muted: true, list: 'oda:yok' },
      ]
    : null;
  const feat = (items: (RadarCount & { id: number })[], k: 'zorunlu' | 'tercih'): Row[] => byVisible(items).map((x) => ({ key: `${k}${x.id}`, label: featureName(x.id), cell: x, list: `${k}:${x.id}` }));
  const sourceRows: Row[] = (['panel', 'web', 'lead'] as const).map((k) => ({ key: k, label: RADAR_SOURCE_LABELS[k], cell: p.sources[k], list: `kaynak:${k}` }));
  const listing = q.filters.listing_type === 'sale' ? 'Satılık' : 'Kiralık';
  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel
          title={`Bütçe üst sınırı · ${listing} · ${CURRENCY_LABELS[cur] ?? cur}`}
          description={
            cur === 'TRY'
              ? `${listing} için sabit bantlar; sınır değer üst banda düşer (ör. 4 M → 4 M – 6 M). Para birimleri toplanmaz.`
              : 'TL dışı para biriminde tek bant gösterilir. Para birimleri toplanmaz.'
          }
        >
          <BreakdownTable list={list} caption="Bütçe bantları" head="Bant" rows={budgetRows} criteria />
          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 text-[13px]">
            <div>
              <dt className="text-muted-foreground">Medyan üst sınır</dt>
              <dd className="numeric mt-0.5 text-[15px] font-bold">
                {money(b.stats.median) ?? <span className="text-[13px] font-semibold text-muted-foreground">yetersiz veri</span>}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">%90 üst sınır</dt>
              <dd className="numeric mt-0.5 text-[15px] font-bold">
                {money(b.stats.p90) ?? <span className="text-[13px] font-semibold text-muted-foreground">yetersiz veri</span>}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-[12px] text-muted-foreground">
            Her müşterinin en yüksek üst sınırı bir kez sayılır. Medyan en az 5, %90 en az 10 tekil müşteri ister.
          </p>
        </Panel>
        <Panel title="Emlak türü" description="Bir kriter birden çok tür seçebilir.">
          <BreakdownTable list={list} caption="Emlak türüne göre talep" head="Tür" rows={typeRows} />
        </Panel>
        <Panel title="Oda sayısı" description="Yalnız konut talepleri. Bir kriter birden çok oda seçebilir.">
          {roomRows ? (
            <BreakdownTable list={list} caption="Oda sayısına göre talep" head="Oda" rows={roomRows} />
          ) : (
            <p className="py-2 text-[13.5px] text-muted-foreground">Oda kırılımı yalnız konut ve &quot;Tümü&quot; kategorisinde gösterilir.</p>
          )}
        </Panel>
        <Panel title="Metrekare (en çok)" description="Kriterdeki en çok m² değerine göre.">
          <BreakdownTable list={list} caption="Metrekareye göre talep" head="Bant" rows={m2Rows} criteria />
        </Panel>
        <Panel title="Özellikler" description="Zorunlu ve tercih edilen özellikler ayrı sayılır.">
          <h3 className="mb-1 text-[13px] font-bold">Zorunlu</h3>
          <BreakdownTable list={list} caption="Zorunlu özellikler" head="Özellik" rows={feat(p.features.required, 'zorunlu')} empty="Zorunlu özellik seçilmemiş." />
          <h3 className="mt-5 mb-1 text-[13px] font-bold">Tercih</h3>
          <BreakdownTable list={list} caption="Tercih edilen özellikler" head="Özellik" rows={feat(p.features.preferred, 'tercih')} empty="Tercih edilen özellik seçilmemiş." />
        </Panel>
        <Panel title="Kriter kaynağı" description="Kriterin nereden girildiği.">
          <BreakdownTable list={list} caption="Kaynağa göre talep" head="Kaynak" rows={sourceRows} criteria />
        </Panel>
      </div>
      <ReadingNotes asOf={data.meta.as_of} visibility={visibility} />
    </div>
  );
}

// -----------------------------------------------------------------------------------------------------------------------------
// Eğilim
// -----------------------------------------------------------------------------------------------------------------------------
export function RadarTrendView({ data, visibility, list }: { data: RadarTrend; visibility: string; list: RadarListLink }) {
  const w = data.meta.window;
  const unit = data.meta.granularity === 'week' ? 'Haftalık (Pazartesi – Pazar)' : 'Aylık';
  const last = data.series.at(-1);
  const max = Math.max(0, ...data.series.map((s) => (s.new.suppressed || s.new.customers === null ? 0 : s.new.customers)));
  return (
    <div className="space-y-6">
      <dl className="grid gap-x-6 gap-y-2 rounded-2xl border border-border bg-surface p-4 text-[13px] shadow-[var(--shadow-1)] sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">İstenen dönem</dt>
          <dd className="font-semibold">
            {day(w.requested_from)} – {day(w.requested_to)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Hesaplanan pencere (dönem sınırlarına genişletildi)</dt>
          <dd className="font-semibold">
            {day(w.from)} – {day(w.to)} · {unit}
          </dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="sr-only">Son tamamlanan dönem</dt>
          <dd className="font-semibold">
            Son tamamlanan dönem: {last ? `${day(last.start)} – ${day(data.meta.complete_until)}` : day(data.meta.complete_until)}
            <span className="block text-[12px] font-normal text-muted-foreground">
              Yalnız tamamlanmış {data.meta.granularity === 'week' ? 'haftalar' : 'aylar'} gösterilir; içinde bulunulan dönem tamamlanınca eklenir.
            </span>
          </dd>
        </div>
      </dl>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard href={cardHref(list, 'yeni', data.totals.new)} label="Yeni talep" value={cardValue(data.totals.new)} icon={Users} tone="primary" hint="Pencerede kriter oluşturan tekil müşteri" />
        <StatCard
          href={cardHref(list, 'karsilanan', data.totals.fulfilled)}
          label="Karşılanan"
          value={cardValue(data.totals.fulfilled)}
          icon={ListChecks}
          tone="success"
          hint="Kriteri karşılandı olarak kapanan tekil müşteri"
        />
        <StatCard
          href={cardHref(list, 'iptal', data.totals.cancelled)}
          label="İptal edilen"
          value={cardValue(data.totals.cancelled)}
          icon={Hourglass}
          hint="Kriteri iptal edilen tekil müşteri (kişisel bilgileri silinen sayılmaz)"
        />
      </div>

      <Panel title="Dönemlere göre" description="Sayılar tekil müşteridir; kriterin ilk kaydındaki konum ve ilan türü esas alınır." bodyClassName="p-0 sm:p-0">
        {data.series.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13.5px] text-muted-foreground">Pencerede tamamlanmış dönem yok.</p>
        ) : (
          <TableWrap
            caption="Dönemlere göre yeni, karşılanan ve iptal edilen talep"
            zebra
            className="[&_table]:min-w-0 [&_td]:px-3 [&_th]:px-3 sm:[&_td]:px-4 sm:[&_th]:px-4"
          >
            <thead className="border-b border-border bg-surface-muted/50">
              <tr>
                <Th>Dönem</Th>
                <Th className="text-right whitespace-normal">Yeni talep</Th>
                <Th className="text-right whitespace-normal">Karşılanan</Th>
                <Th className="text-right whitespace-normal">İptal edilen</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.series.map((s) => {
                const v = s.new.suppressed || s.new.customers === null ? null : s.new.customers;
                return (
                  <tr key={s.start}>
                    <th scope="row" className={cn(td, 'text-left font-medium')}>
                      <span className="whitespace-nowrap">{shortDay(s.start)}</span> – <span className="whitespace-nowrap">{shortDay(s.end)}</span>
                    </th>
                    <td className={cn(td, 'text-right')}>
                      <span className="inline-flex items-center justify-end gap-2">
                        {v !== null && v > 0 && max > 0 && (
                          <span
                            aria-hidden
                            className="hidden h-1.5 rounded-full bg-primary sm:inline-block"
                            style={{ width: `${Math.max(4, (v / max) * 64)}px` }}
                          />
                        )}
                        <CountText cell={s.new} className="font-semibold" href={list?.(`yeni:${s.start}`)} />
                      </span>
                    </td>
                    <td className={cn(td, 'text-right')}>
                      <CountText cell={s.fulfilled} href={list?.(`karsilanan:${s.start}`)} />
                    </td>
                    <td className={cn(td, 'text-right')}>
                      <CountText cell={s.cancelled} href={list?.(`iptal:${s.start}`)} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
        <SuppressedNote cells={data.series.flatMap((s) => [s.new, s.fulfilled, s.cancelled])} className="border-t border-border px-5 py-3 sm:px-6" />
      </Panel>
      <ul aria-label="Okuma notları" className="space-y-1 rounded-xl bg-surface-muted/60 px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
        <li>
          <strong className="font-semibold text-foreground/80">Referans zamanı:</strong> {formatDateTime(data.meta.as_of)}.
        </li>
        <li>
          <strong className="font-semibold text-foreground/80">Görünürlüğünüz:</strong> {visibility}
        </li>
        <li>
          <strong className="font-semibold text-foreground/80">&lt;{RADAR_K} hücreler gösterilmez</strong>; bir dönem gizliyse toplamdan bulunamasın diye en
          küçük görünür dönem de gizlenebilir.
        </li>
        <li>
          <strong className="font-semibold text-foreground/80">Kırılım toplamları toplanmaz:</strong> bir müşteri birden çok dönemde sayılabilir; dönem toplamı
          tekil müşteridir.
        </li>
        <li>Veri başlangıcı: {data.meta.data_since ? formatDate(data.meta.data_since) : '—'}.</li>
      </ul>
    </div>
  );
}
