import { getT } from '#i18n';
import Link from '@/components/common/intent-link';
import { CalendarDays } from 'lucide-react';
import { AppointmentActions } from '@/components/admin/crm/appointment-actions';
import { NewAppointmentDialog } from '@/components/admin/crm/lead-controls';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, EmptyPanel } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { getFormat } from '@/hooks/use-format';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { RANDEVU_MODULLERI } from '@/i18n/panel-moduller';
import { RANDEVULAR } from '@/i18n/tr/panel/randevular';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import { cn, firstParam } from '@/lib/utils';
import { getMembers, getPickerOptions, listAppointments } from '@/modules/crm/admin-queries';
import { getCrmMode } from '@/modules/crm/customers';
import { APPOINTMENT_STATUS_TONES } from '@/modules/crm/constants';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePagePermission } from '@/platform/auth/session';

export const generateMetadata = panelBasligi(RANDEVULAR, 'baslik');

const VIEWS = ['upcoming', 'past', 'cancelled'] as const;

const dayKey = new Intl.DateTimeFormat('tr-TR', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' });

export default async function AppointmentsPage({ searchParams }: PageProps<'/admin/randevular'>) {
  const ctx = await requirePagePermission('appointments.read');
  const t = getT(RANDEVULAR);
  const { formatDate, formatPhoneDisplay, formatTime, formatWeekday } = getFormat();
  const durumlar = etiketHaritasi(CRM, 'randevuDurumu', getT(CRM));
  if (!ctx.hasFeature('crm.appointments')) {
    return (
      <>
        <AdminPageHeader title={t('baslik')} />
        <EmptyPanel icon={CalendarDays} title={t('paketDisi')} description={t('paketDisiAciklama')} />
      </>
    );
  }
  const requested = firstParam((await searchParams).gorunum);
  const view = VIEWS.find((v) => v === requested) ?? 'upcoming';
  const canManage = ctx.can('appointments.manage');
  const [rows, members, crmMode, picker] = await Promise.all([
    listAppointments(ctx, view),
    getMembers(ctx),
    getCrmMode(ctx),
    canManage ? getPickerOptions(ctx) : Promise.resolve({ customers: [], properties: [] }),
  ]);
  const memberName = new Map(members.map((m) => [m.id, m.name]));
  // P2-A: atama yetkisi yoksa ('own'/'own_pool' danışmanı) yeni kayıt yalnız kendisine atanabilir
  const assignable = crmMode.canAssign ? members : members.filter((m) => m.id === ctx.user.id);
  const groups = new Map<string, typeof rows>();
  for (const r of rows) {
    const key = dayKey.format(new Date(r.scheduledAt));
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }

  return (
    <PanelSozluk moduller={RANDEVU_MODULLERI}>
      <AdminPageHeader
        title={t('baslik')}
        breadcrumbs={[{ label: t('ofisPaneli'), href: '/admin' }, { label: t('baslik') }]}
        description={t('aciklama')}
        actions={canManage && <NewAppointmentDialog customers={picker.customers} properties={picker.properties} members={assignable} triggerLabel={t('yeni')} triggerVariant="primary" />}
      />
      <nav aria-label={t('gorunum')} className="tab-strip scrollbar-none mb-5 flex gap-1 overflow-x-auto">
        {VIEWS.map((v) => (
          <Link
            key={v}
            href={v === 'upcoming' ? '/admin/randevular' : `/admin/randevular?gorunum=${v}`}
            aria-current={v === view ? 'page' : undefined}
            className={cn(
              'inline-flex min-h-11 shrink-0 items-center rounded-xl px-3.5 py-2 text-[13.5px] font-semibold transition sm:min-h-10',
              v === view ? 'bg-surface-inverse text-white' : 'text-muted-foreground hover:bg-surface hover:text-foreground',
            )}
          >
            {t(`gorunum.${v}`)}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-border bg-surface">
          <EmptyPanel icon={CalendarDays} title={view === 'upcoming' ? t('yaklasanYok') : t('kayitYok')} description={t('bosAciklama')} />
        </div>
      ) : (
        <div className="space-y-6">
          {[...groups.entries()].map(([key, items]) => (
            <section key={key} aria-label={formatDate(items[0].scheduledAt)} className="rounded-2xl border border-border bg-surface shadow-[var(--shadow-1)]">
              <h2 className="border-b border-border px-5 py-3 text-[14px] font-bold sm:px-6">
                {formatDate(items[0].scheduledAt)} <span className="font-medium text-muted-foreground">· {formatWeekday(items[0].scheduledAt)}</span>
              </h2>
              <ul className="divide-y divide-border">
                {items.map((a) => (
                  <li key={a.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:gap-5 sm:px-6">
                    <span className="numeric w-24 shrink-0 text-[17px] font-bold">
                      {formatTime(a.scheduledAt)}
                      <span className="block text-[12px] font-medium text-muted-foreground">{t('dakika', { n: a.durationMinutes })}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        {a.customer ? (
                          <Link href={`/admin/musteriler/${a.customer.id}`} className="text-[15px] font-semibold hover:underline">
                            {a.customer.name}
                          </Link>
                        ) : (
                          <span className="text-[15px] font-semibold">{t('musteri')}</span>
                        )}
                        <Badge variant={APPOINTMENT_STATUS_TONES[a.status]}>{durumlar[a.status]}</Badge>
                      </span>
                      <span className="numeric mt-0.5 block text-[13px] text-muted-foreground">
                        {[a.customer?.phone ? formatPhoneDisplay(a.customer.phone) : null, a.property ? `${a.property.referenceNo} · ${a.property.title}` : t('genelGorusme'), a.assignedTo ? t('sorumlu', { ad: memberName.get(a.assignedTo) ?? '—' }) : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      {a.note && <span className="mt-1 block text-[13.5px] text-foreground/80">{a.note}</span>}
                      {a.leadId && (
                        <Link href={`/admin/talepler/${a.leadId}`} className="mt-1 inline-block text-[12.5px] font-semibold text-primary-ink hover:underline">
                          {t('talebiAc')}
                        </Link>
                      )}
                    </span>
                    {canManage && <AppointmentActions id={a.id} status={a.status} />}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </PanelSozluk>
  );
}
