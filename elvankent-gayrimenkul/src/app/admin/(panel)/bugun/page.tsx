import type { Metadata } from 'next';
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
import { AdminPageHeader, Panel } from '@/components/panel/ui';
import { Reveal } from '@/components/motion/reveal';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { NewTaskButton } from '@/components/admin/crm/new-task-button';
import { TaskList, type TaskListPermissions } from '@/components/admin/crm/task-list';
import { formatRelativeDate, formatTime, formatWeekday } from '@/lib/format';
import { cn } from '@/lib/utils';
import { APPOINTMENT_STATUS_LABELS, APPOINTMENT_STATUS_TONES, LEAD_INTENT_LABELS } from '@/modules/crm/constants';
import { getTodayData, type Section, type TodayLead } from '@/modules/crm/today';
import { getMatchNewCount } from '@/modules/crm/match-events';
import { localDate } from '@/modules/crm/tasks-schema';
import { requirePageContext } from '@/platform/auth/session';
import type { Enums } from '@/types/supabase';

export const metadata: Metadata = { title: 'Bugün' };

function greeting(now: Date): string {
  const h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Istanbul', hour: '2-digit', hourCycle: 'h23' }).format(now));
  if (h < 6) return 'İyi geceler';
  if (h < 12) return 'Günaydın';
  if (h < 18) return 'İyi günler';
  return 'İyi akşamlar';
}

/**
 * P2-C1 · Bugün: ofisin günlük çalışma merkezi. Girişten sonra varsayılan ekran (açık "next" bağlantısı korunur).
 * Her bölüm kendi yetki ve paket koşuluyla görünür; bir bölüm yüklenemezse yalnız o bölüm uyarı verir.
 */
/**
 * Özet kartı ızgarası: sütun sayısı kart sayısına göre; son satırda boş hücre kalmaz. `last`: son kartın genişliği
 * (telefonda 2 sütun; 5 kartta 640–1023 px'te 3 sütunlu ızgarada son kart 2 sütun, lg'de 5 sütun → 1).
 */
const SUMMARY_GRID: Record<number, { grid: string; last: string }> = {
  0: { grid: '', last: '' },
  1: { grid: '', last: 'col-span-2' },
  2: { grid: 'sm:grid-cols-2', last: '' },
  3: { grid: 'sm:grid-cols-3', last: 'max-sm:col-span-2' },
  4: { grid: 'sm:grid-cols-2 lg:grid-cols-4', last: '' },
  5: { grid: 'sm:grid-cols-3 lg:grid-cols-5', last: 'col-span-2 lg:col-span-1' },
  6: { grid: 'sm:grid-cols-3 xl:grid-cols-6', last: '' },
};

