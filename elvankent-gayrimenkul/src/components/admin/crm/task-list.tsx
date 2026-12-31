'use client';

import Link from '@/components/common/intent-link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { AlarmClock, Building2, CalendarClock, Check, Hand, History, MoreHorizontal, Pencil, Repeat, RotateCcw, UserRound, XCircle } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { TaskEditor, type TaskLinkPreset } from '@/components/admin/crm/task-editor';
import { claimTask, getTaskHistory, setTaskStatus } from '@/app/actions/admin-tasks';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { TaskEventView, TaskView } from '@/modules/crm/tasks';
import { taskActions, type TaskActor } from '@/modules/crm/task-actions';
import { TASK_PRIORITY_LABELS, TASK_REPEAT_LABELS, TASK_STATUS_LABELS, TASK_STATUS_TONES, dueState, formatDue, repeatNote, toTaskInput } from '@/modules/crm/tasks-schema';

export interface TaskListPermissions {
  /** Sayfa düzeyi üst sınır (ör. anonimleştirilmiş müşteri, silinmiş talep): false ise yeni görev, düzenleme ve yeniden açma yok */
  write: boolean;
  /** Sayfa düzeyi üst sınır: false ise tamamlama ve iptal yok */
  close: boolean;
  members: { id: string; name: string }[];
  currentUserId: string;
  /** Görev başına karar (task-actions.ts: veritabanı kuralının aynası) */
  actor: TaskActor;
}

/** Görev başına açık işlemler: veritabanı kuralı (taskActions) VE sayfa düzeyi üst sınır */
function rowActions(perms: TaskListPermissions, t: TaskView) {
  const a = taskActions(perms.actor, t);
  return {
    edit: a.edit && perms.write,
    claim: a.claim && perms.write,
    complete: a.complete && perms.close,
    cancel: a.cancel && perms.close,
    reopen: a.reopen && perms.write,
  };
}

/**
 * P2-C1 · Görev satırları (Bugün ekranı, görev sayfası, müşteri / talep detayı). Tamamlama tek dokunuştur ve 8 saniye "Geri al"
 * sunar; her işlem sürümle gönderilir (eşzamanlı değişiklikte çakışma bildirilir, sayfa yenilenir).
 */
