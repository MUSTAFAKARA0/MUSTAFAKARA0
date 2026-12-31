'use client';

import { useState } from 'react';
import { reachServer } from '@/components/common/reach-server';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { runMonitoringTest } from '@/app/actions/platform-monitoring';
import type { MonitoringTestResult } from '@/modules/monitoring/report';

const LABEL: Record<MonitoringTestResult['target'], string> = { sentry: 'Sentry', webhook: 'Webhook (Slack/Discord)' };
const STATUS: Record<MonitoringTestResult['status'], string> = { ok: 'ulaştı', not_configured: 'tanımlı değil', failed: 'ulaşmadı' };

/** P1-D: hata bildirimi testi (Platform › KARAYS ayarları) */
export function MonitoringTest() {
  const [pending, setPending] = useState(false);
  const [results, setResults] = useState<MonitoringTestResult[] | null>(null);
  return (
    <section aria-labelledby="izleme-testi" className="mt-8 rounded-2xl border border-border bg-surface p-5">
      <h2 id="izleme-testi" className="text-[15px] font-bold">Hata bildirimi testi</h2>
      <p className="mt-1 text-[13.5px] text-muted-foreground">
        Sentry&apos;ye (ve tanımlıysa webhook&apos;a) gerçek olmayan bir test olayı gönderir. Sonra Sentry › Issues&apos;da
        &quot;KaraysMonitoringTest&quot; görünmelidir. Kişisel veri gönderilmez.
      </p>
      <Button
        className="mt-4"
        variant="outline"
        loading={pending}
        onClick={async () => {
          setPending(true);
          const res = await reachServer(() => runMonitoringTest());
          setPending(false);
          if (!res.ok) return void toast.error(res.error);
          setResults(res.data);
          toast.success('Test gönderildi.');
        }}
      >
        Test hata bildirimi gönder
      </Button>
      {results && (
        <ul className="mt-4 space-y-1 text-[13.5px]" aria-live="polite">
          {results.map((r) => (
            <li key={r.target}>
              <strong>{LABEL[r.target]}:</strong> {STATUS[r.status]}
              {r.detail ? ` (${r.detail})` : ''}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
