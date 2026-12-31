'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState, useTransition } from 'react';
import { Building2, Save, UserRound, X } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { SegmentedControl } from '@/components/ui/choice';
import { Field, Input, Select, Textarea } from '@/components/ui/form-controls';
import '@/lib/zod-tr';
import { saveTask } from '@/app/actions/admin-tasks';
import type { TaskTarget } from '@/modules/crm/notifications';
import { newRequestId } from '@/modules/crm/criteria-schema';
import { CACHE_TTL_MS, DEBOUNCE_MS, MIN_TERM, dropAnswer, interimResults, normalizeTerm, putAnswer, type Answers, type TargetAnswer } from '@/lib/target-search';
import { assigneeField, assigneeToSend, type TaskActor, type TaskSubject } from '@/modules/crm/task-actions';
import {
  REMINDER_OPTIONS,
  TASK_FIELD_LABELS,
  TASK_PRIORITIES,
  TASK_PRIORITY_LABELS,
  TASK_REPEATS,
  TASK_REPEAT_LABELS,
  addDays,
  localDate,
  taskInputSchema,
  toRemindIso,
  type ReminderOption,
  type RepeatOption,
  type TaskInput,
  type TaskPriority,
} from '@/modules/crm/tasks-schema';

export interface TaskLinkPreset {
  customerId?: string | null;
  customerName?: string | null;
  leadId?: string | null;
  leadLabel?: string | null;
  propertyId?: string | null;
  propertyLabel?: string | null;
  appointmentId?: string | null;
}

/**
 * P2-C1 · Görev düzenleyicisi (oluştur / düzenle). İstek kimliği pencere açılışında üretilir (çift tıklama ikinci kayıt üretmez);
 * düzenlemede sürüm gönderilir (eşzamanlı değişiklik reddedilir). Bağlantılar yalnız oluştururken seçilir.
 */