export function TaskList({
  tasks,
  perms,
  emptyText = 'Görev yok.',
  showLinks = true,
  openTaskId,
  ariaLabel = 'Görevler',
  nowIso,
}: {
  tasks: TaskView[];
  perms: TaskListPermissions;
  emptyText?: string;
  showLinks?: boolean;
  /** Bildirimden gelinen görev: geçmiş penceresi açık başlar */
  openTaskId?: string | null;
  ariaLabel?: string;
  /** Sunucunun çizim anı: ilk çizimde sunucu ve tarayıcı aynı "bugün / gecikti" etiketini üretir */
  nowIso?: string;
}) {
  const router = useRouter();
  const [, start] = useTransition();
  const [editing, setEditing] = useState<TaskView | null>(null);
  const [historyFor, setHistoryFor] = useState<TaskView | null>(() => tasks.find((t) => t.id === openTaskId) ?? null);
  const [pending, setPending] = useState<Record<string, string>>({});
  const [now, setNow] = useState(() => (nowIso ? new Date(nowIso) : new Date()));

  // Gecikme ve "bugün" etiketleri sayfa açık kaldıkça güncel kalır (dakikada bir)
  useEffect(() => {
    const first = window.setTimeout(() => setNow(new Date()), 0);
    const h = window.setInterval(() => setNow(new Date()), 60_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(h);
    };
  }, []);

  // Bekleyen işlem, sunucudan gelen durum hedefe ulaşınca biter (arada eski duruma geri sıçrama olmaz): çizimde türetilir
  const pendingFor = (t: TaskView) => (pending[t.id] && pending[t.id] !== t.status ? pending[t.id] : undefined);

  const clearPending = (id: string) =>
    setPending((p) => {
      const n = { ...p };
      delete n[id];
      return n;
    });

  async function change(t: TaskView, status: 'open' | 'done' | 'cancelled', version = t.version, undoable = true) {
    if (pendingFor(t)) return;
    setPending((p) => ({ ...p, [t.id]: status }));
    try {
      const res = await setTaskStatus(t.id, version, status);
      if (!res.ok) {
        clearPending(t.id);
        toast.error(res.error);
        if (res.code === 'version_conflict') start(() => router.refresh());
        return;
      }
      // Sunucu eylemi sayfayı zaten yeniler (revalidatePath); ek router.refresh gerekmez
      if (undoable && status !== 'open') {
        const next: TaskView = { ...t, status, version: res.data.version };
        toast.success(status === 'done' ? `Tamamlandı: ${t.title}` : `İptal edildi: ${t.title}`, {
          duration: 8000,
          description: status === 'cancelled' && t.repeat ? 'Tekrar da durdu.' : repeatNote(res.data.repeat),
          action: { label: 'Geri al', onClick: () => void change(next, 'open', next.version, false) },
        });
      } else {
        toast.success(res.message ?? 'Güncellendi.', { description: repeatNote(res.data.repeat) });
      }
    } catch {
      clearPending(t.id);
      toast.error('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
    }
  }

  async function claim(t: TaskView) {
    if (pendingFor(t)) return;
    setPending((p) => ({ ...p, [t.id]: 'claim' }));
    try {
      const res = await claimTask(t.id, t.version);
      clearPending(t.id);
      if (!res.ok) {
        toast.error(res.error);
        if (res.code === 'version_conflict') start(() => router.refresh());
        return;
      }
      toast.success(res.message ?? 'Görev üstlenildi.');
    } catch {
      clearPending(t.id);
      toast.error('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
    }
  }

  if (tasks.length === 0) return <p className="py-6 text-center text-[13.5px] text-muted-foreground">{emptyText}</p>;

  return (
    <>
      <ul className="divide-y divide-border" aria-label={ariaLabel}>
        {tasks.map((t) => {
          const state = dueState(t, now);
          const due = formatDue(t, now);
          const busy = Boolean(pendingFor(t));
          const done = (pendingFor(t) ?? t.status) === 'done';
          const closed = t.status !== 'open';
          const can = rowActions(perms, t);
          // Onay kutusu: açık görevi tamamlar, tamamlanmışı yeniden açar (her yön kendi kuralıyla); izin yoksa salt gösterim
          const toggle = t.status === 'open' ? can.complete : t.status === 'done' && can.reopen;
          return (
            <li key={t.id} className={cn('flex items-start gap-3 py-3 transition-opacity', busy && 'opacity-60')} data-task={t.id}>
              {toggle ? (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={done}
                  aria-label={t.title}
                  aria-disabled={busy || undefined}
                  onClick={() => {
                    if (busy) return;
                    void change(t, done ? 'open' : 'done');
                  }}
                  className={cn(
                    'mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-all duration-200 pointer-coarse:size-11 pointer-coarse:border-[3px]',
                    'focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:outline-none',
                    done ? 'scale-100 border-success bg-success text-white' : 'border-border-strong hover:border-success hover:bg-success-soft',
                  )}
                >
                  <Check aria-hidden className={cn('size-3.5 transition-transform duration-200', done ? 'scale-100' : 'scale-0')} strokeWidth={3} />
                </button>
              ) : (
                <span aria-hidden className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full border-2 border-border">
                  {t.status === 'cancelled' && <XCircle className="size-4 text-muted-foreground" />}
                  {t.status === 'done' && <Check className="size-3.5 text-success" strokeWidth={3} />}
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className={cn('text-[14.5px] leading-snug font-semibold break-words', closed && 'text-muted-foreground line-through decoration-1')}>
                  {t.title}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12.5px] text-muted-foreground">
                  {due && (
                    <span
                      className={cn('inline-flex items-center gap-1 font-medium', state === 'overdue' && 'text-danger', state === 'today' && 'text-warning')}
                    >
                      {state === 'overdue' ? <AlarmClock aria-hidden className="size-3.5" /> : <CalendarClock aria-hidden className="size-3.5" />}
                      {state === 'overdue' ? 'Gecikti · ' : ''}
                      {due}
                    </span>
                  )}
                  {t.repeat && (
                    <span className="inline-flex items-center gap-1">
                      <Repeat aria-hidden className="size-3.5" /> {TASK_REPEAT_LABELS[t.repeat]}
                    </span>
                  )}
                  {t.priority === 'high' && <Badge variant="danger">Yüksek öncelik</Badge>}
                  {t.priority === 'low' && <span>Düşük öncelik</span>}
                  {closed && <Badge variant={TASK_STATUS_TONES[t.status]}>{TASK_STATUS_LABELS[t.status]}</Badge>}
                  {t.assignedTo && t.assignedTo !== perms.currentUserId && <span>Sorumlu: {t.assigneeName}</span>}
                  {!t.assignedTo && <span>Atanmamış</span>}
                </div>
                {showLinks && (t.customerId || t.propertyId || t.leadId) && (
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {t.customerId &&
                      (t.customerName ? (
                        <Link
                          href={`/admin/musteriler/${t.customerId}`}
                          className="inline-flex min-h-7 items-center gap-1 rounded-full bg-surface-muted px-2.5 text-[12.5px] font-medium hover:bg-primary-soft hover:text-primary-ink pointer-coarse:min-h-11"
                        >
                          <UserRound aria-hidden className="size-3.5" /> {t.customerName}
                        </Link>
                      ) : (
                        <span className="inline-flex min-h-7 items-center rounded-full bg-surface-muted px-2.5 text-[12.5px] text-muted-foreground">
                          Müşteri (erişim yok)
                        </span>
                      ))}
                    {t.leadId && (
                      <Link
                        href={`/admin/talepler/${t.leadId}`}
                        className="inline-flex min-h-7 items-center rounded-full bg-surface-muted px-2.5 text-[12.5px] font-medium hover:bg-primary-soft hover:text-primary-ink pointer-coarse:min-h-11"
                      >
                        Talep
                      </Link>
                    )}
                    {t.propertyId && t.propertyLabel && (
                      <Link
                        href={`/admin/ilanlar/${t.propertyId}`}
                        className="inline-flex min-h-7 max-w-full items-center gap-1 rounded-full bg-surface-muted px-2.5 text-[12.5px] font-medium hover:bg-primary-soft hover:text-primary-ink pointer-coarse:min-h-11"
                      >
                        <Building2 aria-hidden className="size-3.5 shrink-0" /> <span className="truncate">{t.propertyLabel}</span>
                      </Link>
                    )}
                  </div>
                )}
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" aria-label={`İşlemler: ${t.title}`} className="shrink-0 pointer-coarse:size-11">
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {/* Her işlem görev başına veritabanı kuralıyla (rowActions): görünen görev düzenlenebilir; sorumlusuz görev üstlenilebilir */}
                  {can.edit && (
                    <DropdownMenuItem onSelect={() => setEditing(t)}>
                      <Pencil aria-hidden /> Düzenle
                    </DropdownMenuItem>
                  )}
                  {can.claim && (
                    <DropdownMenuItem onSelect={() => void claim(t)}>
                      <Hand aria-hidden /> Üstlen
                    </DropdownMenuItem>
                  )}
                  {can.cancel && (
                    <DropdownMenuItem onSelect={() => void change(t, 'cancelled')}>
                      <XCircle aria-hidden /> İptal et
                    </DropdownMenuItem>
                  )}
                  {can.reopen && (
                    <DropdownMenuItem onSelect={() => void change(t, 'open', t.version, false)}>
                      <RotateCcw aria-hidden /> Yeniden aç
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem onSelect={() => setHistoryFor(t)}>
                    <History aria-hidden /> İşlem geçmişi
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          );
        })}
      </ul>
      {editing && (
        <TaskEditor
          key={editing.id}
          open
          onClose={() => setEditing(null)}
          taskId={editing.id}
          version={editing.version}
          initial={toTaskInput(editing)}
          preset={
            {
              customerId: editing.customerId,
              customerName: editing.customerName,
              leadId: editing.leadId,
              propertyId: editing.propertyId,
              propertyLabel: editing.propertyLabel,
            } satisfies TaskLinkPreset
          }
          task={editing}
          members={perms.members}
          actor={perms.actor}
          currentUserId={perms.currentUserId}
        />
      )}
      {historyFor && <TaskHistoryDialog task={historyFor} onClose={() => setHistoryFor(null)} />}
    </>
  );
}

const ACTION_LABELS: Record<string, string> = {
  created: 'Oluşturuldu',
  updated: 'Düzenlendi',
  completed: 'Tamamlandı',
  reopened: 'Yeniden açıldı',
  cancelled: 'İptal edildi',
  transferred: 'Devredildi',
  merged: 'Müşteri birleştirildi',
  anonymized: 'Müşterinin kişisel bilgileri silindi',
};
const FIELD_LABELS: Record<string, string> = {
  title: 'başlık',
  notes: 'not',
  due_at: 'son tarih',
  remind_at: 'hatırlatma',
  priority: 'öncelik',
  assigned_to: 'sorumlu',
  customer_id: 'müşteri',
  lead_id: 'talep',
  property_id: 'ilan',
  appointment_id: 'randevu',
  repeat_rule: 'tekrar',
  repeat_until: 'tekrar bitişi',
};

function describe(e: TaskEventView): string | null {
  if (e.action === 'created' && e.changes.repeated) return 'Önceki görev tamamlanınca kendiliğinden açıldı.';
  if (e.action !== 'updated') {
    const p = e.changes.priority;
    return Array.isArray(p) ? `Öncelik: ${TASK_PRIORITY_LABELS[p[1] as 'high'] ?? p[1]}` : null;
  }
  const fields = Object.keys(e.changes)
    .filter((k) => FIELD_LABELS[k])
    .map((k) => FIELD_LABELS[k]);
  return fields.length ? `Değişen: ${fields.join(', ')}` : null;
}

function TaskHistoryDialog({ task, onClose }: { task: TaskView; onClose: () => void }) {
  const [events, setEvents] = useState<TaskEventView[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    getTaskHistory(task.id)
      .then((e) => live && setEvents(e))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, [task.id]);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent title="İşlem geçmişi" description={task.title} size="md">
        <div className="mt-4" aria-live="polite" aria-busy={!events && !failed}>
          {failed && <p className="text-[13.5px] text-danger">Geçmiş yüklenemedi. Tekrar deneyin.</p>}
          {!events && !failed && (
            <div className="space-y-3" aria-hidden>
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-10 animate-pulse rounded-lg bg-surface-muted" />
              ))}
            </div>
          )}
          {events && events.length === 0 && <p className="text-[13.5px] text-muted-foreground">Kayıt yok.</p>}
          {events && events.length > 0 && (
            <ol className="relative space-y-4 border-l border-border pl-5">
              {events.map((e) => (
                <li key={e.id} className="relative">
                  <span aria-hidden className="absolute top-1.5 -left-[25px] size-2.5 rounded-full bg-primary ring-4 ring-surface" />
                  <p className="text-[13.5px] font-semibold">{ACTION_LABELS[e.action] ?? e.action}</p>
                  <p className="text-[12.5px] text-muted-foreground">
                    {formatDateTime(e.createdAt)} · {e.changedByName}
                  </p>
                  {describe(e) && <p className="mt-0.5 text-[12.5px] text-foreground/80">{describe(e)}</p>}
                </li>
              ))}
            </ol>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
