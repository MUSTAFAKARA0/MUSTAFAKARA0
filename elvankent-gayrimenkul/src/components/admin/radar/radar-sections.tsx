import { getT } from '#i18n';
import Link from '@/components/common/intent-link';
import { CalendarClock, Download, Globe2, Hourglass, ListChecks, MapPinOff, Users } from 'lucide-react';
import { Panel, StatCard, TableWrap, Th, td } from '@/components/panel/ui';
import { getFormat } from '@/hooks/use-format';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { TALEP_RADAR } from '@/i18n/tr/panel/talep-radar';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { cn } from '@/lib/utils';
import { formatMoney } from '@/modules/crm/criteria-schema';
import {
  RADAR_K,
  bandLabel,
  ratioText,
  roomLabel,
  suppressedText,
  type RadarCell,
  type RadarCount,
  type RadarSnapshot,
  type RadarT,
  type RadarTrend,
} from '@/modules/crm/radar-shared';
import {
  RADAR_CATEGORIES,
  RADAR_CURRENCIES,
  RADAR_SECTIONS,
  isGapSection,
  radarHref,
  radarSectionLabels,
  visibleCriteria,
  type RadarMapPoint,
  type RadarQuery,
} from '@/modules/crm/radar-view';
import { DemandMap } from './demand-map';

/**
 * P5-2 · Talep Radar bölümleri (sunucu bileşenleri). Sayılar yalnız veritabanı çıktısından yazılır; bastırılmış hücre "<5 ·
 * yetersiz veri" metnidir ve hiçbir zaman bağlantı değildir. Müşteri / talep listeleri bölge süzgeci desteklemediği için sayı
 * hücreleri listeye bağlanmaz (yanlış süzgeçle farklı sayı gösteren bağlantı verilmez); bölge adı alt bölgeye iner.
 */

const currencyLabels = (t: RadarT): Record<string, string> => ({ TRY: t('para.TRY'), USD: '$ USD', EUR: '€ EUR', GBP: '£ GBP' });
const day = (d: string | null | undefined) => (d ? getFormat().formatDate(`${d.slice(0, 10)}T12:00:00Z`) : '—');
const shortDay = (d: string) => getFormat().formatShortDate(`${d.slice(0, 10)}T12:00:00Z`);

/** Hücre: bastırılmışsa yetersiz veri metni (ekran okuyucuya açık), değilse sayı */
export function CountText({ cell, className }: { cell: RadarCount | null | undefined; className?: string }) {
  const t = getT(TALEP_RADAR);
  const { formatNumber } = getFormat();
  if (!cell || cell.suppressed || cell.customers === null)
    return (
      <span className={cn('text-[12.5px] font-medium text-muted-foreground', className)} title={t('gizliHucreIpucu', { n: RADAR_K - 1 })}>
        {suppressedText(t)}
      </span>
    );
  return <span className={cn('numeric', className)}>{formatNumber(cell.customers)}</span>;
}
function CriteriaText({ cell }: { cell: RadarCell }) {
  const { formatNumber } = getFormat();
  const n = visibleCriteria(cell);
  return n === null ? <CountText cell={null} /> : <span className="numeric">{formatNumber(n)}</span>;
}
const cardValue = (cell: RadarCount) =>
  cell.suppressed || cell.customers === null ? (
    <span className="text-[1.05rem] font-semibold text-muted-foreground">{suppressedText(getT(TALEP_RADAR))}</span>
  ) : (
    getFormat().formatNumber(cell.customers)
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
  const t = getT(TALEP_RADAR);
  const bolumler = radarSectionLabels(t);
  return (
    <nav aria-label={t('bolumler')} className="mb-4 flex flex-wrap gap-1 border-b border-border">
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
          {bolumler[s]}
        </Link>
      ))}
    </nav>
  );
}

const field = 'mt-1 block h-9 w-full min-w-0 rounded-lg border border-border bg-surface px-2 text-[13px] text-foreground';
const fieldLabel = 'min-w-0 text-[12px] font-semibold text-muted-foreground';

