import Link from '@/components/common/intent-link';
import { Receipt } from 'lucide-react';
import { EmptyPanel, TableWrap, Td, Th, Tr } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { formatDate, formatDateTime } from '@/lib/format';
import { eventLabel, isManualExtension, providerLabel, type PaymentModeSummary } from '@/modules/billing/payment-admin';

/**
 * P6-2 · Konsol ödeme bileşenleri (süper yönetici; salt gösterim). Kişisel veri yoktur: olay kimliği kısaltılır, eşleşmeyen
 * olayda yalnız referansın SHA-256 özetinin başı gösterilir. Çevrimiçi ödeme kilidi burada DEĞİŞTİRİLEMEZ.
 */

export interface PaymentEventRow {
  id: string;
  organization_id: string;
  provider: string;
  provider_event_id: string;
  status: string;
  kind: string | null;
  occurred_at: string | null;
  created_at: string;
  period_end: string | null;
  amount: number | null;
  currency: string | null;
  applied: boolean;
  extension_type?: string | null;
  paid_on?: string | null;
  /** Uzatmaya eklenmiş düzeltme sayısı; türü ve tutarı geçerli (son) değerdir */
  corrections?: number;
  /** Geçerli iadelerin toplamı */
  refunded?: number;
}

const money = (amount: number | null, currency: string | null) =>
  amount === null ? '—' : new Intl.NumberFormat('tr-TR', { style: 'currency', currency: currency && ['TRY', 'USD', 'EUR'].includes(currency) ? currency : 'TRY' }).format(amount);
const shortId = (id: string) => (id.length > 18 ? `${id.slice(0, 18)}…` : id);

export function PaymentEventsTable({ rows, orgNames, empty }: { rows: PaymentEventRow[]; orgNames?: Map<string, string>; empty: string }) {
  if (rows.length === 0) return <EmptyPanel icon={Receipt} title="Ödeme olayı yok" description={empty} />;
  return (
    <TableWrap caption="Ödeme olayları" cards>
      <thead>
        <tr>
          <Th>Olay zamanı</Th>
          {orgNames && <Th>Kurum</Th>}
          <Th>Sağlayıcı</Th>
          <Th>Tür</Th>
          <Th>Tutar</Th>
          <Th>Dönem sonu</Th>
          <Th>Sonuç</Th>
          <Th>Olay kimliği</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const l = eventLabel(r);
          return (
            <Tr key={r.id} data-payment-event={r.kind ?? r.status} data-provider={r.provider}>
              <Td label="Olay zamanı">
                <span className="numeric">{formatDateTime(r.occurred_at ?? r.created_at)}</span>
              </Td>
              {orgNames && (
                <Td label="Kurum">
                  <Link href={`/platform/organizasyonlar/${r.organization_id}`} className="font-semibold hover:underline">
                    {orgNames.get(r.organization_id) ?? 'Kurum'}
                  </Link>
                </Td>
              )}
              <Td label="Sağlayıcı">{isManualExtension(r) ? 'Elle uzatma' : providerLabel(r.provider)}</Td>
              <Td label="Tür">
                <Badge variant={l.tone}>{l.label}</Badge>
              </Td>
              <Td label="Tutar">
                <span className="numeric">{money(r.amount, r.currency)}</span>
                {r.paid_on && <span className="block text-[12.5px] text-muted-foreground">Ödeme tarihi: {formatDate(r.paid_on)}</span>}
                {!!r.refunded && <span className="block text-[12.5px] text-muted-foreground">İade edilen: {money(r.refunded, r.currency)}</span>}
                {!!r.corrections && <span className="block text-[12.5px] text-muted-foreground">Düzeltildi</span>}
              </Td>
              <Td label="Dönem sonu">
                <span className="numeric">{r.period_end ? formatDate(r.period_end) : '—'}</span>
              </Td>
              <Td label="Sonuç">{r.applied ? <Badge variant="success">Uygulandı</Badge> : <Badge variant="neutral">Yalnız kayıt</Badge>}</Td>
              <Td label="Olay kimliği">
                <code className="text-[12px]" title={r.provider_event_id}>
                  {shortId(r.provider_event_id)}
                </code>
              </Td>
            </Tr>
          );
        })}
      </tbody>
    </TableWrap>
  );
}

