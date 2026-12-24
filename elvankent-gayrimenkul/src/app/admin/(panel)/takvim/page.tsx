import { getT } from '#i18n';
import Link from '@/components/common/intent-link';
import { AlertTriangle, CalendarDays, CalendarRange, ChevronLeft, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, EmptyPanel, Panel } from '@/components/panel/ui';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form-controls';
import { CalendarEventButton, type CalendarPerms } from '@/components/admin/crm/calendar-event';
import { getFormat } from '@/hooks/use-format';
import { TAKVIM_MODULLERI } from '@/i18n/panel-moduller';
import { TAKVIM } from '@/i18n/tr/panel/takvim';
import { cn } from '@/lib/utils';
import { loadCalendar } from '@/modules/crm/calendar';
import {
  CALENDAR_VIEWS,
  calendarRange,
  groupByDay,
  parseCalendarParams,
  type CalendarEvent,
  type CalendarParams,
} from '@/modules/crm/calendar-schema';
import { getCrmMode } from '@/modules/crm/customers';
import { canWriteTasks, orgCanWrite, taskActorFor } from '@/modules/crm/tasks';
import { localDate } from '@/modules/crm/tasks-schema';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePageContext } from '@/platform/auth/session';

export const generateMetadata = panelBasligi(TAKVIM, 'baslik');

/** Yerel günün öğle vakti: biçim işlevleri (Europe/Istanbul) aynı günü yazar */
const asDate = (d: string) => new Date(`${d}T12:00:00Z`);

/**
 * P2-C2 · Takvim: randevu ve görevler tek görünümde (gün / hafta / ay / liste). Süzgeçler ve tarih adres çubuğundadır
 * (paylaşılabilir, geri tuşu çalışır). Sürükle-bırak YOK: "Zamanı değiştir" penceresi. Gelişmiş takvim Profesyonel ve
 * Kurumsal'da (crm.calendar_advanced); Başlangıç'ta mevcut Randevular sayfası aynen sürer.
 */