export function RadarFilterForm({
  q,
  cities,
  districts,
}: {
  q: RadarQuery;
  cities: { id: number; name: string }[];
  districts: { id: number; name: string }[];
}) {
  const t = getT(TALEP_RADAR);
  const tIlan = getT(ILAN);
  const kategoriler = etiketHaritasi(ILAN, 'kategori', tIlan);
  const f = q.filters;
  return (
    <form
      method="get"
      action="/admin/analitik"
      aria-label={t('suzgecler')}
      className="mb-5 rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-1)]"
    >
      <input type="hidden" name="sekme" value="talep" />
      {q.section !== 'genel' && <input type="hidden" name="bolum" value={q.section} />}
      {q.section === 'egilim' && Object.entries(q.period).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <label className={fieldLabel}>
          {t('ilanTuru')}
          <select name="tur" defaultValue={f.listing_type === 'rent' ? 'kiralik' : 'satilik'} className={field}>
            <option value="satilik">{tIlan('tur.sale')}</option>
            <option value="kiralik">{tIlan('tur.rent')}</option>
          </select>
        </label>
        <label className={fieldLabel}>
          {t('kategori')}
          <select name="kategori" defaultValue={f.category ?? ''} className={field}>
            <option value="">{t('tumu')}</option>
            {RADAR_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {kategoriler[c]}
              </option>
            ))}
          </select>
        </label>
        <label className={fieldLabel}>
          {t('duzey.city')}
          <select name="il" defaultValue={f.city_id === null ? '' : String(f.city_id)} className={field}>
            <option value="">{t('tumIller')}</option>
            {cities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className={fieldLabel}>
          {t('duzey.district')}
          <select
            name="ilce"
            defaultValue={f.district_id === null ? '' : String(f.district_id)}
            className={field}
            disabled={f.city_id === null}
            aria-describedby="radar-ilce-ipucu"
          >
            <option value="">{f.city_id === null ? t('onceIl') : t('tumIlceler')}</option>
            {districts.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        {q.section !== 'egilim' && !isGapSection(q.section) && (
          <label className={fieldLabel}>
            {t('paraBirimi')}
            <select name="pb" defaultValue={f.currency} className={field}>
              {RADAR_CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {currencyLabels(t)[c]}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={fieldLabel}>
          {t('kapsam')}
          <select name="kapsam" defaultValue={f.scope === 'mine' ? 'benim' : 'ofis'} className={field}>
            <option value="ofis">{t('kapsam.ofis')}</option>
            <option value="benim">{t('kapsam.benim')}</option>
          </select>
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="submit" className="h-9 rounded-lg bg-surface-inverse px-4 text-[13px] font-semibold text-inverse-foreground hover:opacity-90">
          {t('uygula')}
        </button>
        <Link
          href={radarHref({
            ...q,
            filters: { ...q.filters, listing_type: 'sale', category: null, city_id: null, district_id: null, currency: 'TRY', scope: 'office' },
          })}
          className="text-[13px] font-semibold text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {t('temizle')}
        </Link>
        <p id="radar-ilce-ipucu" className="text-[12px] text-muted-foreground">
          {t('suzgecNotu')}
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
  const t = getT(TALEP_RADAR);
  const { formatDateTime } = getFormat();
  return (
    <ul aria-label={t('okumaNotlari')} className="mt-6 space-y-1 rounded-xl bg-surface-muted/60 px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
      <li>
        <strong className="font-semibold text-foreground/80">{t('referansZamani')}</strong> {t('not.referans', { zaman: formatDateTime(asOf) })}
      </li>
      <li>
        <strong className="font-semibold text-foreground/80">{t('gorunurlugunuz')}</strong> {visibility}
      </li>
      <li>
        <strong className="font-semibold text-foreground/80">{t('not.gizliBaslik', { k: RADAR_K })}</strong> {t('not.gizli', { n: RADAR_K - 1, yazi: suppressedText(t) })}
      </li>
      {supply && (
        <li>
          <strong className="font-semibold text-foreground/80">{t('not.arzBaslik')}</strong> {t('not.arz')}
        </li>
      )}
      <li>
        <strong className="font-semibold text-foreground/80">{t('not.toplanmazBaslik')}</strong> {t('not.toplanmaz')}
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
}: {
  data: RadarSnapshot;
  q: RadarQuery;
  cityName: string | null;
  districtName: string | null;
  visibility: string;
  map: { points: RadarMapPoint[]; missing: { id: number; name: string }[]; attribution: string; maxZoom: number };
  exportHref: string | null;
}) {
  const t = getT(TALEP_RADAR);
  const { formatDate, formatNumber } = getFormat();
  const level = data.meta.level;
  const toplam = data.totals;
  const childLabel = level === 'city' ? t('duzey.city') : level === 'district' ? t('duzey.district') : t('duzey.neighborhood');
  const tableTitle =
    level === 'city'
      ? t('illereGore')
      : level === 'district'
        ? t('ilcelereGore', { il: cityName ?? t('duzey.city') })
        : t('mahallelereGore', { ilce: districtName ?? t('duzey.district') });
  const drill = (id: number) =>
    level === 'city' ? radarHref(q, { il: String(id), ilce: null }) : level === 'district' ? radarHref(q, { ilce: String(id) }) : null;
  const crumbs = [
    { label: t('tumIller'), href: level === 'city' ? null : radarHref(q, { il: null, ilce: null }) },
    ...(level !== 'city' ? [{ label: cityName ?? t('duzey.city'), href: level === 'neighborhood' ? radarHref(q, { ilce: null }) : null }] : []),
    ...(level === 'neighborhood' ? [{ label: districtName ?? t('duzey.district'), href: null }] : []),
  ];
  return (
    <div className="space-y-6">
      <section aria-labelledby="radar-kartlar" className="space-y-3">
        <h2 id="radar-kartlar" className="sr-only">
          {t('ozet')}
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
          <StatCard label={t('etkinMusteri')} value={cardValue(toplam)} icon={Users} tone="primary" hint={t('etkinMusteriIpucu')} />
          <StatCard
            label={t('etkinKriter')}
            value={visibleCriteria(toplam) === null ? cardValue({ customers: null, suppressed: true }) : formatNumber(visibleCriteria(toplam)!)}
            icon={ListChecks}
            hint={t('etkinKriterIpucu')}
          />
          <StatCard label={t('beklemede')} value={cardValue(toplam.on_hold)} icon={Hourglass} hint={t('beklemedeIpucu')} />
          <StatCard
            label={t('konumFarkEtmez')}
            value={cardValue(data.buckets.location_any)}
            icon={Globe2}
            hint={t('konumFarkEtmezIpucu')}
          />
          <StatCard
            label={t('konumsuz')}
            value={cardValue(data.buckets.location_unknown)}
            icon={MapPinOff}
            hint={t('konumsuzIpucu')}
          />
          <StatCard
            label={t('veriBaslangici')}
            value={<span className="text-[1.3rem]">{data.meta.data_since ? formatDate(data.meta.data_since) : '—'}</span>}
            icon={CalendarClock}
            hint={t('veriBaslangiciIpucu')}
          />
        </div>
      </section>

      <Panel
        title={tableTitle}
        description={t('bolgeAciklama')}
        bodyClassName="p-0 sm:p-0"
        actions={
          exportHref ? (
            <a
              href={exportHref}
              download
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-surface px-3 text-[13px] font-semibold hover:bg-surface-muted"
            >
              <Download className="size-4" aria-hidden /> {t('csvIndir')}
            </a>
          ) : undefined
        }
      >
        <nav aria-label={t('bolgeDuzeyi')} className="border-b border-border px-5 py-2.5 text-[13px] sm:px-6">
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
          <p className="px-5 py-8 text-center text-[13.5px] text-muted-foreground sm:px-6">{t('bolgeBos')}</p>
        ) : (
          <TableWrap caption={tableTitle} zebra className="[&_table]:min-w-0 [&_td]:px-3 [&_th]:px-3 sm:[&_td]:px-4 sm:[&_th]:px-4">
            <thead className="border-b border-border bg-surface-muted/50">
              <tr>
                <Th>{childLabel}</Th>
                <Th className="text-right whitespace-normal">
                  {t('talepSutunu')} <span className="block text-[11px] font-semibold tracking-normal normal-case">{t('tekilMusteri')}</span>
                </Th>
                <Th className="text-right whitespace-normal">
                  {t('arzSutunu')} <span className="block text-[11px] font-semibold tracking-normal normal-case">{t('yayindakiIlan')}</span>
                </Th>
                <Th className="text-right whitespace-normal">{t('talepArz')}</Th>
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
                      <CountText cell={r} className="font-semibold" />
                    </td>
                    <td className={cn(td, 'numeric text-right')}>{formatNumber(r.supply)}</td>
                    <td className={cn(td, 'text-right', r.no_supply ? 'text-[12.5px] text-muted-foreground' : 'numeric')}>{ratioText(r, t)}</td>
                  </tr>
                );
              })}
              {data.regions.length === 0 && (
                <tr>
                  <td colSpan={4} className={cn(td, 'text-center text-muted-foreground')}>
                    {t('altBolgeBos')}
                  </td>
                </tr>
              )}
            </tbody>
            {data.upper && (
              <tbody className="border-t-2 border-border bg-surface-muted/40">
                <tr>
                  <th scope="row" className={cn(td, 'text-left font-semibold')}>
                    {t('geneli', { ad: data.upper.name ?? `#${data.upper.id}` })}
                    <span className="block text-[12px] font-normal text-muted-foreground">
                      {t('belirtilmemisNotu', { duzey: data.upper.level === 'city' ? t('ilcesiBelirtilmemis') : t('mahallesiBelirtilmemis') })}
                    </span>
                  </th>
                  <td className={cn(td, 'text-right')}>
                    <CountText cell={data.upper} className="font-semibold" />
                  </td>
                  <td className={cn(td, 'numeric text-right')}>{formatNumber(data.upper.supply_unspecified)}</td>
                  <td className={cn(td, 'text-right text-muted-foreground')}>—</td>
                </tr>
              </tbody>
            )}
          </TableWrap>
        )}
        <p className="border-t border-border px-5 py-3 text-[12px] text-muted-foreground sm:px-6">
          {t('talepArzNotu', { yazi: t('arzYok') })}
        </p>
      </Panel>

      <Panel title={t('harita')} description={t('haritaAciklama')}>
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
type Row = { key: string; label: React.ReactNode; cell: RadarCount | RadarCell; criteria?: boolean; muted?: boolean };

function BreakdownTable({
  caption,
  head,
  rows,
  criteria = false,
  empty,
}: {
  caption: string;
  head: string;
  rows: Row[];
  criteria?: boolean;
  empty?: string;
}) {
  const t = getT(TALEP_RADAR);
  if (rows.length === 0) return <p className="py-2 text-[13.5px] text-muted-foreground">{empty ?? t('kayitYok')}</p>;
  return (
    <TableWrap caption={caption} className="-mx-5 sm:-mx-6 [&_table]:min-w-0">
      <thead className="border-b border-border">
        <tr>
          <Th className="w-full">{head}</Th>
          <Th className="text-right">{t('musteri')}</Th>
          {criteria && <Th className="text-right">{t('kriter')}</Th>}
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {rows.map((r) => (
          <tr key={r.key}>
            <th scope="row" className={cn(td, 'py-2.5 text-left font-medium', r.muted && 'text-muted-foreground')}>
              {r.label}
            </th>
            <td className={cn(td, 'py-2.5 text-right font-semibold')}>
              <CountText cell={r.cell} />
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
  );
}

export function RadarProfile({
  data,
  q,
  typeName,
  featureName,
  visibility,
}: {
  data: RadarSnapshot;
  q: RadarQuery;
  typeName: (id: number) => string;
  featureName: (id: number) => string;
  visibility: string;
}) {
  const t = getT(TALEP_RADAR);
  const tIlan = getT(ILAN);
  const { formatRooms } = getFormat();
  const kaynaklar = etiketHaritasi(TALEP_RADAR, 'kaynak', t);
  const p = data.profile;
  const b = p.budget;
  const cur = b.currency;
  const money = (v: number | null) => (v === null ? null : formatMoney(v, cur, t.locale));
  const budgetRows: Row[] = [
    ...b.bands.map((x) => ({
      key: `b${x.min}`,
      label: cur === 'TRY' ? bandLabel(x.min, x.max, 'money', t) : t('ustSinirTekBant'),
      cell: x,
      criteria: true,
    })),
    { key: 'min', label: t('yalnizAltEnAz'), cell: b.min_only, muted: true },
    { key: 'any', label: t('farkEtmez'), cell: b.any, muted: true },
    { key: 'uns', label: t('belirtilmemis'), cell: b.unspecified, muted: true },
    ...b.other_currencies.map((o, i) =>
      o.insufficient
        ? { key: `o${i}`, label: t('digerParaYetersiz'), cell: { customers: null, criteria: null, suppressed: true } as RadarCell, muted: true }
        : { key: `o${o.currency}`, label: t('digerPara', { para: o.currency }), cell: o as RadarCell, muted: true },
    ),
  ];
  const m = p.m2;
  const m2Rows: Row[] = [
    ...m.bands.map((x) => ({ key: `m${x.min}`, label: bandLabel(x.min, x.max, 'm2', t), cell: x })),
    { key: 'min', label: t('yalnizAltEnAz'), cell: m.min_only, muted: true },
    { key: 'any', label: t('farkEtmez'), cell: m.any, muted: true },
    { key: 'uns', label: t('belirtilmemis'), cell: m.unspecified, muted: true },
  ];
  const typeRows: Row[] = [
    ...byVisible(p.property_types.items).map((x) => ({ key: `t${x.id}`, label: typeName(x.id), cell: x })),
    { key: 'any', label: t('farkEtmez'), cell: p.property_types.any, muted: true },
    { key: 'uns', label: t('belirtilmemis'), cell: p.property_types.unspecified, muted: true },
  ];
  const roomRows: Row[] | null = p.rooms
    ? [
        ...p.rooms.items.map((x) => ({ key: `r${x.rooms}`, label: roomLabel(x.rooms, t, formatRooms), cell: x })),
        { key: 'any', label: t('farkEtmez'), cell: p.rooms.any, muted: true },
        { key: 'uns', label: t('belirtilmemis'), cell: p.rooms.unspecified, muted: true },
      ]
    : null;
  const feat = (items: (RadarCount & { id: number })[], k: string) => byVisible(items).map((x) => ({ key: `${k}${x.id}`, label: featureName(x.id), cell: x }));
  const sourceRows: Row[] = (['panel', 'web', 'lead'] as const).map((k) => ({ key: k, label: kaynaklar[k], cell: p.sources[k] }));
  const listing = q.filters.listing_type === 'sale' ? tIlan('tur.sale') : tIlan('tur.rent');
  return (
    <div className="space-y-6">
      <div className="grid gap-6 xl:grid-cols-2">
        <Panel
          title={t('butceBaslik', { tur: listing, para: currencyLabels(t)[cur] ?? cur })}
          description={
            cur === 'TRY'
              ? t('butceAciklama', { tur: listing })
              : t('butceDoviz')
          }
        >
          <BreakdownTable caption={t('butceBantlari')} head={t('bant')} rows={budgetRows} criteria />
          <dl className="mt-4 grid grid-cols-2 gap-3 border-t border-border pt-4 text-[13px]">
            <div>
              <dt className="text-muted-foreground">{t('medyanUst')}</dt>
              <dd className="numeric mt-0.5 text-[15px] font-bold">
                {money(b.stats.median) ?? <span className="text-[13px] font-semibold text-muted-foreground">{t('yetersizVeri')}</span>}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">{t('yuzde90Ust')}</dt>
              <dd className="numeric mt-0.5 text-[15px] font-bold">
                {money(b.stats.p90) ?? <span className="text-[13px] font-semibold text-muted-foreground">{t('yetersizVeri')}</span>}
              </dd>
            </div>
          </dl>
          <p className="mt-2 text-[12px] text-muted-foreground">
            {t('butceNotu')}
          </p>
        </Panel>
        <Panel title={t('emlakTuru')} description={t('emlakTuruAciklama')}>
          <BreakdownTable caption={t('emlakTuruTablo')} head={t('tur')} rows={typeRows} />
        </Panel>
        <Panel title={t('odaSayisi')} description={t('odaAciklama')}>
          {roomRows ? (
            <BreakdownTable caption={t('odaTablo')} head={t('oda')} rows={roomRows} />
          ) : (
            <p className="py-2 text-[13.5px] text-muted-foreground">{t('odaYok')}</p>
          )}
        </Panel>
        <Panel title={t('metrekareBaslik')} description={t('metrekareAciklama')}>
          <BreakdownTable caption={t('metrekareTablo')} head={t('bant')} rows={m2Rows} criteria />
        </Panel>
        <Panel title={t('ozellikler')} description={t('ozelliklerAciklama')}>
          <h3 className="mb-1 text-[13px] font-bold">{t('zorunlu')}</h3>
          <BreakdownTable caption={t('zorunluTablo')} head={t('ozellik')} rows={feat(p.features.required, 'z')} empty={t('zorunluYok')} />
          <h3 className="mt-5 mb-1 text-[13px] font-bold">{t('tercih')}</h3>
          <BreakdownTable caption={t('tercihTablo')} head={t('ozellik')} rows={feat(p.features.preferred, 't')} empty={t('tercihYok')} />
        </Panel>
        <Panel title={t('kriterKaynagi')} description={t('kriterKaynagiAciklama')}>
          <BreakdownTable caption={t('kaynakTablo')} head={t('kaynak')} rows={sourceRows} criteria />
        </Panel>
      </div>
      <ReadingNotes asOf={data.meta.as_of} visibility={visibility} />
    </div>
  );
}

// -----------------------------------------------------------------------------------------------------------------------------
// Eğilim
// -----------------------------------------------------------------------------------------------------------------------------
export function RadarTrendView({ data, visibility }: { data: RadarTrend; visibility: string }) {
  const t = getT(TALEP_RADAR);
  const { formatDate, formatDateTime } = getFormat();
  const w = data.meta.window;
  const unit = data.meta.granularity === 'week' ? t('haftalik') : t('aylik');
  const last = data.series.at(-1);
  const max = Math.max(0, ...data.series.map((s) => (s.new.suppressed || s.new.customers === null ? 0 : s.new.customers)));
  return (
    <div className="space-y-6">
      <dl className="grid gap-x-6 gap-y-2 rounded-2xl border border-border bg-surface p-4 text-[13px] shadow-[var(--shadow-1)] sm:grid-cols-2">
        <div>
          <dt className="text-muted-foreground">{t('istenenDonem')}</dt>
          <dd className="font-semibold">
            {day(w.requested_from)} – {day(w.requested_to)}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{t('hesaplananPencere')}</dt>
          <dd className="font-semibold">
            {day(w.from)} – {day(w.to)} · {unit}
          </dd>
        </div>
        <div className="sm:col-span-2">
          <dt className="sr-only">{t('sonDonem')}</dt>
          <dd className="font-semibold">
            {t('sonDonemSatiri', { donem: last ? `${day(last.start)} – ${day(data.meta.complete_until)}` : day(data.meta.complete_until) })}
            <span className="block text-[12px] font-normal text-muted-foreground">
              {t('tamamlanmisNotu', { donemler: t(data.meta.granularity === 'week' ? 'donem.haftalar' : 'donem.aylar') })}
            </span>
          </dd>
        </div>
      </dl>

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label={t('yeniTalep')} value={cardValue(data.totals.new)} icon={Users} tone="primary" hint={t('yeniTalepIpucu')} />
        <StatCard
          label={t('karsilanan')}
          value={cardValue(data.totals.fulfilled)}
          icon={ListChecks}
          tone="success"
          hint={t('karsilananIpucu')}
        />
        <StatCard
          label={t('iptalEdilen')}
          value={cardValue(data.totals.cancelled)}
          icon={Hourglass}
          hint={t('iptalEdilenIpucu')}
        />
      </div>

      <Panel title={t('donemlereGore')} description={t('donemlereGoreAciklama')} bodyClassName="p-0 sm:p-0">
        {data.series.length === 0 ? (
          <p className="px-5 py-8 text-center text-[13.5px] text-muted-foreground">{t('donemYok')}</p>
        ) : (
          <TableWrap
            caption={t('donemTablo')}
            zebra
            className="[&_table]:min-w-0 [&_td]:px-3 [&_th]:px-3 sm:[&_td]:px-4 sm:[&_th]:px-4"
          >
            <thead className="border-b border-border bg-surface-muted/50">
              <tr>
                <Th>{t('donem')}</Th>
                <Th className="text-right whitespace-normal">{t('yeniTalep')}</Th>
                <Th className="text-right whitespace-normal">{t('karsilanan')}</Th>
                <Th className="text-right whitespace-normal">{t('iptalEdilen')}</Th>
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
                        <CountText cell={s.new} className="font-semibold" />
                      </span>
                    </td>
                    <td className={cn(td, 'text-right')}>
                      <CountText cell={s.fulfilled} />
                    </td>
                    <td className={cn(td, 'text-right')}>
                      <CountText cell={s.cancelled} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
      </Panel>
      <ul aria-label={t('okumaNotlari')} className="space-y-1 rounded-xl bg-surface-muted/60 px-4 py-3 text-[12.5px] leading-relaxed text-muted-foreground">
        <li>
          <strong className="font-semibold text-foreground/80">{t('referansZamani')}</strong> {formatDateTime(data.meta.as_of)}.
        </li>
        <li>
          <strong className="font-semibold text-foreground/80">{t('gorunurlugunuz')}</strong> {visibility}
        </li>
        <li>
          <strong className="font-semibold text-foreground/80">{t('not.donemGizliBaslik', { k: RADAR_K })}</strong>{t('not.donemGizli')}
        </li>
        <li>
          <strong className="font-semibold text-foreground/80">{t('not.toplanmazBaslik')}</strong> {t('not.donemToplanmaz')}
        </li>
        <li>{t('veriBaslangiciSatiri', { tarih: data.meta.data_since ? formatDate(data.meta.data_since) : '—' })}</li>
      </ul>
    </div>
  );
}
