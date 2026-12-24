import { getT } from '#i18n';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { GOREV_MODULLERI } from '@/i18n/panel-moduller';
import { BUGUN } from '@/i18n/tr/panel/bugun';
import { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import Link from '@/components/common/intent-link';
import {
  AlarmClock,
  ArrowRight,
  CalendarClock,
  CalendarDays,
  Flag,
  Hourglass,
  Inbox,
  LayoutDashboard,
  ListChecks,
  PhoneCall,
  Sparkles,
  Users,
} from 'lucide-react';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, Panel } from '@/components/panel/ui';
import { Reveal } from '@/components/motion/reveal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { NewTaskButton } from '@/components/admin/crm/new-task-button';
import { TaskList, type TaskListPermissions } from '@/components/admin/crm/task-list';
import { getFormat } from '@/hooks/use-format';
import { cn } from '@/lib/utils';
import { APPOINTMENT_STATUS_TONES } from '@/modules/crm/constants';
import { getTodayData, type Section, type TodayLead } from '@/modules/crm/today';
import { getMatchNewCount } from '@/modules/crm/match-events';
import { localDate } from '@/modules/crm/tasks-schema';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePageContext } from '@/platform/auth/session';
import type { Enums } from '@/types/supabase';

export const generateMetadata = panelBasligi(BUGUN, 'baslik');

function greeting(now: Date): 'selam.gece' | 'selam.sabah' | 'selam.gun' | 'selam.aksam' {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', hourCycle: 'h23' }).format(now));
  if (h < 6) return 'selam.gece';
  if (h < 12) return 'selam.sabah';
  if (h < 18) return 'selam.gun';
  return 'selam.aksam';
}

/**
 * P2-C1 · Bugün: ofisin günlük çalışma merkezi. Girişten sonra varsayılan ekran (açık "next" bağlantısı korunur).
 * Her bölüm kendi yetki ve paket koşuluyla görünür; bir bölüm yüklenemezse yalnız o bölüm uyarı verir.
 */
/**
 * Özet kartları esnek satırlarda: her kart en az ~9,5rem, satırdaki boşluğu eşit paylaşır. Kart sayısı ve genişlik ne
 * olursa olsun son satırda boş hücre kalmaz (telefonda 2, tablette 3, geniş ekranda sığdığı kadar yan yana).
 */
const SUMMARY_ITEM = 'min-w-[9.5rem] flex-1 basis-[calc(50%-0.375rem)] sm:basis-[calc(33.333%-0.5rem)] lg:basis-0';