export interface UnmatchedRow {
  id: string;
  provider: string;
  kind: string;
  occurred_at: string;
  subscription_ref_sha256: string;
  attempts: number;
  first_seen_at: string;
  last_seen_at: string;
  resolved_at: string | null;
}

export function UnmatchedEventsTable({ rows }: { rows: UnmatchedRow[] }) {
  if (rows.length === 0) return <EmptyPanel icon={Receipt} title="Eşleşmeyen olay yok" description="Bizde karşılığı olmayan sağlayıcı referansıyla gelen olaylar burada görünür." />;
  return (
    <TableWrap caption="Eşleşmeyen ödeme olayları" cards>
      <thead>
        <tr>
          <Th>Son geliş</Th>
          <Th>Sağlayıcı</Th>
          <Th>Tür</Th>
          <Th>Deneme</Th>
          <Th>Referans özeti</Th>
          <Th>Durum</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const l = eventLabel({ kind: r.kind, status: '', provider: r.provider, provider_event_id: '' });
          return (
            <Tr key={r.id} data-unmatched-event>
              <Td label="Son geliş">
                <span className="numeric">{formatDateTime(r.last_seen_at)}</span>
              </Td>
              <Td label="Sağlayıcı">{providerLabel(r.provider)}</Td>
              <Td label="Tür">
                <Badge variant={l.tone}>{l.label}</Badge>
              </Td>
              <Td label="Deneme">
                <span className="numeric">{r.attempts}</span>
              </Td>
              <Td label="Referans özeti">
                <code className="text-[12px]">{r.subscription_ref_sha256.slice(0, 12)}…</code>
              </Td>
              <Td label="Durum">{r.resolved_at ? <Badge variant="success">Çözüldü</Badge> : <Badge variant="warning">Bekliyor</Badge>}</Td>
            </Tr>
          );
        })}
      </tbody>
    </TableWrap>
  );
}

/** Ödeme modu: seçili sürücü, yapılandırma (yalnız anahtar ADI), çevrimiçi ödeme kilidi (salt gösterim; açma düğmesi yok). */
export function PaymentModeCard({ mode, lastProviderEventAt }: { mode: PaymentModeSummary; lastProviderEventAt: string | null }) {
  return (
    <div className="space-y-3 text-[13.5px]" data-testid="payment-mode" data-online={mode.online ? 'open' : 'closed'}>
      <dl className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="font-semibold">Çevrimiçi ödeme</dt>
          <dd>{mode.online ? <Badge variant="warning">Açık</Badge> : <Badge variant="neutral">Kapalı</Badge>}</dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="font-semibold">Seçili sürücü</dt>
          <dd data-driver={mode.driver}>
            {providerLabel(mode.driver)}
            {mode.requested && mode.requested !== mode.driver && <span className="text-muted-foreground"> (istenen: {mode.requested})</span>}
          </dd>
          <dd className="w-full text-[12.5px] text-muted-foreground">{mode.reason}</dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="font-semibold">Yapılandırma</dt>
          <dd data-configured={mode.configured}>
            {mode.configured ? <Badge variant="success">Tamam</Badge> : <Badge variant="danger">Eksik: {mode.missing.join(', ')}</Badge>}
          </dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="font-semibold">Ortam</dt>
          <dd>{mode.env === 'live' ? 'Canlı' : mode.env === 'sandbox' ? 'Sandbox' : 'Tanımsız'}</dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="font-semibold">accept_online_payments</dt>
          <dd data-flag={mode.flag === null ? 'unknown' : String(mode.flag)}>{mode.flag === null ? 'Okunamadı (kapalı sayılır)' : mode.flag ? 'true' : 'false'}</dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="font-semibold">Son sağlayıcı olayı</dt>
          <dd className="numeric">{lastProviderEventAt ? formatDateTime(lastProviderEventAt) : '—'}</dd>
        </div>
      </dl>
      <p className="border-t border-border pt-3 text-[12.5px] text-muted-foreground">
        Kilit bu ekrandan değiştirilmez. Çevrimiçi ödeme yalnız gerçek sürücü yapılandırılmış ve kilit açıkken etkin olur; açma, sahibin ayrı yazılı onayıyla devir belgesindeki adımla yapılır.
      </p>
    </div>
  );
}