export default async function CalendarPage({ searchParams }: PageProps<'/admin/takvim'>) {
  const ctx = await requirePageContext('/admin/takvim');
  const t = getT(TAKVIM);
  const { formatDayMonth, formatLongDay, formatMonthYear } = getFormat();
  const canSee = ctx.can('appointments.read') || ctx.can('leads.read');
  if (!canSee || !ctx.hasFeature('crm.calendar_advanced')) {
    return (
      <>
        <AdminPageHeader title={t('baslik')} />
        <Panel>
          <EmptyPanel
            icon={CalendarRange}
            title={canSee ? t('paketDisi') : t('yetkiYok')}
            description={
              canSee
                ? t('paketDisiAciklama')
                : t('yetkiYokAciklama')
            }
            action={
              ctx.can('appointments.read') ? (
                <Button asChild variant="outline">
                  <Link href="/admin/randevular">{t('randevularaGit')}</Link>
                </Button>
              ) : undefined
            }
          />
        </Panel>
      </>
    );
  }

  const p = parseCalendarParams(await searchParams);
  const range = calendarRange(p.view, p.day);
  const [data, mode, canWrite] = await Promise.all([loadCalendar(ctx, p, range), getCrmMode(ctx), orgCanWrite(ctx)]);
  const perms: CalendarPerms = {
    rescheduleTasks: ctx.can('leads.update') && canWriteTasks(ctx),
    taskActor: data.tasksAvailable ? taskActorFor(ctx, mode.scope, canWrite) : null,
    rescheduleAppointments: ctx.can('appointments.manage') && ctx.canUseFeature('crm.appointments'),
  };
  const today = localDate(new Date());
  const href = (patch: Partial<CalendarParams>) => {
    const q = { ...p, ...patch };
    const s = new URLSearchParams({ gorunum: q.view, tarih: q.day });
    if (q.kind !== 'hepsi') s.set('tur', q.kind);
    if (q.state !== 'aktif') s.set('durum', q.state);
    if (q.assignee) s.set('danisman', q.assignee);
    return `/admin/takvim?${s.toString()}`;
  };
  const byDay = groupByDay(data.events);
  const conflicts = data.events.filter((e) => e.conflict).length;
  const title =
    p.view === 'ay'
      ? formatMonthYear(asDate(p.day))
      : p.view === 'gun'
        ? formatLongDay(asDate(p.day))
        : `${formatDayMonth(asDate(range.from))} – ${formatDayMonth(asDate(range.days[range.days.length - 1]))}`;

  return (
    <PanelSozluk moduller={TAKVIM_MODULLERI}>
      <AdminPageHeader title={t('baslik')} description={t('aciklama')} />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <nav aria-label={t('gezinme')} className="flex flex-wrap items-center gap-2">
          <Button asChild variant="outline" size="icon" className="pointer-coarse:size-11">
            <Link href={href({ day: range.prev })} aria-label={t('onceki')}>
              <ChevronLeft />
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="pointer-coarse:min-h-11">
            <Link href={href({ day: today })}>{t('bugun')}</Link>
          </Button>
          <Button asChild variant="outline" size="icon" className="pointer-coarse:size-11">
            <Link href={href({ day: range.next })} aria-label={t('sonraki')}>
              <ChevronRight />
            </Link>
          </Button>
          <h2 className="ml-1 text-[17px] font-bold capitalize">{title}</h2>
        </nav>
        <nav aria-label={t('gorunum')} className="inline-flex w-full rounded-xl border border-border bg-surface p-1 sm:w-auto">
          {CALENDAR_VIEWS.map((v) => (
            <Link
              key={v}
              aria-current={p.view === v ? 'page' : undefined}
              href={href({ view: v })}
              className={cn(
                'inline-flex min-h-9 flex-1 items-center justify-center rounded-lg px-3 text-[13px] font-semibold transition pointer-coarse:min-h-11 sm:flex-none',
                p.view === v ? 'bg-primary text-primary-fg shadow-sm' : 'text-foreground/80 hover:bg-surface-muted',
              )}
            >
              {t(`gorunum.${v}`)}
            </Link>
          ))}
        </nav>
      </div>

      <form method="get" role="search" aria-label={t('suzgecler')} className="mb-5 rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-1)]">
        <input type="hidden" name="gorunum" value={p.view} />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,1fr))_auto]">
          <label className="block">
            <span className="mb-1 block text-[12.5px] font-medium text-muted-foreground">{t('tarih')}</span>
            <Input type="date" name="tarih" defaultValue={p.day} />
          </label>
          <FilterSelect
            name="tur"
            label={t('tur')}
            value={p.kind}
            options={[
              ['hepsi', t('tur.hepsi')],
              ['randevu', t('tur.randevu')],
              ...(data.tasksAvailable ? ([['gorev', t('tur.gorev')]] as [string, string][]) : []),
            ]}
          />
          <FilterSelect
            name="durum"
            label={t('durum')}
            value={p.state}
            options={[
              ['aktif', t('durum.aktif')],
              ['tamamlanan', t('durum.tamamlanan')],
              ['iptal', t('durum.iptal')],
              ['hepsi', t('durum.hepsi')],
            ]}
          />
          <FilterSelect
            name="danisman"
            label={t('danisman')}
            value={p.assignee ?? ''}
            options={[['', t('herkes')], ['ben', t('yalnizBen')], ...data.members.map((m) => [m.id, m.name] as [string, string])]}
          />
          <div className="flex items-end">
            <Button type="submit" className="w-full lg:w-auto">
              <SlidersHorizontal aria-hidden /> {t('uygula')}
            </Button>
          </div>
        </div>
      </form>

      {data.error && (
        <p role="alert" className="mb-4 rounded-xl bg-danger-soft px-4 py-3 text-[13.5px] text-danger">
          {t('yuklenemedi')}
        </p>
      )}
      {conflicts > 0 && (
        <p role="note" className="mb-4 flex items-center gap-2 rounded-xl bg-warning-soft px-4 py-3 text-[13.5px] text-warning">
          <AlertTriangle aria-hidden className="size-4 shrink-0" /> {t('cakismaNotu', { n: conflicts })}
        </p>
      )}
      {data.truncated && <p className="mb-4 text-[13px] text-muted-foreground">{t('ilk500')}</p>}

      <Legend tasks={data.tasksAvailable} />

      {p.view === 'ay' ? (
        <MonthView days={range.days} month={p.day.slice(0, 7)} today={today} byDay={byDay} perms={perms} dayHref={(d) => href({ view: 'gun', day: d })} />
      ) : p.view === 'hafta' ? (
        <WeekView days={range.days} today={today} byDay={byDay} perms={perms} dayHref={(d) => href({ view: 'gun', day: d })} />
      ) : (
        <AgendaView days={range.days} today={today} byDay={byDay} perms={perms} single={p.view === 'gun'} />
      )}
    </PanelSozluk>
  );
}

