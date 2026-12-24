import type { T } from '@/i18n/cekirdek';
import { ANALITIK } from '@/i18n/tr/panel/analitik';
import { toCsv } from '@/modules/export/csv';
import { canExportTeam, getTeamAnalytics, resolvePeriod, type AgentRow, type Ratio } from '@/modules/crm/analytics';
import { getMembers } from '@/modules/crm/admin-queries';
import { logSecurityEvent } from '@/platform/audit';
import { panelT } from '@/platform/auth/panel-dili';
import { getOrgContext } from '@/platform/auth/session';
import { getRequestFingerprint } from '@/lib/request';

export const runtime = 'nodejs';

/**
 * P2-E · Ekip analitiği CSV. Yalnız TOPLAM sayılar (müşteri adı, telefon, not, kimlik YOK); danışman adları kişisel veri
 * olduğundan yalnız Kurumsal paket + sahip / yönetici + `data.export` ile verilir ve her indirme denetim kaydına yazılır.
 * Sayılar ekranla aynı veritabanı fonksiyonundan ve aynı referans zamanından (asof) gelir; küçük örneklem kuralı fonksiyon
 * çıktısındadır (oran boş hücre olur, "yetersiz veri").
 */
const oran = (r: Ratio | null | undefined, t: T<typeof ANALITIK.tr>) => {
  if (!r || r.rate === null) return t('yetersizVeriKisa');
  const sayi = (r.rate * 100).toFixed(1);
  return t.locale === 'tr' ? sayi.replace('.', ',') : sayi;
};

export async function GET(request: Request) {
  // Yalnız aynı kökenden (ya da adres çubuğundan) gelen indirme; alt alan adı / başka site tetiklemesi reddedilir
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') return new Response('Forbidden', { status: 403 });
  const ctx = await getOrgContext();
  if (!ctx) return new Response('Unauthorized', { status: 401 });
  if (!canExportTeam(ctx)) {
    await logSecurityEvent({
      orgId: ctx.org.id,
      action: 'auth.forbidden',
      actorId: ctx.user.id,
      metadata: { permission: 'data.export', entity: 'ekip_analitigi' },
    });
    return new Response('Forbidden', { status: 403 });
  }
  const t = await panelT(ANALITIK);
  const rate = (r: Ratio | null | undefined) => oran(r, t);
  const url = new URL(request.url);
  // Ekrandaki referans zamanı: yalnız son 24 saat içindeyse kabul edilir (aksi halde şimdi)
  const now = Date.now();
  const asofParam = Date.parse(url.searchParams.get('asof') ?? '');
  const asOf = new Date(Number.isFinite(asofParam) && asofParam <= now + 60_000 && asofParam >= now - 86_400_000 ? asofParam : now);
  const { period, error: periodError } = resolvePeriod({ bas: url.searchParams.get('bas') ?? undefined, bit: url.searchParams.get('bit') ?? undefined }, asOf, t);
  if (periodError) return new Response(periodError, { status: 400 });

  const [res, members] = await Promise.all([getTeamAnalytics(ctx, period, asOf), getMembers(ctx)]);
  if (res.error) return new Response(res.error === 'failed' ? t('csv.basarisiz') : 'Forbidden', { status: res.error === 'failed' ? 500 : 403 });
  const names = new Map(members.map((m) => [m.id, m.name]));
  const row = (label: string, r: AgentRow) => ({
    name: label,
    leads: r.leads,
    unanswered: r.unanswered_open,
    response_median_h: r.response_hours?.median ?? (r.response_hours ? t('yetersizVeriKisa') : ''),
    response_n: r.response_hours?.n ?? '',
    appt_rate: rate(r.appointment),
    appt: `${r.appointment.num}/${r.appointment.den}`,
    won: r.won_current,
    lost: r.lost_current,
    won_at_close: r.won_at_close ?? '',
    task_rate: r.tasks ? rate(r.tasks.on_time) : '',
    task: r.tasks ? `${r.tasks.on_time.num}/${r.tasks.on_time.den}` : '',
  });
  const rows = [
    ...res.data.rows.filter((r) => r.user_id).map((r) => row((names.get(r.user_id!) ?? t('ekip.eskiUye')) + (r.active ? '' : ` ${t('csv.pasif')}`), r)),
    ...res.data.rows.filter((r) => !r.user_id).map((r) => row(t('csv.atanmamis'), r)),
    {
      name: t('ekip.ofisToplami'),
      leads: res.data.office.cohort.leads,
      unanswered: res.data.office.cohort.unanswered_open,
      response_median_h: res.data.office.cohort.response_hours.median ?? t('yetersizVeriKisa'),
      response_n: res.data.office.cohort.response_hours.n,
      appt_rate: rate(res.data.office.cohort.appointment),
      appt: `${res.data.office.cohort.appointment.num}/${res.data.office.cohort.appointment.den}`,
      won: res.data.office.closing.won,
      lost: res.data.office.closing.lost,
      won_at_close: '',
      task_rate: '',
      task: '',
    },
  ];
  const columns = [
    { key: 'name', label: t('ekip.danisman') },
    { key: 'leads', label: t('csv.talep') },
    { key: 'unanswered', label: t('csv.yanitlanmamis') },
    { key: 'response_median_h', label: t('csv.ilkYanit') },
    { key: 'response_n', label: t('csv.ilkYanitN') },
    { key: 'appt_rate', label: t('csv.donusum') },
    { key: 'appt', label: t('csv.randevu') },
    { key: 'won', label: t('csv.kazanilan') },
    { key: 'lost', label: t('csv.kaybedilen') },
    { key: 'won_at_close', label: t('csv.kapanista') },
    { key: 'task_rate', label: t('csv.gorevZamaninda') },
    { key: 'task', label: t('csv.gorev') },
  ];
  const { ipHash } = await getRequestFingerprint();
  await logSecurityEvent({
    orgId: ctx.org.id,
    action: 'data.exported',
    actorId: ctx.user.id,
    targetType: 'ekip_analitigi',
    targetLabel: `${period.from} – ${period.to} (CSV)`,
    metadata: { entity: 'ekip_analitigi', format: 'csv', rows: rows.length, from: period.from, to: period.to },
    ipHash,
  });
  const header = [t('csv.donem', { bas: period.from, bit: period.to }), t('csv.referans', { zaman: asOf.toISOString() }), t('csv.payda')];
  const body = toCsv(columns, rows);
  // Üç bilgi satırı başta (BOM korunur)
  const csv = `${body.slice(0, 1)}${header.map((h) => `"${h.replace(/"/g, '""')}"`).join('\r\n')}\r\n${body.slice(1)}`;
  return new Response(csv, {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename="${ctx.org.slug}-ekip-analitigi-${period.from}-${period.to}.csv"`,
      'X-Content-Type-Options': 'nosniff',
      'Content-Type': 'text/csv; charset=utf-8',
    },
  });
}