export default async function TodayPage() {
  const ctx = await requirePageContext('/admin/bugun');
  const t = getT(BUGUN);
  const { formatRelativeDate, formatTime, formatWeekday } = getFormat();
  const randevuDurumu: Record<string, string> = etiketHaritasi(CRM, 'randevuDurumu', getT(CRM));
  const [d, matchNew] = await Promise.all([getTodayData(ctx), getMatchNewCount(ctx)]);
  const now = new Date();
  const perms: TaskListPermissions = {
    write: d.access.write,
    close: d.access.close,
    actor: d.access.actor,
    members: d.access.members,
    currentUserId: ctx.user.id,
  };
  const firstName = (ctx.profile.fullName || '').split(' ')[0];
  const overdueN = d.tasks.overdue.length;
  const todayN = d.tasks.today.length;
  const pct = d.tasks.planned > 0 ? (d.tasks.doneToday / d.tasks.planned) * 100 : 0;
  const nothing =
    d.access.read && overdueN + todayN === 0 && (d.appointments?.total ?? 0) === 0 && (d.newLeads?.total ?? 0) === 0 && (d.followUps?.total ?? 0) === 0;

  const summary = [
    d.access.read && { key: 'gecikmis', label: t('ozet.geciken'), value: overdueN, icon: AlarmClock, tone: overdueN ? 'danger' : 'muted' },
    d.access.read && { key: 'gorevler', label: t('ozet.bugunku'), value: todayN, icon: ListChecks, tone: todayN ? 'warning' : 'muted' },
    d.appointments && {
      key: 'randevular',
      label: t('ozet.randevu'),
      value: d.appointments.total,
      icon: CalendarDays,
      tone: d.appointments.total ? 'info' : 'muted',
    },
    d.newLeads && { key: 'talepler', label: t('ozet.talep'), value: d.newLeads.total, icon: Inbox, tone: d.newLeads.total ? 'primary' : 'muted' },
    d.followUps && { key: 'takip', label: t('ozet.takip'), value: d.followUps.total, icon: PhoneCall, tone: d.followUps.total ? 'warning' : 'muted' },
    // P3-2 · Yeni eşleşmeler (yalnız Match paketi ve kurulu şema; danışman yalnız görebildiği müşterilerinkini sayar)
    matchNew !== null && {
      key: 'eslesmeler',
      label: t('ozet.eslesme'),
      value: matchNew,
      icon: Sparkles,
      tone: matchNew ? 'primary' : 'muted',
      href: '/admin/eslesmeler',
    },
  ].filter(Boolean) as { key: string; label: string; value: number; icon: typeof AlarmClock; tone: string; href?: string }[];

  return (
    <PanelSozluk moduller={GOREV_MODULLERI}>
      <AdminPageHeader
        overlap={summary.length > 0}
        title={firstName ? t('selamAdli', { selam: t(greeting(now)), ad: firstName }) : t(greeting(now))}
        description={
          <>
            <span className="font-medium text-foreground/80 capitalize">{formatWeekday(now)}</span>
            {' · '}
            {d.access.read
              ? overdueN
                ? t('gecikenVar', { n: overdueN })
                : todayN
                  ? t('bugunVar', { n: todayN })
                  : t('bugunYok')
              : t('gunOzeti')}
          </>
        }
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/admin">
                <LayoutDashboard aria-hidden /> {t('genelBakis')}
              </Link>
            </Button>
            <NewTaskButton perms={perms} size="sm" />
          </>
        }
      />

      {summary.length > 0 && (
        <nav aria-label={t('ozetEtiketi')} className="pn-overlap">
          {/* Özet kartları başlık şeridine biner; açılışta bir kez sırayla yerine oturur (GSAP, ton ui) */}
          <Reveal as="ul" each when="mount" className="flex flex-wrap gap-3">
            {summary.map((s) => (
              <li key={s.key} className={SUMMARY_ITEM}>
                <a
                  href={s.href ?? `#${s.key}`}
                  className={cn(
                    'pn-card pn-kpi group flex h-full min-h-[4.75rem] flex-row items-center gap-3 rounded-2xl border border-border bg-surface px-4 py-3.5 shadow-[var(--shadow-1)]',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'inline-flex size-10 shrink-0 items-center justify-center rounded-xl',
                      s.tone === 'danger' && 'bg-danger-soft text-danger',
                      s.tone === 'warning' && 'bg-warning-soft text-warning',
                      s.tone === 'info' && 'bg-info-soft text-info',
                      s.tone === 'primary' && 'bg-primary-soft text-primary-ink',
                      s.tone === 'muted' && 'bg-surface-muted text-muted-foreground',
                    )}
                  >
                    <s.icon className="size-5" />
                  </span>
                  <span className="min-w-0">
                    <span className="pn-k-value block">{s.value}</span>
                    <span className="mt-1 block text-[0.8125rem] leading-tight text-muted-foreground">{s.label}</span>
                  </span>
                </a>
              </li>
            ))}
          </Reveal>
        </nav>
      )}

      {nothing && (
        <div className="mb-6 flex items-center gap-3 rounded-2xl border border-success/25 bg-success-soft/60 px-5 py-4">
          <Sparkles aria-hidden className="size-5 shrink-0 text-success" />
          <p className="text-[14px] font-medium">{t('isYok')}</p>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6" data-today-sections>
          {d.access.read ? (
            <Panel
              id="gorevler"
              title={t('gorevlerim')}
              description={d.tasks.planned > 0 ? t('tamamlanan', { biten: d.tasks.doneToday, toplam: d.tasks.planned }) : t('gorevlerAciklama')}
              actions={
                <Button asChild variant="ghost" size="sm">
                  <Link href="/admin/gorevler?sorumlu=ben">
                    {getT(PANEL_ORTAK)('tumu')} <ArrowRight aria-hidden />
                  </Link>
                </Button>
              }
            >
              {d.tasks.planned > 0 && (
                <Progress
                  value={pct}
                  label={t('ilerleme', { biten: d.tasks.doneToday, toplam: d.tasks.planned })}
                  tone={pct >= 100 ? 'success' : 'primary'}
                  className="mb-4"
                />
              )}
              {!d.tasks.ok ? (
                <SectionError />
              ) : (
                <>
                  {overdueN > 0 && (
                    <div id="gecikmis" className="scroll-mt-24">
                      <h3 className="mb-1 flex items-center gap-2 text-[13px] font-bold tracking-wide text-danger uppercase">
                        <AlarmClock aria-hidden className="size-4" /> {t('geciken', { adet: overdueN })}
                      </h3>
                      <TaskList tasks={d.tasks.overdue} perms={perms} nowIso={now.toISOString()} ariaLabel={t('gecikenGorevler')} />
                    </div>
                  )}
                  <div className={cn(overdueN > 0 && 'mt-4 border-t border-border pt-4')}>
                    <h3 className="mb-1 flex items-center gap-2 text-[13px] font-bold tracking-wide text-muted-foreground uppercase">
                      <CalendarClock aria-hidden className="size-4" /> {t('bugunSayi', { adet: todayN })}
                    </h3>
                    <TaskList
                      tasks={d.tasks.today}
                      perms={perms}
                      nowIso={now.toISOString()}
                      ariaLabel={t('bugunkuGorevler')}
                      emptyText={t('bugunBos')}
                    />
                  </div>
                  {d.tasks.priority.length > 0 && (
                    <div className="mt-4 border-t border-border pt-4">
                      <h3 className="mb-1 flex items-center gap-2 text-[13px] font-bold tracking-wide text-muted-foreground uppercase">
                        <Flag aria-hidden className="size-4" /> {t('oncelikli')}
                      </h3>
                      <TaskList tasks={d.tasks.priority} perms={perms} nowIso={now.toISOString()} ariaLabel={t('oncelikliGorevler')} />
                    </div>
                  )}
                </>
              )}
            </Panel>
          ) : (
            ctx.can('leads.read') && (
              <Panel id="gorevler" variant="quiet">
                <div className="flex items-start gap-3">
                  <ListChecks aria-hidden className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                  <div>
                    <p className="text-[14px] font-semibold">{t('paketBaslik')}</p>
                    <p className="mt-0.5 text-[13px] text-muted-foreground">
                      {t('paketAciklama')}
                    </p>
                  </div>
                </div>
              </Panel>
            )
          )}

          {d.newLeads && (
            <Panel
              id="talepler"
              title={t('yeniTalepler')}
              description={d.seesAll ? t('taleplerHepsi') : t('taleplerHavuz')}
              actions={
                <Button asChild variant="ghost" size="sm">
                  <Link href="/admin/talepler?durum=new">
                    {getT(PANEL_ORTAK)('tumu')} <ArrowRight aria-hidden />
                  </Link>
                </Button>
              }
            >
              <LeadRows section={d.newLeads} empty={t('talepYok')} meta={(l) => formatRelativeDate(l.createdAt, now)} unassigned />
            </Panel>
          )}
        </div>

        <div className="min-w-0 space-y-6" data-today-sections>
          {d.appointments && (
            <Panel id="randevular" title={t('yaklasanRandevular')} description={t('randevuAciklama')}>
              {!d.appointments.ok ? (
                <SectionError />
              ) : d.appointments.items.length === 0 ? (
                <Empty text={t('randevuYok')} />
              ) : (
                <ul className="divide-y divide-border" aria-label={t('yaklasanRandevular')}>
                  {d.appointments.items.map((a) => {
                    const isToday = localDate(a.scheduledAt) === d.today;
                    return (
                      <li key={a.id} className="flex items-start gap-3 py-3">
                        <span
                          className={cn(
                            'inline-flex w-14 shrink-0 flex-col items-center rounded-xl px-1 py-1.5 text-center',
                            isToday ? 'bg-primary-soft text-primary-ink' : 'bg-surface-muted text-foreground/80',
                          )}
                        >
                          <span className="text-[15px] leading-none font-bold tabular-nums">{formatTime(a.scheduledAt)}</span>
                          <span className="mt-1 text-[11px] leading-none">{isToday ? t('baslik') : formatWeekday(a.scheduledAt).split(' ')[0]}</span>
                        </span>
                        <div className="min-w-0 flex-1">
                          {a.customerId && a.customerName ? (
                            <Link href={`/admin/musteriler/${a.customerId}`} className="block truncate text-[14px] font-semibold hover:underline">
                              {a.customerName}
                            </Link>
                          ) : (
                            <p className="text-[14px] font-semibold text-muted-foreground">{t('musteri')}</p>
                          )}
                          {a.propertyId && a.propertyLabel && (
                            <Link
                              href={`/admin/ilanlar/${a.propertyId}`}
                              className="block truncate text-[12.5px] text-muted-foreground hover:text-foreground hover:underline"
                            >
                              {a.propertyLabel}
                            </Link>
                          )}
                        </div>
                        <Badge variant={APPOINTMENT_STATUS_TONES[a.status as Enums<'appointment_status'>] ?? 'neutral'}>
                          {randevuDurumu[a.status] ?? a.status}
                        </Badge>
                      </li>
                    );
                  })}
                </ul>
              )}
              <Link
                href="/admin/randevular"
                className="mt-2 inline-flex min-h-9 items-center gap-1 text-[13px] font-semibold text-primary-ink hover:underline pointer-coarse:min-h-11"
              >
                {t('tumRandevular')} <ArrowRight aria-hidden className="size-4" />
              </Link>
            </Panel>
          )}

          {d.followUps && (
            <Panel id="takip" title={t('takibiGelenler')} description={t('takipAciklama')}>
              <LeadRows
                section={d.followUps}
                empty={t('takipYok')}
                meta={(l) => (l.followUpAt ? t('takip', { tarih: formatRelativeDate(l.followUpAt, now) }) : '')}
              />
            </Panel>
          )}

          {d.stale && d.stale.ok && d.stale.items.length > 0 && (
            <Panel id="bekleyen" title={t('bekleyenIsler')} description={t('bekleyenAciklama')}>
              <LeadRows
                section={d.stale}
                empty=""
                meta={(l) => (l.stageChangedAt ? t('ayniAsamada', { n: Math.floor((now.getTime() - new Date(l.stageChangedAt).getTime()) / 86_400_000) }) : '')}
                icon={<Hourglass aria-hidden className="size-4 text-warning" />}
              />
            </Panel>
          )}

          {d.team && d.team.length > 0 && (
            <Panel id="ekip" title={t('ekipDurumu')} description={t('ekipAciklama')}>
              <ul className="divide-y divide-border" aria-label={t('ekipDurumu')}>
                {d.team.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 py-2.5">
                    <Users aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    <Link href={`/admin/gorevler?sorumlu=${m.id}`} className="min-w-0 flex-1 truncate text-[14px] font-medium hover:underline">
                      {m.name}
                    </Link>
                    {m.overdue > 0 && <Badge variant="danger">{t('ekipGeciken', { n: m.overdue })}</Badge>}
                    {m.today > 0 && <Badge variant="warning">{t('ekipBugun', { n: m.today })}</Badge>}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </PanelSozluk>
  );
}

function SectionError() {
  return (
    <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[13.5px] text-danger">
      {getT(BUGUN)('bolumHatasi')}
    </p>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="py-5 text-center text-[13.5px] text-muted-foreground">{text}</p>;
}

function LeadRows({
  section,
  empty,
  meta,
  unassigned,
  icon,
}: {
  section: Section<TodayLead>;
  empty: string;
  meta: (l: TodayLead) => string;
  unassigned?: boolean;
  icon?: React.ReactNode;
}) {
  const t = getT(BUGUN);
  const amac: Record<string, string> = etiketHaritasi(CRM, 'talepAmaci', getT(CRM));
  if (!section.ok) return <SectionError />;
  if (section.items.length === 0) return <Empty text={empty} />;
  return (
    <>
      <ul className="divide-y divide-border">
        {section.items.map((l) => (
          <li key={l.id} className="flex items-center gap-3 py-2.5">
            {icon}
            <div className="min-w-0 flex-1">
              <Link href={`/admin/talepler/${l.id}`} className="block truncate text-[14px] font-semibold hover:underline">
                {l.customerName ?? t('talep')}
              </Link>
              <p className="truncate text-[12.5px] text-muted-foreground">
                {l.intent ? `${amac[l.intent] ?? l.intent} · ` : ''}
                {meta(l)}
              </p>
            </div>
            {unassigned && !l.assignedTo && <Badge variant="outline">{t('atanmamis')}</Badge>}
          </li>
        ))}
      </ul>
      {section.total > section.items.length && <p className="mt-2 text-[12.5px] text-muted-foreground">{t('talepDaha', { n: section.total - section.items.length })}</p>}
    </>
  );
}