function Legend({ tasks }: { tasks: boolean }) {
  const t = getT(TAKVIM);
  return (
    <ul aria-label={t('gosterim')} className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-muted-foreground">
      <li className="flex items-center gap-1.5">
        <span aria-hidden className="size-3 rounded border border-primary/30 bg-primary-soft" /> {t('randevu')}
      </li>
      {tasks && (
        <li className="flex items-center gap-1.5">
          <span aria-hidden className="size-3 rounded border border-border-strong bg-surface" /> {t('gorev')}
        </li>
      )}
      <li className="flex items-center gap-1.5">
        <span aria-hidden className="size-3 rounded border border-danger/60 bg-danger-soft" /> {t('gecikmis')}
      </li>
      <li className="flex items-center gap-1.5">
        <AlertTriangle aria-hidden className="size-3.5 text-warning" /> {t('cakisma')}
      </li>
    </ul>
  );
}

type ViewProps = { days: string[]; today: string; byDay: Map<string, CalendarEvent[]>; perms: CalendarPerms };

function MonthView({ days, month, today, byDay, perms, dayHref }: ViewProps & { month: string; dayHref: (d: string) => string }) {
  const t = getT(TAKVIM);
  const { formatLongDay, formatWeekdayName } = getFormat();
  return (
    <>
      {/* Masaüstü / tablet: ay ızgarası */}
      <div className="hidden overflow-hidden rounded-2xl border border-border bg-surface md:block">
        <div className="grid grid-cols-7 border-b border-border bg-surface-muted/60 text-center text-[12px] font-semibold text-muted-foreground" aria-hidden>
          {days.slice(0, 7).map((d) => (
            <div key={d} className="py-2">
              {formatWeekdayName(asDate(d))}
            </div>
          ))}
        </div>
        <ol className="grid grid-cols-7" aria-label={t('ayGorunumu')}>
          {days.map((d) => {
            const list = byDay.get(d) ?? [];
            const outside = d.slice(0, 7) !== month;
            return (
              <li key={d} className={cn('min-h-32 border-r border-b border-border p-1.5 [&:nth-child(7n)]:border-r-0', outside && 'bg-surface-muted/40')}>
                <Link
                  href={dayHref(d)}
                  aria-label={t('gunKayitlari', { gun: formatLongDay(asDate(d)), n: list.length })}
                  aria-current={d === today ? 'date' : undefined}
                  className={cn(
                    'mb-1 inline-flex size-7 items-center justify-center rounded-full text-[12.5px] font-semibold hover:bg-surface-muted',
                    outside && 'text-muted-foreground',
                    d === today && 'bg-primary text-primary-fg hover:bg-primary',
                  )}
                >
                  {Number(d.slice(8))}
                </Link>
                <div className="space-y-1">
                  {list.slice(0, 3).map((e) => (
                    <CalendarEventButton key={`${e.kind}-${e.id}`} event={e} perms={perms} compact />
                  ))}
                  {list.length > 3 && (
                    <Link href={dayHref(d)} className="block px-1 text-[12px] font-semibold text-primary-ink hover:underline">
                      {t('daha', { n: list.length - 3 })}
                    </Link>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </div>
      {/* Telefon: yalnız kaydı olan günler, liste */}
      <div className="md:hidden">
        <AgendaView days={days.filter((d) => d.slice(0, 7) === month)} today={today} byDay={byDay} perms={perms} hideEmpty />
      </div>
    </>
  );
}

function WeekView({ days, today, byDay, perms, dayHref }: ViewProps & { dayHref: (d: string) => string }) {
  const { formatDayMonth, formatWeekdayName } = getFormat();
  return (
    <>
      <ol className="hidden gap-2 xl:grid xl:grid-cols-7" aria-label={getT(TAKVIM)('haftaGorunumu')}>
        {days.map((d) => {
          const list = byDay.get(d) ?? [];
          return (
            <li key={d} className={cn('min-h-48 rounded-2xl border border-border bg-surface p-2', d === today && 'border-primary/50 ring-1 ring-primary/30')}>
              <Link href={dayHref(d)} className="mb-2 block rounded-lg px-1 py-0.5 hover:bg-surface-muted" aria-current={d === today ? 'date' : undefined}>
                <span className="block text-[12px] font-semibold text-muted-foreground">{formatWeekdayName(asDate(d))}</span>
                <span className={cn('text-[15px] font-bold', d === today && 'text-primary-ink')}>{formatDayMonth(asDate(d))}</span>
              </Link>
              <div className="space-y-1.5">
                {list.length === 0 ? (
                  <p className="px-1 text-[12px] text-muted-foreground">—</p>
                ) : (
                  list.map((e) => <CalendarEventButton key={`${e.kind}-${e.id}`} event={e} perms={perms} stacked />)
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <div className="xl:hidden">
        <AgendaView days={days} today={today} byDay={byDay} perms={perms} />
      </div>
    </>
  );
}

function AgendaView({ days, today, byDay, perms, single = false, hideEmpty = false }: ViewProps & { single?: boolean; hideEmpty?: boolean }) {
  const t = getT(TAKVIM);
  const { formatLongDay } = getFormat();
  const shown = hideEmpty ? days.filter((d) => (byDay.get(d) ?? []).length > 0) : days;
  if (shown.length === 0 || shown.every((d) => (byDay.get(d) ?? []).length === 0)) {
    return (
      <Panel>
        <EmptyPanel icon={CalendarDays} title={t('bos')} description={t('bosAciklama')} />
      </Panel>
    );
  }
  return (
    <ol className="space-y-3" aria-label={single ? t('gunGorunumu') : t('listeGorunumu')}>
      {shown.map((d) => {
        const list = byDay.get(d) ?? [];
        if (!single && list.length === 0) return null;
        return (
          <li key={d} className="rounded-2xl border border-border bg-surface p-3 sm:p-4">
            <h3 className={cn('mb-2 text-[14px] font-bold capitalize', d === today && 'text-primary-ink')}>
              {formatLongDay(asDate(d))}
              {d === today && <span className="ml-2 text-[12px] font-semibold text-muted-foreground normal-case">{t('bugunIsareti')}</span>}
            </h3>
            {list.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">{t('kayitYok')}</p>
            ) : (
              <div className="grid gap-1.5 sm:grid-cols-2 xl:grid-cols-3">
                {list.map((e) => (
                  <CalendarEventButton key={`${e.kind}-${e.id}`} event={e} perms={perms} />
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function FilterSelect({ name, label, value, options }: { name: string; label: string; value: string; options: [string, string][] }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12.5px] font-medium text-muted-foreground">{label}</span>
      <Select name={name} defaultValue={value}>
        {options.map(([v, l]) => (
          <option key={v || 'all'} value={v}>
            {l}
          </option>
        ))}
      </Select>
    </label>
  );
}
