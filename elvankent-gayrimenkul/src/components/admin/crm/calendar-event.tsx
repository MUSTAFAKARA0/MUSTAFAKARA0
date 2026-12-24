'use client';

import Link from '@/components/common/intent-link';
import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import { useT } from '#i18n';
import { AlertTriangle, Building2, CalendarClock, CheckCircle2, ClipboardList, Clock, UserRound, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Input, Select } from '@/components/ui/form-controls';
import { toast } from '@/components/ui/toast';
import { rescheduleAppointment, rescheduleTask } from '@/app/actions/admin-calendar';
import { useFormat } from '@/hooks/use-format';
import { ARAYUZ } from '@/i18n/tr/ortak/arayuz';
import { TAKVIM_KAYDI } from '@/i18n/tr/panel/takvim-kaydi';
import { cn } from '@/lib/utils';
import type { CalendarEvent } from '@/modules/crm/calendar-schema';
import { taskActions, type TaskActor } from '@/modules/crm/task-actions';
import { localDate, localTime } from '@/modules/crm/tasks-schema';

const DURATIONS = [15, 30, 45, 60, 90, 120, 180, 240];

export interface CalendarPerms {
  rescheduleTasks: boolean;
  rescheduleAppointments: boolean;
  /** Görev başına karar (task-actions.ts: veritabanı kuralının aynası); yoksa görev zamanı değiştirilemez */
  taskActor: TaskActor | null;
}

/** Görsel ayrım: randevu dolu renk + saat simgesi; görev çerçeve + liste simgesi. Durum metinle de yazılır (yalnız renge dayanmaz). */
export function eventTone(e: CalendarEvent): string {
  if (e.state === 'cancelled') return 'border-border bg-surface text-muted-foreground line-through decoration-1';
  if (e.state === 'done') return 'border-border bg-surface-muted/70 text-muted-foreground';
  if (e.kind === 'appointment') return cn('border-primary/30 bg-primary-soft text-primary-ink', e.state === 'overdue' && 'border-danger/50');
  return cn('border-border-strong bg-surface text-foreground', e.state === 'overdue' && 'border-danger/60 bg-danger-soft/60 text-danger');
}

export function CalendarEventButton({
  event,
  perms,
  compact = false,
  stacked = false,
}: {
  event: CalendarEvent;
  perms: CalendarPerms;
  compact?: boolean;
  /** Dar sütun (hafta): saat üstte, başlık altta en çok iki satır */
  stacked?: boolean;
}) {
  const t = useT(TAKVIM_KAYDI);
  const [open, setOpen] = useState(false);
  const Icon = event.kind === 'appointment' ? CalendarClock : ClipboardList;
  const time = event.allDay ? t('tumGun') : localTime(event.start);
  const label = [event.kind === 'appointment' ? t('randevu') : t('gorev'), time, event.title, t(`durum.${event.state}`), ...(event.conflict ? [t('cakismaVar')] : [])].join(', ');
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={label}
        className={cn(
          'flex w-full min-w-0 items-center gap-1.5 rounded-lg border px-2 text-left text-[12.5px] leading-tight transition hover:shadow-sm focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none motion-safe:active:scale-[0.99]',
          compact ? 'min-h-7 py-1' : 'min-h-10 py-1.5 pointer-coarse:min-h-11',
          eventTone(event),
        )}
      >
        {stacked ? (
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="flex items-center gap-1.5">
              <Icon aria-hidden className="size-3.5 shrink-0" />
              <span className="font-semibold tabular-nums">{time}</span>
              {event.conflict && <AlertTriangle aria-hidden className="ml-auto size-3.5 shrink-0 text-warning" />}
              {event.state === 'done' && <CheckCircle2 aria-hidden className="ml-auto size-3.5 shrink-0 text-success" />}
            </span>
            <span className="line-clamp-2 break-words">{event.title}</span>
          </span>
        ) : (
          <>
            <Icon aria-hidden className="size-3.5 shrink-0" />
            <span className="shrink-0 font-semibold tabular-nums">{time}</span>
            <span className="truncate">{event.title}</span>
            {event.conflict && <AlertTriangle aria-hidden className="ml-auto size-3.5 shrink-0 text-warning" />}
            {event.state === 'done' && <CheckCircle2 aria-hidden className="ml-auto size-3.5 shrink-0 text-success" />}
          </>
        )}
      </button>
      {open && <EventDialog event={event} perms={perms} onClose={() => setOpen(false)} />}
    </>
  );
}

