import { getT } from '#i18n';
import { ESLESMELER } from '@/i18n/tr/panel/eslesmeler';
import Link from '@/components/common/intent-link';
import { Check, Info, Minus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { MatchMarkButtons } from '@/components/admin/crm/match-mark-buttons';
import { getFormat } from '@/hooks/use-format';
import { cn } from '@/lib/utils';
import type { CriteriaMatch, MatchChecks, MatchState, PropertyMatch } from '@/modules/crm/match';

/**
 * P3-1 · KARAYS Match sonuçları (yalnız okuma). Uydurma puan / yüzde yok: hangi koşulun tuttuğu tek tek, tercih edilen
 * özelliklerden kaçının karşılandığı gerçek sayıyla, m² karşılaştırmasının brüt mü net mi olduğu açıkça yazılır.
 * "Bütçeye yakın" (±%10) ayrı bölümde; kesin eşleşme sayısına katılmaz. P3-2 işaret düğmeleri yalnız kesin eşleşmede ve olay
 * tablosu kuruluyken (eski şemada düğme yok); işaret ofis genelidir.
 */
const SHOWN: (keyof MatchChecks)[] = ['category', 'property_type', 'location', 'budget', 'm2', 'rooms', 'required_features'];
type Cur = 'TRY' | 'USD' | 'EUR';
type MarkMap = Map<string, { status: 'new' | 'forwarded' | 'dismissed'; version: number }>;

function CheckList({ checks, m2Basis }: { checks: MatchChecks; m2Basis: 'gross' | 'net' | null }) {
  const t = getT(ESLESMELER);
  return (
    <ul className="mt-2 flex flex-wrap gap-1.5" aria-label={t('kosullar')}>
      {SHOWN.map((k) => {
        const s = checks[k];
        const label = k === 'm2' && s === 'ok' && m2Basis ? t(m2Basis === 'gross' ? 'brutM2' : 'netM2') : t(`kosul.${k}`);
        return (
          <li
            key={k}
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[12px]',
              s === 'ok'
                ? 'border-success/30 bg-success-soft text-success'
                : s === 'near'
                  ? 'border-warning/40 bg-warning-soft text-foreground'
                  : 'border-border text-muted-foreground',
            )}
          >
            {s === 'ok' ? <Check className="size-3" aria-hidden /> : <Minus className="size-3" aria-hidden />}
            {label}: {t(`sonuc.${s}`)}
          </li>
        );
      })}
    </ul>
  );
}

export function MatchUnavailable({ state }: { state: MatchState }) {
  const t = getT(ESLESMELER);
  const text = t(!state.available ? 'kapaliGuncelleme' : state.suspended ? 'kapaliAski' : 'kapaliPaket');
  return (
    <p className="flex items-start gap-2 text-[13.5px] text-muted-foreground">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden /> {text}
    </p>
  );
}

function PropertyRow({ m, mark }: { m: PropertyMatch; mark?: { criteriaId: string; byPair: MarkMap; canWrite: boolean } }) {
  const t = getT(ESLESMELER);
  const { formatNumber, formatPrice, formatRooms } = getFormat();
  const money = (v: number, c: string) => (['TRY', 'USD', 'EUR'].includes(c) ? formatPrice(v, c as Cur) : `${formatNumber(v)} ${c}`);
  const st = mark?.byPair.get(`${mark.criteriaId}:${m.propertyId}`);
  return (
    <li className="rounded-xl border border-border bg-surface p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <Link href={`/admin/ilanlar/${m.propertyId}`} className="min-w-0 font-semibold hover:underline">
          <span className="block truncate">{m.title}</span>
        </Link>
        <span className="numeric text-[13.5px] font-semibold">{m.price === null ? t('fiyatYok') : money(m.price, m.currency)}</span>
      </div>
      <p className="mt-0.5 text-[12.5px] text-muted-foreground">
        {m.referenceNo}
        {m.roomsLabel ? ` · ${formatRooms(m.roomsLabel)}` : ''}
        {m.m2 !== null ? ` · ${t(m.m2Basis === 'net' ? 'netAlan' : 'brutAlan', { alan: formatNumber(m.m2) })}` : ''}
        {m.preferredTotal > 0 ? ` · ${t('tercihEk', { toplam: m.preferredTotal, karsilanan: m.preferredHit })}` : ''}
        {m.kind === 'near' && m.budgetGap !== null ? ` · ${t(m.budgetGap > 0 ? 'tutarUstunde' : 'tutarAltinda', { tutar: money(Math.abs(m.budgetGap), m.currency) })}` : ''}
      </p>
      <CheckList checks={m.checks} m2Basis={m.m2Basis} />
      {mark && m.kind === 'exact' && (mark.canWrite || (st && st.status !== 'new')) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {st && st.status !== 'new' && (
            <Badge variant={st.status === 'forwarded' ? 'info' : 'neutral'} title={st.status === 'forwarded' ? t('beyanBaslik') : undefined}>
              {t(`durum.${st.status}`)}
              {st.status === 'forwarded' && <span className="sr-only"> {t('beyanEk')}</span>}
            </Badge>
          )}
          <MatchMarkButtons
            criteriaId={mark.criteriaId}
            propertyId={m.propertyId}
            status={st?.status ?? 'new'}
            version={st?.version ?? 0}
            canWrite={mark.canWrite}
            label={`${m.referenceNo} · ${m.title}`}
          />
        </div>
      )}
    </li>
  );
}

