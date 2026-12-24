'use server';

import { KONSOL_ISLEM } from '@/i18n/tr/konsol/konsol-islem';
import { runAction, ActionError, type ActionResult } from '@/platform/actions';
import { requireSuperAdmin } from '@/platform/auth/session';
import { logSecurityEvent } from '@/platform/audit';
import { sendMonitoringTest, type MonitoringTestResult } from '@/modules/monitoring/report';

/** Aynı sunucu örneğinde dakikada en çok bir test (yanlışlıkla art arda basma) */
let lastRun = 0;

/** P1-D: Sentry / webhook hata bildirimini canlıda doğrular (yalnız süper admin; sahte olay) */
export async function runMonitoringTest(): Promise<ActionResult<MonitoringTestResult[]>> {
  return runAction(async () => {
    const session = await requireSuperAdmin();
    if (Date.now() - lastRun < 60_000) throw new ActionError((_, cevir) => cevir(KONSOL_ISLEM)('izlemeSik'));
    lastRun = Date.now();
    const results = await sendMonitoringTest();
    await logSecurityEvent({ orgId: null, action: 'monitoring.test', actorId: session.user.id, metadata: { results: results.map((r) => `${r.target}:${r.status}`) } });
    return results;
  });
}