export function TaskEditor({
  open,
  onClose,
  taskId,
  version,
  initial,
  preset,
  task,
  members,
  actor,
  currentUserId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  taskId: string | null;
  version: number | null;
  initial?: TaskInput;
  preset?: TaskLinkPreset;
  /** Düzenlenen görevin sorumlu / oluşturan / durum bilgisi (yeni görevde yok) */
  task?: (TaskSubject & { assigneeName?: string | null }) | null;
  members: { id: string; name: string }[];
  /** Sorumlu alanı görev ve çağırana göre (task-actions.ts: veritabanı kuralının aynası) */
  actor: TaskActor;
  currentUserId: string;
  onSaved?: () => void;
}) {
  const router = useRouter();
  const uid = useId();
  const [refreshing, start] = useTransition();
  const [value, setValue] = useState<TaskInput>(
    initial ?? { title: '', notes: '', dueDate: localDate(new Date()), dueTime: '', reminder: 'none', priority: 'normal', assignedTo: currentUserId },
  );
  const [links, setLinks] = useState<TaskLinkPreset>(preset ?? {});
  const [requestId] = useState(newRequestId);
  const [openedAt] = useState(() => Date.now());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const busy = saving || refreshing;
  // T-14: "Görev size atanır" yalnız gerçekten öyleyse (danışmanın yeni görevi); başkasının görevinde onun adı yazar
  const subject: (TaskSubject & { assigneeName?: string | null }) | null = taskId
    ? (task ?? { assignedTo: initial?.assignedTo ?? null, createdBy: null, status: 'open' })
    : null;
  const assignee = assigneeField(actor, subject);
  const set = <K extends keyof TaskInput>(k: K, v: TaskInput[K]) =>
    setValue((p) => {
      const next = { ...p, [k]: v };
      // Tarih klavyeyle yazılırken alan geçici olarak boş gelir: saat, hatırlatma ve tekrar burada silinmez, kapalı görünür.
      // Tarih gerçekten boşsa gönderirken boşaltılır (submit)
      if (k === 'repeat' && v === 'none') return { ...next, repeatUntil: '' };
      return next;
    });
  const today = localDate(new Date());
  const remindIso = value.dueDate ? toRemindIso(value.dueDate, value.dueTime ?? '', value.reminder ?? 'none') : null;
  const remindPast = Boolean(remindIso && new Date(remindIso).getTime() < openedAt);

  function focusFirstError() {
    requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
  }

  async function submit() {
    if (busy) return;
    // Yarım yazılmış tarih ya da saat boş değer verir; "yok" sayılıp kaydedilmesin. Kapalı alan (tarihsiz görevin saati) gönderilmez, denetlenmez
    const half: Record<string, string> = {};
    for (const [id, field] of [['date', 'dueDate'], ['time', 'dueTime'], ['until', 'repeatUntil']]) {
      const el = document.getElementById(`${uid}-${id}`) as HTMLInputElement | null;
      if (el && !el.disabled && el.validity.badInput) half[field] = 'Eksik yazılmış; tamamlayın ya da silin.';
    }
    if (Object.keys(half).length) {
      setErrors(half);
      focusFirstError();
      return;
    }
    const input: TaskInput = {
      ...value,
      ...(value.dueDate ? {} : { dueTime: '', reminder: 'none' as ReminderOption }),
      // Tekrar sütunları yoksa alan görünmez ve gönderilmez (veritabanı bilinmeyen alanı reddeder)
      ...(!actor.repeat
        ? { repeat: undefined, repeatUntil: undefined }
        : value.dueDate
          ? { repeat: value.repeat ?? 'none', repeatUntil: value.repeatUntil ?? '' }
          : { repeat: 'none' as RepeatOption, repeatUntil: '' }),
      customerId: links.customerId ?? null,
      leadId: links.leadId ?? null,
      propertyId: links.propertyId ?? null,
      appointmentId: links.appointmentId ?? null,
      // Sorumlu yalnız veritabanının kabul edeceği değişiklikse gönderilir (yönetici seçimi ya da sorumlusuz görevi üstlenme);
      // aksi halde alan gönderilmez: sorumlu değişmez, yeni görevde veritabanı oluşturana atar
      assignedTo: assigneeToSend(assignee, subject, value.assignedTo, currentUserId),
    };
    const parsed = taskInputSchema.safeParse(input);
    if (!parsed.success) {
      const e: Record<string, string> = {};
      for (const i of parsed.error.issues) e[String(i.path[0] ?? '_')] ??= i.message;
      setErrors(e);
      focusFirstError();
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const res = await saveTask(
        {
          id: taskId,
          version,
          requestId,
          addCustomer: Boolean(taskId && !preset?.customerId && links.customerId),
          addProperty: Boolean(taskId && !preset?.propertyId && links.propertyId),
        },
        input,
      );
      if (!res.ok) {
        toast.error(res.error);
        if (res.fieldErrors) {
          setErrors(Object.fromEntries(Object.entries(res.fieldErrors).map(([k, v]) => [k, String(v[0])])));
          focusFirstError();
        }
        if (res.code === 'version_conflict') {
          // Düzenleyici açık kalır (yazılanlar kaybolmasın); güncel kayıt arka planda yüklenir
          setErrors({ _: 'Bu görev siz düzenlerken değişti. Yazdıklarınızı kopyalayın, pencereyi kapatıp görevi yeniden açın.' });
          start(() => router.refresh());
        }
        return;
      }
      toast.success(res.message ?? 'Kaydedildi.');
      onClose();
      onSaved?.();
      start(() => router.refresh());
    } catch {
      toast.error('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
    } finally {
      setSaving(false);
    }
  }

  const quickDates = [
    { label: 'Bugün', day: today },
    { label: 'Yarın', day: addDays(today, 1) },
    { label: 'Gelecek hafta', day: addDays(today, 7) },
  ];

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        title={taskId ? 'Görevi düzenle' : 'Yeni görev'}
        description="Ne yapılacağını, ne zamana kadar ve kimin sorumlu olduğunu kaydedin."
        size="lg"
      >
        <form
          ref={formRef}
          className="mt-5 space-y-5"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {Object.keys(errors).length > 0 && (
            <div role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[13px] text-danger">
              <p className="font-semibold">Kaydedilemedi; şunları kontrol edin:</p>
              <ul className="mt-1 list-disc pl-5">
                {Object.entries(errors).map(([k, m]) => (
                  <li key={k}>
                    {TASK_FIELD_LABELS[k] ? `${TASK_FIELD_LABELS[k]}: ` : ''}
                    {m}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Field label="Görev" htmlFor={`${uid}-title`} error={errors.title} required>
            <Input
              id={`${uid}-title`}
              value={value.title}
              maxLength={120}
              autoFocus
              placeholder="ör. Ayşe Hanım'ı arayıp tapu randevusunu teyit et"
              aria-invalid={Boolean(errors.title) || undefined}
              onChange={(e) => set('title', e.target.value)}
            />
          </Field>

          <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
            <Field label="Son tarih" htmlFor={`${uid}-date`} error={errors.dueDate} optional>
              <Input
                id={`${uid}-date`}
                type="date"
                value={value.dueDate ?? ''}
                aria-invalid={Boolean(errors.dueDate) || undefined}
                onChange={(e) => set('dueDate', e.target.value)}
              />
            </Field>
            <Field label="Saat" htmlFor={`${uid}-time`} error={errors.dueTime} optional hint="Boşsa tüm gün">
              <Input
                id={`${uid}-time`}
                type="time"
                step={300}
                value={value.dueTime ?? ''}
                disabled={!value.dueDate}
                aria-invalid={Boolean(errors.dueTime) || undefined}
                onChange={(e) => set('dueTime', e.target.value)}
              />
            </Field>
          </div>
          <div className="-mt-2 flex flex-wrap gap-2" role="group" aria-label="Hızlı tarih seç">
            {quickDates.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => set('dueDate', q.day)}
                aria-pressed={value.dueDate === q.day}
                className="min-h-9 rounded-full border border-border px-3 text-[13px] font-medium transition hover:bg-surface-muted aria-pressed:border-primary aria-pressed:bg-primary-soft aria-pressed:text-primary-ink pointer-coarse:min-h-11"
              >
                {q.label}
              </button>
            ))}
            {value.dueDate && (
              <button
                type="button"
                onClick={() => {
                  set('dueDate', '');
                  set('dueTime', '');
                  set('reminder', 'none');
                  set('repeat', 'none');
                }}
                className="min-h-9 rounded-full px-3 text-[13px] font-medium text-muted-foreground hover:text-foreground pointer-coarse:min-h-11"
              >
                Tarih yok
              </button>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Hatırlatma"
              htmlFor={`${uid}-remind`}
              error={errors.reminder}
              hint={remindPast ? 'Bu zaman geçmiş: bildirim kaydedince hemen gelir.' : 'Panelde bildirim olarak gelir.'}
            >
              <Select
                id={`${uid}-remind`}
                value={value.reminder ?? 'none'}
                disabled={!value.dueDate}
                aria-invalid={Boolean(errors.reminder) || undefined}
                onChange={(e) => set('reminder', e.target.value as ReminderOption)}
              >
                {REMINDER_OPTIONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </Select>
            </Field>
            {assignee.kind === 'select' ? (
              <Field label="Sorumlu" htmlFor={`${uid}-assignee`} error={errors.assignedTo}>
                <Select id={`${uid}-assignee`} value={value.assignedTo ?? ''} onChange={(e) => set('assignedTo', e.target.value || null)}>
                  <option value="">Atanmamış (ortak)</option>
                  {members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id === currentUserId ? `${m.name} (ben)` : m.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : assignee.kind === 'claim' ? (
              <Field label="Sorumlu" htmlFor={`${uid}-assignee`} error={errors.assignedTo} hint="Ortak görevi kendinize alabilirsiniz.">
                <Select
                  id={`${uid}-assignee`}
                  value={value.assignedTo === currentUserId ? currentUserId : ''}
                  onChange={(e) => set('assignedTo', e.target.value || null)}
                >
                  <option value="">Atanmamış (ortak)</option>
                  <option value={currentUserId}>Ben (üstlen)</option>
                </Select>
              </Field>
            ) : (
              <div>
                <p className="mb-1.5 text-[13px] font-semibold text-foreground/85">Sorumlu</p>
                <p className="flex min-h-11 items-center rounded-xl border border-dashed border-border px-3 text-[13.5px] text-muted-foreground">
                  {assignee.text}
                </p>
                {assignee.hint && <p className="mt-1 text-[12.5px] text-muted-foreground">{assignee.hint}</p>}
              </div>
            )}
          </div>

          {actor.repeat && (
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                label="Tekrar"
                htmlFor={`${uid}-repeat`}
                error={errors.repeat}
                hint={
                  !value.dueDate
                    ? (value.repeat ?? 'none') === 'none'
                      ? 'Tekrar için son tarih seçin.'
                      : 'Son tarih boş kalırsa görev tekrarlanmaz.'
                    : (value.repeat ?? 'none') === 'none'
                      ? undefined
                      : value.repeat === 'monthly' && Number(value.dueDate.slice(8)) > 28
                        ? 'Tamamlayınca sıradaki görev açılır. Bu gün olmayan aylarda ayın son günü alınır.'
                        : 'Tamamlayınca sıradaki görev açılır. İptal ederseniz tekrar da durur.'
                }
              >
                <Select
                  id={`${uid}-repeat`}
                  value={value.repeat ?? 'none'}
                  disabled={!value.dueDate}
                  aria-invalid={Boolean(errors.repeat) || undefined}
                  onChange={(e) => set('repeat', e.target.value as RepeatOption)}
                >
                  {(['none', ...TASK_REPEATS] as const).map((r) => (
                    <option key={r} value={r}>
                      {TASK_REPEAT_LABELS[r]}
                    </option>
                  ))}
                </Select>
              </Field>
              {value.dueDate && (value.repeat ?? 'none') !== 'none' && (
                <Field label="Tekrar bitişi" htmlFor={`${uid}-until`} error={errors.repeatUntil} optional hint="Boşsa süresiz">
                  <Input
                    id={`${uid}-until`}
                    type="date"
                    min={value.dueDate}
                    value={value.repeatUntil ?? ''}
                    aria-invalid={Boolean(errors.repeatUntil) || undefined}
                    onChange={(e) => set('repeatUntil', e.target.value)}
                  />
                </Field>
              )}
            </div>
          )}

          <fieldset>
            <legend className="mb-1.5 text-[13px] font-semibold text-foreground/85">Öncelik</legend>
            <SegmentedControl<TaskPriority>
              label="Öncelik"
              value={(value.priority ?? 'normal') as TaskPriority}
              onValueChange={(v) => set('priority', v)}
              options={TASK_PRIORITIES.map((p) => ({ value: p, label: TASK_PRIORITY_LABELS[p] }))}
              className="w-full sm:w-auto"
            />
          </fieldset>

          <fieldset className="space-y-2">
            <legend className="mb-1.5 text-[13px] font-semibold text-foreground/85">Bağlantı</legend>
            {taskId && <LinkChips links={preset ?? {}} />}
            {(!taskId || !preset?.customerId || !preset?.propertyId) && (
              <div className="grid gap-3 sm:grid-cols-2">
                {(!taskId || !preset?.customerId) && (
                  <TargetPicker
                    kind="customer"
                    label={taskId ? 'Müşteri ekle' : 'Müşteri'}
                    icon={<UserRound aria-hidden className="size-4" />}
                    value={links.customerId ? { id: links.customerId, label: links.customerName ?? 'Müşteri' } : null}
                    locked={Boolean(!taskId && (preset?.customerId || preset?.leadId))}
                    onChange={(t) => setLinks((l) => ({ ...l, customerId: t?.id ?? null, customerName: t?.label ?? null }))}
                  />
                )}
                {(!taskId || !preset?.propertyId) && (
                  <TargetPicker
                    kind="property"
                    label={taskId ? 'İlan ekle' : 'İlan'}
                    icon={<Building2 aria-hidden className="size-4" />}
                    value={links.propertyId ? { id: links.propertyId, label: links.propertyLabel ?? 'İlan' } : null}
                    locked={Boolean(!taskId && preset?.propertyId)}
                    onChange={(t) => setLinks((l) => ({ ...l, propertyId: t?.id ?? null, propertyLabel: t?.label ?? null }))}
                  />
                )}
                {!taskId && links.leadId && <p className="text-[12.5px] text-muted-foreground sm:col-span-2">Talebe bağlı: {links.leadLabel ?? 'Talep'}</p>}
              </div>
            )}
          </fieldset>

          <Field label="Not" htmlFor={`${uid}-notes`} error={errors.notes} optional hint="Ekip içi not. Sağlık, din gibi özel nitelikli kişisel veri yazmayın.">
            <Textarea id={`${uid}-notes`} rows={3} maxLength={2000} value={value.notes ?? ''} onChange={(e) => set('notes', e.target.value)} />
          </Field>

          {/* Pencerenin iç boşluğu kadar aşağıda: kaydırılan yazı düğmelerin altından görünmez */}
          <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 flex flex-col-reverse gap-2 border-t border-border bg-surface px-5 py-3 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:flex-row sm:justify-end sm:px-6">
            <Button type="button" variant="outline" onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" loading={busy}>
              {!busy && <Save />} Kaydet
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function LinkChips({ links }: { links: TaskLinkPreset }) {
  const items = [
    links.customerName && `Müşteri: ${links.customerName}`,
    links.leadId && `Talep: ${links.leadLabel ?? 'bağlı'}`,
    links.propertyLabel && `İlan: ${links.propertyLabel}`,
  ].filter(Boolean) as string[];
  if (!items.length) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((t) => (
        <li key={t} className="rounded-full bg-surface-muted px-3 py-1 text-[12.5px] font-medium">
          {t}
        </li>
      ))}
    </ul>
  );
}

/** Basit arama seçici: yazdıkça (≥2 harf) çağıranın görebildiği kayıtlar listelenir */
function TargetPicker({
  kind,
  label,
  icon,
  value,
  locked,
  onChange,
}: {
  kind: 'customer' | 'property';
  label: string;
  icon: React.ReactNode;
  value: TaskTarget | null;
  locked: boolean;
  onChange: (t: TaskTarget | null) => void;
}) {
  const uid = useId();
  const [q, setQ] = useState('');
  const [last, setLast] = useState<TargetAnswer | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [failedTerm, setFailedTerm] = useState<string | null>(null);
  const expiry = useRef<number[]>([]);
  const term = normalizeTerm(q);
  const key = `${kind}:${term}`;

  // KT-13: render hiçbir şeyi değiştirmez; yalnız state'ten okur. Kesin sonuç yoksa önceki yanıttan süzülmüş geçici sonuç gösterilir
  const exact = term.length >= MIN_TERM ? (answers[key] ?? null) : null;
  const failed = failedTerm === term;
  const loading = term.length >= MIN_TERM && !exact && !failed;
  const results: TaskTarget[] = term.length < MIN_TERM ? [] : (exact ?? (failed ? [] : interimResults(last, term)));
  const hasExact = exact !== null;

  // Yazma durunca (DEBOUNCE_MS) tek istek; yeni tuş ya da kapanış önceki isteği iptal eder.
  // Yanıt CACHE_TTL_MS sonra state'ten düşer: `hasExact` false olunca bu efekt yeniden çalışır ve terim yeniden getirilir.
  useEffect(() => {
    if (term.length < MIN_TERM || hasExact) return;
    const ctl = new AbortController();
    const h = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/admin/gorev-hedef?tur=${kind === 'customer' ? 'musteri' : 'ilan'}&q=${encodeURIComponent(term)}`, {
          cache: 'no-store',
          credentials: 'same-origin',
          signal: ctl.signal,
        });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { items?: TaskTarget[] };
        const items = body.items ?? [];
        setAnswers((p) => putAnswer(p, key, items));
        setLast({ term, items });
        expiry.current.push(window.setTimeout(() => setAnswers((p) => dropAnswer(p, key)), CACHE_TTL_MS));
      } catch {
        if (!ctl.signal.aborted) setFailedTerm(term);
      }
    }, DEBOUNCE_MS);
    return () => {
      window.clearTimeout(h);
      ctl.abort();
    };
  }, [term, key, kind, hasExact]);

  useEffect(() => {
    const timers = expiry.current;
    return () => timers.forEach((t) => window.clearTimeout(t));
  }, []);

  if (value) {
    return (
      <div>
        <p className="mb-1 text-[12.5px] font-medium text-muted-foreground">{label}</p>
        <span className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-xl border border-border bg-surface-muted/60 px-3 text-[13.5px]">
          {icon}
          <span className="truncate">{value.label}</span>
          {!locked && (
            <button
              type="button"
              onClick={() => onChange(null)}
              aria-label={`${label} bağlantısını kaldır`}
              className="rounded-md p-1 hover:bg-surface pointer-coarse:size-11"
            >
              <X aria-hidden className="size-4" />
            </button>
          )}
        </span>
      </div>
    );
  }
  return (
    <div className="relative">
      <label htmlFor={`${uid}-q`} className="mb-1 block text-[12.5px] font-medium text-muted-foreground">
        {label} (isteğe bağlı)
      </label>
      <Input
        id={`${uid}-q`}
        value={q}
        autoComplete="off"
        placeholder={kind === 'customer' ? 'Ad ile ara' : 'Başlık ya da ilan no'}
        aria-controls={`${uid}-list`}
        onKeyDown={(e) => {
          // Enter formu göndermesin: tek sonuç varsa onu seç
          if (e.key === 'Enter') {
            e.preventDefault();
            if (results.length === 1 && !loading) {
              onChange(results[0]);
              setQ('');
            }
          }
        }}
        onChange={(e) => {
          setQ(e.target.value);
          setFailedTerm(null);
        }}
      />
      <p role="status" className="sr-only">
        {term.length >= MIN_TERM && !loading && !failed ? `${results.length} sonuç` : ''}
      </p>
      {term.length >= MIN_TERM && (
        <ul id={`${uid}-list`} aria-busy={loading} className="mt-1 max-h-48 overflow-y-auto rounded-xl border border-border bg-surface shadow-md">
          {loading && results.length === 0 && <li className="px-3 py-2 text-[13px] text-muted-foreground">Aranıyor…</li>}
          {failed && <li className="px-3 py-2 text-[13px] text-danger">Arama şu an yapılamadı. Yazmaya devam edin ya da biraz sonra tekrar deneyin.</li>}
          {!loading && !failed && results.length === 0 && <li className="px-3 py-2 text-[13px] text-muted-foreground">Sonuç yok</li>}
          {results.map((r) => (
            <li key={r.id} className={loading ? 'opacity-60' : undefined}>
              <button
                type="button"
                aria-disabled={loading || undefined}
                className="flex min-h-11 w-full items-center gap-2 px-3 text-left text-[13.5px] hover:bg-surface-muted focus-visible:bg-surface-muted"
                onClick={() => {
                  // Geçici (yenileniyor) listeden seçilmez: kesin sonuç gelene kadar yanlış kayıt seçilemez
                  if (loading) return;
                  onChange(r);
                  setQ('');
                }}
              >
                {icon}
                <span className="truncate">{r.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
