import Link from '@/components/common/intent-link';
import { Check, Info, Minus } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { MatchMarkButtons } from '@/components/admin/crm/match-mark-buttons';
import { formatNumber, formatPrice } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { CheckState, CriteriaMatch, MatchChecks, MatchState, PropertyMatch } from '@/modules/crm/match';

/**
 * P3-1 · KARAYS Match sonuçları (yalnız okuma). Uydurma puan / yüzde yok: hangi koşulun tuttuğu tek tek, tercih edilen
 * özelliklerden kaçının karşılandığı gerçek sayıyla, m² karşılaştırmasının brüt mü net mi olduğu açıkça yazılır.
 * "Bütçeye yakın" (±%10) ayrı bölümde; kesin eşleşme sayısına katılmaz. P3-2 işaret düğmeleri yalnız kesin eşleşmede ve olay
 * tablosu kuruluyken (eski şemada düğme yok); işaret ofis genelidir.
 */
const CHECK_LABELS: Record<keyof MatchChecks, string> = {
  listing_type: 'İlan türü',
  // KT-14: kriter formuyla aynı adlar — "Gayrimenkul türü" kategori (Konut, Ticari…), "Alt tür" daire / villa…
  category: 'Gayrimenkul türü',
  property_type: 'Alt tür',
  location: 'Konum',
  budget: 'Bütçe',
  m2: 'm²',
  rooms: 'Oda',
  required_features: 'Zorunlu özellikler',
};
const STATE_TEXT: Record<CheckState, string> = { ok: 'uygun', any: 'fark etmez', unknown: 'belirtilmemiş', near: 'bütçeye yakın', fail: 'uygun değil' };
const SHOWN: (keyof MatchChecks)[] = ['category', 'property_type', 'location', 'budget', 'm2', 'rooms', 'required_features'];
type Cur = 'TRY' | 'USD' | 'EUR';
type MarkMap = Map<string, { status: 'new' | 'forwarded' | 'dismissed'; version: number }>;
const MARK_LABEL = { forwarded: 'İletildi', dismissed: 'İlgisiz' } as const;
const money = (v: number, c: string) => (['TRY', 'USD', 'EUR'].includes(c) ? formatPrice(v, c as Cur) : `${formatNumber(v)} ${c}`);

function CheckList({ checks, m2Basis }: { checks: MatchChecks; m2Basis: 'gross' | 'net' | null }) {
  return (
    <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Koşullar">
      {SHOWN.map((k) => {
        const s = checks[k];
        const label = k === 'm2' && s === 'ok' && m2Basis ? (m2Basis === 'gross' ? 'Brüt m²' : 'Net m² (brüt yok)') : CHECK_LABELS[k];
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
            {label}: {STATE_TEXT[s]}
          </li>
        );
      })}
    </ul>
  );
}

export function MatchUnavailable({ state }: { state: MatchState }) {
  const text = !state.available
    ? 'Eşleştirme, ilgili güncelleme uygulandığında burada görünür.'
    : state.suspended
      ? 'Abonelik ya da deneme süreniz bittiği için eşleştirme şu anda kapalı.'
      : 'KARAYS Match, Profesyonel ve Kurumsal paketlerde bulunur. Arama kriterleriniz korunur.';
  return (
    <p className="flex items-start gap-2 text-[13.5px] text-muted-foreground">
      <Info className="mt-0.5 size-4 shrink-0" aria-hidden /> {text}
    </p>
  );
}