/** Bir kriterin uygun ilanları */
export function CriteriaMatchList({
  title,
  result,
  marks,
}: {
  title: string;
  result: { exactCount: number; items: PropertyMatch[] } | undefined;
  marks?: { criteriaId: string; byPair: MarkMap; canWrite: boolean };
}) {
  const t = getT(ESLESMELER);
  const { formatNumber } = getFormat();
  const exact = result?.items.filter((m) => m.kind === 'exact') ?? [];
  const near = result?.items.filter((m) => m.kind === 'near') ?? [];
  return (
    <section aria-label={t('uygunBolge', { baslik: title })} className="space-y-2">
      <h3 className="text-[14px] font-semibold">
        {title} <Badge variant={exact.length ? 'success' : 'neutral'}>{t('uygunSayi', { n: formatNumber(result?.exactCount ?? 0) })}</Badge>
      </h3>
      {exact.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">{t('uygunYok')}</p>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2">
          {exact.map((m) => (
            <PropertyRow key={m.propertyId} m={m} mark={marks} />
          ))}
        </ul>
      )}
      {near.length > 0 && (
        <details className="rounded-xl border border-dashed border-border p-3">
          <summary className="cursor-pointer text-[13px] font-semibold">{t('yakinOzet', { adet: formatNumber(near.length) })}</summary>
          <p className="mt-1 text-[12.5px] text-muted-foreground">
            {t('yakinAciklama')}
          </p>
          <ul className="mt-2 grid gap-2 md:grid-cols-2">
            {near.map((m) => (
              <PropertyRow key={m.propertyId} m={m} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** Bir ilana uyan müşteriler (yalnız görülebilen müşteriler; iletişim bilgisi yok) */
export function PropertyMatchList({ result }: { result: { exactCount: number; items: CriteriaMatch[] } }) {
  const t = getT(ESLESMELER);
  const { formatNumber } = getFormat();
  const exact = result.items.filter((m) => m.kind === 'exact');
  const near = result.items.filter((m) => m.kind === 'near');
  const row = (m: CriteriaMatch) => (
    <li key={m.criteriaId} className="rounded-xl border border-border bg-surface p-3">
      <Link href={`/admin/musteriler/${m.customerId}?sekme=kriterler`} className="font-semibold hover:underline">
        {m.customerName}
      </Link>
      <p className="mt-0.5 text-[12.5px] text-muted-foreground">
        {m.preferredTotal > 0 ? t('tercihVar', { toplam: m.preferredTotal, karsilanan: m.preferredHit }) : t('tercihYok')}
        {m.kind === 'near' && m.budgetGap !== null ? ` · ${t(m.budgetGap > 0 ? 'butceUstunde' : 'butceAltinda')}` : ''}
      </p>
      <CheckList checks={m.checks} m2Basis={m.m2Basis} />
    </li>
  );
  return (
    <div className="space-y-3">
      {exact.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">{t('musteriYok')}</p>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2">{exact.map(row)}</ul>
      )}
      {near.length > 0 && (
        <details className="rounded-xl border border-dashed border-border p-3">
          <summary className="cursor-pointer text-[13px] font-semibold">{t('yakin', { adet: formatNumber(near.length) })}</summary>
          <ul className="mt-2 grid gap-2 md:grid-cols-2">{near.map(row)}</ul>
        </details>
      )}
    </div>
  );
}
