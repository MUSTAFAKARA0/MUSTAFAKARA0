'use client';

import { useT } from '#i18n';
import type { T } from '@/i18n/cekirdek';
import { KARAYS_FORMLARI } from '@/i18n/tr/konsol/karays-formlari';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { runMonitoringTest } from '@/app/actions/platform-monitoring';
import type { MonitoringTestResult } from '@/modules/monitoring/report';

const LABEL: Record<MonitoringTestResult['target'], string> = { sentry: 'Sentry', webhook: 'Webhook (Slack/Discord)' };
const STATUS = (t: T<typeof KARAYS_FORMLARI.tr>): Record<MonitoringTestResult['status'], string> => ({ ok: t('izleme.ok'), not_configured: t('izleme.not_configured'), failed: t('izleme.failed') });

/** P1-D: hata bildirimi testi (Platform › KARAYS ayarları) */
export function MonitoringTest() {
  const t = useT(KARAYS_FORMLARI);
  const [pending, setPending] = useState(false);
  const [results, setResults] = useState<MonitoringTestResult[] | null>(null);
  return (
    <section aria-labelledby="izleme-testi" className="mt-8 rounded-2xl border border-border bg-surface p-5">
      <h2 id="izleme-testi" className="text-[15px] font-bold">{t('izlemeBaslik')}</h2>
      <p className="mt-1 text-[13.5px] text-muted-foreground">
        {t('izlemeAciklama')}
      </p>
      <Button
        className="mt-4"
        variant="outline"
        loading={pending}
        onClick={async () => {
          setPending(true);
          const res = await runMonitoringTest();
          setPending(false);
          if (!res.ok) return void toast.error(res.error);
          setResults(res.data);
          toast.success(t('izlemeGonderildi'));
        }}
      >
        {t('izlemeGonder')}
      </Button>
      {results && (
        <ul className="mt-4 space-y-1 text-[13.5px]" aria-live="polite">
          {results.map((r) => (
            <li key={r.target}>
              <strong>{LABEL[r.target]}:</strong> {STATUS(t)[r.status]}
              {r.detail ? ` (${r.detail})` : ''}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