function EventDialog({ event, perms, onClose }: { event: CalendarEvent; perms: CalendarPerms; onClose: () => void }) {
  const t = useT(TAKVIM_KAYDI);
  const tArayuz = useT(ARAYUZ);
  const { formatFullDay } = useFormat();
  const [moving, setMoving] = useState(false);
  const canMove =
    (event.kind === 'task'
      ? // Zamanı değiştirmek içerik düzenlemesidir (crm_save_task): görevin sorumlusu / oluşturanı / durumu kurala girer
        perms.rescheduleTasks && perms.taskActor !== null && taskActions(perms.taskActor, event).edit
      : perms.rescheduleAppointments && (event.status === 'requested' || event.status === 'confirmed')) &&
    event.state !== 'done' &&
    event.state !== 'cancelled';
  const day = formatFullDay(event.start);
  const when = event.allDay ? `${day} · ${t('tumGun')}` : `${day} · ${localTime(event.start)}${event.kind === 'appointment' ? `–${localTime(event.end)}` : ''}`;
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title={event.title} description={event.kind === 'appointment' ? t('randevuAyrintisi') : t('gorevAyrintisi')} size="md">
        {moving ? (
          <RescheduleForm event={event} onDone={onClose} onCancel={() => setMoving(false)} />
        ) : (
          <div className="space-y-4">
            <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 text-[13.5px]">
              <dt className="text-muted-foreground">{t('zaman')}</dt>
              <dd className="flex items-center gap-1.5 font-medium tabular-nums">
                <Clock aria-hidden className="size-4" /> {when}
              </dd>
              <dt className="text-muted-foreground">{t('durum')}</dt>
              <dd className="flex flex-wrap items-center gap-2">
                <Badge variant={event.state === 'overdue' ? 'danger' : event.state === 'done' ? 'success' : event.state === 'cancelled' ? 'neutral' : 'info'}>
                  {t(`durum.${event.state}`)}
                </Badge>
                {event.priority === 'high' && <Badge variant="danger">{t('yuksekOncelik')}</Badge>}
              </dd>
              <dt className="text-muted-foreground">{t('sorumlu')}</dt>
              <dd>{event.assigneeName ?? t('atanmamis')}</dd>
            </dl>
            {event.conflict && (
              <p role="note" className="flex items-start gap-2 rounded-xl bg-warning-soft px-3 py-2.5 text-[13px] text-warning">
                <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
                {t('cakismaNotu')}
              </p>
            )}
            {(event.customerId || event.leadId || event.propertyId) && (
              <div className="flex flex-wrap gap-2">
                {event.customerId && event.customerName && (
                  <Link href={`/admin/musteriler/${event.customerId}`} className={chip}>
                    <UserRound aria-hidden className="size-3.5" /> {event.customerName}
                  </Link>
                )}
                {event.leadId && (
                  <Link href={`/admin/talepler/${event.leadId}`} className={chip}>
                    {t('talep')}
                  </Link>
                )}
                {event.propertyId && event.propertyLabel && (
                  <Link href={`/admin/ilanlar/${event.propertyId}`} className={chip}>
                    <Building2 aria-hidden className="size-3.5 shrink-0" /> <span className="truncate">{event.propertyLabel}</span>
                  </Link>
                )}
              </div>
            )}
            <div className="flex flex-col-reverse gap-2 border-t border-border pt-3 sm:flex-row sm:justify-end">
              <Button type="button" variant="outline" onClick={onClose}>
                {tArayuz('kapat')}
              </Button>
              <Button asChild variant="outline">
                <Link href={event.kind === 'task' ? `/admin/gorevler?gorev=${event.id}` : '/admin/randevular'}>
                  {event.kind === 'task' ? t('goreviAc') : t('randevular')}
                </Link>
              </Button>
              {canMove && (
                <Button type="button" onClick={() => setMoving(true)}>
                  <CalendarClock /> {t('zamaniDegistir')}
                </Button>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const chip =
  'inline-flex min-h-8 max-w-full items-center gap-1 rounded-full bg-surface-muted px-3 text-[12.5px] font-medium hover:bg-primary-soft hover:text-primary-ink pointer-coarse:min-h-11';

function RescheduleForm({ event, onDone, onCancel }: { event: CalendarEvent; onDone: () => void; onCancel: () => void }) {
  const t = useT(TAKVIM_KAYDI);
  const tArayuz = useT(ARAYUZ);
  const router = useRouter();
  const uid = useId();
  const [pending, start] = useTransition();
  const [date, setDate] = useState(localDate(event.start));
  const [time, setTime] = useState(event.allDay ? '' : localTime(event.start));
  const [duration, setDuration] = useState(event.durationMinutes ?? 45);
  const [error, setError] = useState<string | null>(null);
  const isTask = event.kind === 'task';

  function submit() {
    setError(null);
    if (!date) return setError(t('tarihSecin'));
    if (!isTask && !time) return setError(t('saatSecin'));
    start(async () => {
      const res = isTask
        ? await rescheduleTask({ id: event.id, version: event.version ?? 0, date, time })
        : await rescheduleAppointment({ id: event.id, updatedAt: event.updatedAt, date, time, duration });
      if (!res.ok) {
        if (res.code === 'version_conflict') {
          // Eski değerlerle yeniden gönderim olmasın: pencere kapanır, güncel kayıt yüklenir
          toast.error(res.error);
          onDone();
          router.refresh();
          return;
        }
        setError(res.error);
        return;
      }
      const conflicts = !isTask && res.data && 'conflicts' in res.data ? res.data.conflicts : 0;
      if (conflicts > 0) toast.warning(t('baskaRandevu', { n: conflicts }));
      else toast.success(res.message ?? t('degistirildi'));
      onDone();
      router.refresh();
    });
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <p className="text-[13.5px] text-muted-foreground">
        {isTask ? t('gorevNotu') : t('randevuNotu')}
      </p>
      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3 py-2.5 text-[13px] text-danger">
          {error}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block" htmlFor={`${uid}-d`}>
          <span className="mb-1 block text-[12.5px] font-medium text-muted-foreground">{t('tarih')}</span>
          <Input id={`${uid}-d`} type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <label className="block" htmlFor={`${uid}-t`}>
          <span className="mb-1 block text-[12.5px] font-medium text-muted-foreground">{isTask ? t('saatIstege') : t('saat')}</span>
          <Input id={`${uid}-t`} type="time" required={!isTask} value={time} onChange={(e) => setTime(e.target.value)} />
        </label>
        {!isTask && (
          <label className="block" htmlFor={`${uid}-s`}>
            <span className="mb-1 block text-[12.5px] font-medium text-muted-foreground">{t('sure')}</span>
            <Select id={`${uid}-s`} value={String(duration)} onChange={(e) => setDuration(Number(e.target.value))}>
              {DURATIONS.map((m) => (
                <option key={m} value={m}>
                  {m < 60 ? t('dakika', { n: m }) : t('saatSuresi', { n: m / 60 })}
                </option>
              ))}
            </Select>
          </label>
        )}
      </div>
      <div className="flex flex-col-reverse gap-2 border-t border-border pt-3 sm:flex-row sm:justify-end">
        <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
          <XCircle /> {tArayuz('vazgec')}
        </Button>
        <Button type="submit" loading={pending}>
          {t('kaydet')}
        </Button>
      </div>
    </form>
  );
}