export default async function TodayPage() {
  const ctx = await requirePageContext('/admin/bugun');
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
    d.access.read && { key: 'gecikmis', label: 'Geciken görev', value: overdueN, icon: AlarmClock, tone: overdueN ? 'danger' : 'muted' },
    d.access.read && { key: 'gorevler', label: 'Bugünkü görev', value: todayN, icon: ListChecks, tone: todayN ? 'warning' : 'muted' },
    d.appointments && {
      key: 'randevular',
      label: 'Yaklaşan randevu',
      value: d.appointments.total,
      icon: CalendarDays,
      tone: d.appointments.total ? 'info' : 'muted',
    },
    d.newLeads && { key: 'talepler', label: 'Yeni talep', value: d.newLeads.total, icon: Inbox, tone: d.newLeads.total ? 'primary' : 'muted' },
    d.followUps && { key: 'takip', label: 'Takibi gelen', value: d.followUps.total, icon: PhoneCall, tone: d.followUps.total ? 'warning' : 'muted' },
    // P3-2 · Yeni eşleşmeler (yalnız Match paketi ve kurulu şema; danışman yalnız görebildiği müşterilerinkini sayar)
    matchNew !== null && {
      key: 'eslesmeler',
      label: 'Yeni eşleşme',
      value: matchNew,
      icon: Sparkles,
      tone: matchNew ? 'primary' : 'muted',
      href: '/admin/eslesmeler',
    },
  ].filter(Boolean) as { key: string; label: string; value: number; icon: typeof AlarmClock; tone: string; href?: string }[];

  return (
    <>
      <AdminPageHeader
        overlap={summary.length > 0}
        title={firstName ? `${greeting(now)}, ${firstName}` : greeting(now)}
        description={
          <>
            <span className="font-medium text-foreground/80 capitalize">{formatWeekday(now)}</span>
            {' · '}
            {d.access.read
              ? overdueN
                ? `${overdueN} geciken görevin var; önce onları bitir.`
                : todayN
                  ? `Bugün ${todayN} görevin var.`
                  : 'Bugün için bekleyen görevin yok.'
              : 'Günün talepleri, randevuları ve takipleri.'}
          </>
        }
        actions={
          <>
            <Button asChild variant="outline" size="sm">
              <Link href="/admin">
                <LayoutDashboard aria-hidden /> Genel bakış
              </Link>
            </Button>
            <NewTaskButton perms={perms} size="sm" />
          </>
        }
      />

      {summary.length > 0 && (
        <nav aria-label="Bugünün özeti" className="pn-overlap">
          {/* Özet kartları başlık şeridine biner; açılışta bir kez sırayla yerine oturur (GSAP, ton ui) */}
          <Reveal as="ul" each when="mount" pre className={cn('grid grid-cols-2 gap-3', SUMMARY_GRID[Math.min(summary.length, 6)].grid)}>
            {summary.map((s, i) => (
              // Son kart son satırdaki boşluğu doldurur (SUMMARY_GRID)
              <li key={s.key} className={cn(i === summary.length - 1 && SUMMARY_GRID[Math.min(summary.length, 6)].last)}>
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
          <p className="text-[14px] font-medium">Bugün için bekleyen iş yok. Yeni bir görev ekleyebilir ya da talepleri gözden geçirebilirsin.</p>
        </div>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-6" data-today-sections>
          {d.access.read ? (
            <Panel
              id="gorevler"
              title="Görevlerim"
              description={d.tasks.planned > 0 ? `Bugün ${d.tasks.doneToday} / ${d.tasks.planned} tamamlandı` : 'Geciken ve bugün son günü olan işler'}
              actions={
                <Button asChild variant="ghost" size="sm">
                  <Link href="/admin/gorevler?sorumlu=ben">
                    Tümü <ArrowRight aria-hidden />
                  </Link>
                </Button>
              }
            >
              {d.tasks.planned > 0 && (
                <Progress
                  value={pct}
                  label={`Bugünkü ilerleme: ${d.tasks.doneToday} / ${d.tasks.planned} görev tamamlandı`}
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
                        <AlarmClock aria-hidden className="size-4" /> Geciken ({overdueN})
                      </h3>
                      <TaskList tasks={d.tasks.overdue} perms={perms} nowIso={now.toISOString()} ariaLabel="Geciken görevler" />
                    </div>
                  )}
                  <div className={cn(overdueN > 0 && 'mt-4 border-t border-border pt-4')}>
                    <h3 className="mb-1 flex items-center gap-2 text-[13px] font-bold tracking-wide text-muted-foreground uppercase">
                      <CalendarClock aria-hidden className="size-4" /> Bugün ({todayN})
                    </h3>
                    <TaskList
                      tasks={d.tasks.today}
                      perms={perms}
                      nowIso={now.toISOString()}
                      ariaLabel="Bugünkü görevler"
                      emptyText="Bugün son günü olan görev yok."
                    />
                  </div>
                  {d.tasks.priority.length > 0 && (
                    <div className="mt-4 border-t border-border pt-4">
                      <h3 className="mb-1 flex items-center gap-2 text-[13px] font-bold tracking-wide text-muted-foreground uppercase">
                        <Flag aria-hidden className="size-4" /> Öncelikli (ileri tarihli)
                      </h3>
                      <TaskList tasks={d.tasks.priority} perms={perms} nowIso={now.toISOString()} ariaLabel="Öncelikli görevler" />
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
                    <p className="text-[14px] font-semibold">Görev ve hatırlatma</p>
                    <p className="mt-0.5 text-[13px] text-muted-foreground">
                      Görev atama, son tarih takibi ve hatırlatmalar Profesyonel ve Kurumsal paketlerde. Bu ekranda talepler, randevular ve takipler görünmeye
                      devam eder.
                    </p>
                  </div>
                </div>
              </Panel>
            )
          )}

          {d.newLeads && (
            <Panel
              id="talepler"
              title="Yeni talepler"
              description={d.seesAll ? 'Henüz ilgilenilmemiş talepler' : 'Ortak havuzdaki ve size atanan yeni talepler'}
              actions={
                <Button asChild variant="ghost" size="sm">
                  <Link href="/admin/talepler?durum=new">
                    Tümü <ArrowRight aria-hidden />
                  </Link>
                </Button>
              }
            >
              <LeadRows section={d.newLeads} empty="Yeni talep yok." meta={(l) => formatRelativeDate(l.createdAt, now)} unassigned />
            </Panel>
          )}
        </div>

        <div className="min-w-0 space-y-6" data-today-sections>
          {d.appointments && (
            <Panel id="randevular" title="Yaklaşan randevular" description="Bugün ve sonraki iki gün">
              {!d.appointments.ok ? (
                <SectionError />
              ) : d.appointments.items.length === 0 ? (
                <Empty text="Yaklaşan randevu yok." />
              ) : (
                <ul className="divide-y divide-border" aria-label="Yaklaşan randevular">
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
                          <span className="mt-1 text-[11px] leading-none">{isToday ? 'Bugün' : formatWeekday(a.scheduledAt).split(' ')[0]}</span>
                        </span>
                        <div className="min-w-0 flex-1">
                          {a.customerId && a.customerName ? (
                            <Link href={`/admin/musteriler/${a.customerId}`} className="block truncate text-[14px] font-semibold hover:underline">
                              {a.customerName}
                            </Link>
                          ) : (
                            <p className="text-[14px] font-semibold text-muted-foreground">Müşteri</p>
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
                          {APPOINTMENT_STATUS_LABELS[a.status as Enums<'appointment_status'>] ?? a.status}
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
                Tüm randevular <ArrowRight aria-hidden className="size-4" />
              </Link>
            </Panel>
          )}

          {d.followUps && (
            <Panel id="takip" title="Takibi gelenler" description="Takip tarihi bugün ya da geçmiş açık talepler">
              <LeadRows
                section={d.followUps}
                empty="Takibi gelen talep yok."
                meta={(l) => (l.followUpAt ? `Takip: ${formatRelativeDate(l.followUpAt, now)}` : '')}
              />
            </Panel>
          )}

          {d.stale && d.stale.ok && d.stale.items.length > 0 && (
            <Panel id="bekleyen" title="Bekleyen satış işleri" description="14 günden uzun süredir aynı aşamada">
              <LeadRows
                section={d.stale}
                empty=""
                meta={(l) => (l.stageChangedAt ? `${Math.floor((now.getTime() - new Date(l.stageChangedAt).getTime()) / 86_400_000)} gündür aynı aşamada` : '')}
                icon={<Hourglass aria-hidden className="size-4 text-warning" />}
              />
            </Panel>
          )}

          {d.team && d.team.length > 0 && (
            <Panel id="ekip" title="Ekip durumu" description="Danışman başına geciken ve bugünkü görevler">
              <ul className="divide-y divide-border" aria-label="Ekip durumu">
                {d.team.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 py-2.5">
                    <Users aria-hidden className="size-4 shrink-0 text-muted-foreground" />
                    <Link href={`/admin/gorevler?sorumlu=${m.id}`} className="min-w-0 flex-1 truncate text-[14px] font-medium hover:underline">
                      {m.name}
                    </Link>
                    {m.overdue > 0 && <Badge variant="danger">{m.overdue} geciken</Badge>}
                    {m.today > 0 && <Badge variant="warning">{m.today} bugün</Badge>}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
        </div>
      </div>
    </>
  );
}

function SectionError() {
  return (
    <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[13.5px] text-danger">
      Bu bölüm şu anda yüklenemedi. Sayfayı yenileyin; sorun sürerse diğer bölümler çalışmaya devam eder.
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
                {l.customerName ?? 'Talep'}
              </Link>
              <p className="truncate text-[12.5px] text-muted-foreground">
                {l.intent ? `${LEAD_INTENT_LABELS[l.intent as Enums<'lead_intent'>] ?? l.intent} · ` : ''}
                {meta(l)}
              </p>
            </div>
            {unassigned && !l.assignedTo && <Badge variant="outline">Atanmamış</Badge>}
          </li>
        ))}
      </ul>
      {section.total > section.items.length && <p className="mt-2 text-[12.5px] text-muted-foreground">+{section.total - section.items.length} talep daha</p>}
    </>
  );
}
