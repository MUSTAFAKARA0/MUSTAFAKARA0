import { getT } from '#i18n';
import { KONSOL_ODEMELER } from '@/i18n/tr/konsol/odemeler';
import Link from '@/components/common/intent-link';
import { Receipt } from 'lucide-react';
import { EmptyPanel, TableWrap, Td, Th, Tr } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { getFormat } from '@/hooks/use-format';
import { type Locale } from '@/i18n/cekirdek';
import { ABONELIK_SAYFASI } from '@/i18n/tr/panel/abonelik-sayfasi';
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
}

const money = (amount: number | null, currency: string | null, locale: Locale) =>
  amount === null ? '—' : new Intl.NumberFormat(locale === 'tr' ? 'tr-TR' : 'en-GB', { style: 'currency', currency: currency && ['TRY', 'USD', 'EUR'].includes(currency) ? currency : 'TRY' }).format(amount);
const shortId = (id: string) => (id.length > 18 ? `${id.slice(0, 18)}…` : id);

export function PaymentEventsTable({ rows, orgNames, empty }: { rows: PaymentEventRow[]; orgNames?: Map<string, string>; empty: string }) {
  const t = getT(KONSOL_ODEMELER);
  const olayT = getT(ABONELIK_SAYFASI);
  const { formatDate, formatDateTime } = getFormat();
  if (rows.length === 0) return <EmptyPanel icon={Receipt} title={t('olayYok')} description={empty} />;
  return (
    <TableWrap caption={t('olaylar')} cards>
      <thead>
        <tr>
          <Th>{t('olayZamani')}</Th>
          {orgNames && <Th>{t('ofis')}</Th>}
          <Th>{t('saglayici')}</Th>
          <Th>{t('tur')}</Th>
          <Th>{t('tutar')}</Th>
          <Th>{t('donemSonu')}</Th>
          <Th>{t('sonuc')}</Th>
          <Th>{t('olayKimligi')}</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const l = eventLabel(r, olayT);
          return (
            <Tr key={r.id} data-payment-event={r.kind ?? r.status} data-provider={r.provider}>
              <Td label={t('olayZamani')}>
                <span className="numeric">{formatDateTime(r.occurred_at ?? r.created_at)}</span>
              </Td>
              {orgNames && (
                <Td label={t('ofis')}>
                  <Link href={`/platform/organizasyonlar/${r.organization_id}`} className="font-semibold hover:underline">
                    {orgNames.get(r.organization_id) ?? t('ofis')}
                  </Link>
                </Td>
              )}
              <Td label={t('saglayici')}>{isManualExtension(r) ? t('elleUzatma') : providerLabel(r.provider, t)}</Td>
              <Td label={t('tur')}>
                <Badge variant={l.tone}>{l.label}</Badge>
              </Td>
              <Td label={t('tutar')}>
                <span className="numeric">{money(r.amount, r.currency, t.locale)}</span>
              </Td>
              <Td label={t('donemSonu')}>
                <span className="numeric">{r.period_end ? formatDate(r.period_end) : '—'}</span>
              </Td>
              <Td label={t('sonuc')}>{r.applied ? <Badge variant="success">{t('uygulandi')}</Badge> : <Badge variant="neutral">{t('yalnizKayit')}</Badge>}</Td>
              <Td label={t('olayKimligi')}>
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
  const t = getT(KONSOL_ODEMELER);
  const olayT = getT(ABONELIK_SAYFASI);
  const { formatDateTime } = getFormat();
  if (rows.length === 0) return <EmptyPanel icon={Receipt} title={t('eslesmeyenYok')} description={t('eslesmeyenYokAciklama')} />;
  return (
    <TableWrap caption={t('eslesmeyenOlaylar')} cards>
      <thead>
        <tr>
          <Th>{t('sonGelis')}</Th>
          <Th>{t('saglayici')}</Th>
          <Th>{t('tur')}</Th>
          <Th>{t('deneme')}</Th>
          <Th>{t('referansOzeti')}</Th>
          <Th>{t('durum')}</Th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => {
          const l = eventLabel({ kind: r.kind, status: '', provider: r.provider, provider_event_id: '' }, olayT);
          return (
            <Tr key={r.id} data-unmatched-event>
              <Td label={t('sonGelis')}>
                <span className="numeric">{formatDateTime(r.last_seen_at)}</span>
              </Td>
              <Td label={t('saglayici')}>{providerLabel(r.provider, t)}</Td>
              <Td label={t('tur')}>
                <Badge variant={l.tone}>{l.label}</Badge>
              </Td>
              <Td label={t('deneme')}>
                <span className="numeric">{r.attempts}</span>
              </Td>
              <Td label={t('referansOzeti')}>
                <code className="text-[12px]">{r.subscription_ref_sha256.slice(0, 12)}…</code>
              </Td>
              <Td label={t('durum')}>{r.resolved_at ? <Badge variant="success">{t('cozuldu')}</Badge> : <Badge variant="warning">{t('bekliyor')}</Badge>}</Td>
            </Tr>
          );
        })}
      </tbody>
    </TableWrap>
  );
}

/** Ödeme modu: seçili sürücü, yapılandırma (yalnız anahtar ADI), çevrimiçi ödeme kilidi (salt gösterim; açma düğmesi yok). */
export function PaymentModeCard({ mode, lastProviderEventAt }: { mode: PaymentModeSummary; lastProviderEventAt: string | null }) {
  const t = getT(KONSOL_ODEMELER);
  const { formatDateTime } = getFormat();
  return (
    <div className="space-y-3 text-[13.5px]" data-testid="payment-mode" data-online={mode.online ? 'open' : 'closed'}>
      <dl className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="font-semibold">{t('cevrimiciOdeme')}</dt>
          <dd>{mode.online ? <Badge variant="warning">{t('acik')}</Badge> : <Badge variant="neutral">{t('kapali')}</Badge>}</dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="font-semibold">{t('seciliSurucu')}</dt>
          <dd data-driver={mode.driver}>
            {providerLabel(mode.driver, t)}
            {mode.requested && mode.requested !== mode.driver && <span className="text-muted-foreground"> {t('istenen', { ad: mode.requested })}</span>}
          </dd>
          <dd className="w-full text-[12.5px] text-muted-foreground">{mode.reason}</dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="font-semibold">{t('yapilandirma')}</dt>
          <dd data-configured={mode.configured}>
            {mode.configured ? <Badge variant="success">{t('tamam')}</Badge> : <Badge variant="danger">{t('eksik', { liste: mode.missing.join(', ') })}</Badge>}
          </dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="font-semibold">{t('ortam')}</dt>
          <dd>{mode.env === 'live' ? t('canli') : mode.env === 'sandbox' ? t('sandbox') : t('tanimsiz')}</dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="font-semibold">accept_online_payments</dt>
          <dd data-flag={mode.flag === null ? 'unknown' : String(mode.flag)}>{mode.flag === null ? t('okunamadi') : mode.flag ? 'true' : 'false'}</dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="font-semibold">{t('sonSaglayiciOlayi')}</dt>
          <dd className="numeric">{lastProviderEventAt ? formatDateTime(lastProviderEventAt) : '—'}</dd>
        </div>
      </dl>
      <p className="border-t border-border pt-3 text-[12.5px] text-muted-foreground">
        {t('kilitAciklama')}
      </p>
    </div>
  );
}