function PropertyRow({ m, mark }: { m: PropertyMatch; mark?: { criteriaId: string; byPair: MarkMap; canWrite: boolean } }) {
  const st = mark?.byPair.get(`${mark.criteriaId}:${m.propertyId}`);
  return (
    <li className="rounded-xl border border-border bg-surface p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <Link href={`/admin/ilanlar/${m.propertyId}`} className="min-w-0 font-semibold hover:underline">
          <span className="block truncate">{m.title}</span>
        </Link>
        <span className="numeric text-[13.5px] font-semibold">{m.price === null ? 'Fiyat yok' : money(m.price, m.currency)}</span>
      </div>
      <p className="mt-0.5 text-[12.5px] text-muted-foreground">
        {m.referenceNo}
        {m.roomsLabel ? ` · ${m.roomsLabel}` : ''}
        {m.m2 !== null ? ` · ${formatNumber(m.m2)} m² ${m.m2Basis === 'net' ? 'net' : 'brüt'}` : ''}
        {m.preferredTotal > 0 ? ` · tercih edilen ${m.preferredTotal} özellikten ${m.preferredHit}'i var` : ''}
        {m.kind === 'near' && m.budgetGap !== null ? ` · bütçenin ${money(Math.abs(m.budgetGap), m.currency)} ${m.budgetGap > 0 ? 'üstünde' : 'altında'}` : ''}
      </p>
      <CheckList checks={m.checks} m2Basis={m.m2Basis} />
      {mark && m.kind === 'exact' && (mark.canWrite || (st && st.status !== 'new')) && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {st && st.status !== 'new' && (
            <Badge variant={st.status === 'forwarded' ? 'info' : 'neutral'} title={st.status === 'forwarded' ? 'Danışman beyanı: müşteriye iletildi' : undefined}>
              {MARK_LABEL[st.status]}
              {st.status === 'forwarded' && <span className="sr-only"> (danışman beyanı)</span>}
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
  const exact = result?.items.filter((m) => m.kind === 'exact') ?? [];
  const near = result?.items.filter((m) => m.kind === 'near') ?? [];
  return (
    <section aria-label={`${title}: uygun ilanlar`} className="space-y-2">
      <h3 className="text-[14px] font-semibold">
        {title} <Badge variant={exact.length ? 'success' : 'neutral'}>{formatNumber(result?.exactCount ?? 0)} uygun ilan</Badge>
      </h3>
      {exact.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Bu kritere uyan yayında ilan yok.</p>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2">
          {exact.map((m) => (
            <PropertyRow key={m.propertyId} m={m} mark={marks} />
          ))}
        </ul>
      )}
      {near.length > 0 && (
        <details className="rounded-xl border border-dashed border-border p-3">
          <summary className="cursor-pointer text-[13px] font-semibold">Bütçeye yakın ({formatNumber(near.length)}) — bütçenin %10 dışında</summary>
          <p className="mt-1 text-[12.5px] text-muted-foreground">
            Diğer bütün koşullar uygun; yalnız fiyat bütçe aralığının biraz dışında. Uygun ilan sayısına katılmaz.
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
  const exact = result.items.filter((m) => m.kind === 'exact');
  const near = result.items.filter((m) => m.kind === 'near');
  const row = (m: CriteriaMatch) => (
    <li key={m.criteriaId} className="rounded-xl border border-border bg-surface p-3">
      <Link href={`/admin/musteriler/${m.customerId}?sekme=kriterler`} className="font-semibold hover:underline">
        {m.customerName}
      </Link>
      <p className="mt-0.5 text-[12.5px] text-muted-foreground">
        {m.preferredTotal > 0 ? `Tercih edilen ${m.preferredTotal} özellikten ${m.preferredHit}'i var` : 'Tercih edilen özellik belirtilmemiş'}
        {m.kind === 'near' && m.budgetGap !== null ? ` · bütçenin ${m.budgetGap > 0 ? 'üstünde' : 'altında'}` : ''}
      </p>
      <CheckList checks={m.checks} m2Basis={m.m2Basis} />
    </li>
  );
  return (
    <div className="space-y-3">
      {exact.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Bu ilana uyan etkin müşteri kriteri yok (yalnız görme yetkiniz olan müşteriler sayılır).</p>
      ) : (
        <ul className="grid gap-2 md:grid-cols-2">{exact.map(row)}</ul>
      )}
      {near.length > 0 && (
        <details className="rounded-xl border border-dashed border-border p-3">
          <summary className="cursor-pointer text-[13px] font-semibold">Bütçeye yakın ({formatNumber(near.length)})</summary>
          <ul className="mt-2 grid gap-2 md:grid-cols-2">{near.map(row)}</ul>
        </details>
      )}
    </div>
  );
}
