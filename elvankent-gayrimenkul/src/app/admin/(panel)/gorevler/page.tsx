import type { Metadata } from 'next';
import Link from '@/components/common/intent-link';
import { ListChecks, SlidersHorizontal } from 'lucide-react';
import { AdminPageHeader, EmptyPanel, Panel } from '@/components/panel/ui';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form-controls';
import { NewTaskButton } from '@/components/admin/crm/new-task-button';
import { TaskList, type TaskListPermissions } from '@/components/admin/crm/task-list';
import { firstParam, isUuid } from '@/lib/utils';
import { getTaskAccess, listTasks, type TaskFilters } from '@/modules/crm/tasks';
import { TASK_PRIORITIES, TASK_PRIORITY_LABELS, type TaskPriority } from '@/modules/crm/tasks-schema';
import { requireCustomerAreaPage, requirePageContext } from '@/platform/auth/session';

export const metadata: Metadata = { title: 'Görevler' };

const STATUS = { acik: 'open', tamamlanan: 'done', iptal: 'cancelled', hepsi: 'all' } as const;
const DUE = { gecikmis: 'overdue', bugun: 'today', hafta: 'week', tarihsiz: 'none' } as const;
const SORT = { tarih: 'due', oncelik: 'priority', yeni: 'created' } as const;
const PRIORITY_PARAM: Record<string, TaskPriority> = { yuksek: 'high', normal: 'normal', dusuk: 'low' };

/** P2-C1 · Görev listesi: süzgeç ve sıralama adres çubuğunda (paylaşılabilir, geri tuşu çalışır). */
export default async function TasksPage({ searchParams }: PageProps<'/admin/gorevler'>) {
  const ctx = await requirePageContext('/admin/gorevler');
  requireCustomerAreaPage(ctx);
  const sp = await searchParams;
  const access = await getTaskAccess(ctx);
  if (!access.read) {
    return (
      <>
        <AdminPageHeader title="Görevler" />
        <Panel>
          <EmptyPanel
            icon={ListChecks}
            title={ctx.can('leads.read') ? 'Görev yönetimi paketinizde yok' : 'Bu sayfayı görme yetkiniz yok'}
            description={
              ctx.can('leads.read')
                ? 'Görev atama, son tarih takibi ve hatırlatmalar Profesyonel ve Kurumsal paketlerde. Bugün ekranı talepleri, randevuları ve takipleri göstermeye devam eder.'
                : 'Görevleri görmek için müşteri ve talep görüntüleme yetkisi gerekir. Ofis yöneticinize başvurun.'
            }
            action={
              <Button asChild variant="outline">
                <Link href="/admin/bugun">Bugün ekranına dön</Link>
              </Button>
            }
          />
        </Panel>
      </>
    );
  }

  // Yalnız tanımlı anahtarlar (ör. "constructor" gibi prototip adları yok sayılır)
  const pick = <T extends object>(map: T, key: string | undefined) => (key && Object.hasOwn(map, key) ? (key as keyof T) : undefined);
  const statusKey = pick(STATUS, firstParam(sp.durum)) ?? 'acik';
  const dueKey = pick(DUE, firstParam(sp.zaman));
  const sortKey = pick(SORT, firstParam(sp.sira)) ?? 'tarih';
  const prioKey = pick(PRIORITY_PARAM, firstParam(sp.oncelik)) as string | undefined;
  const assigneeRaw = firstParam(sp.sorumlu);
  const assignee = assigneeRaw === 'ben' ? 'me' : assigneeRaw === 'atanmamis' ? 'none' : assigneeRaw && isUuid(assigneeRaw) ? assigneeRaw : undefined;
  const q = (firstParam(sp.q) ?? '').slice(0, 60);
  const filters: TaskFilters = {
    status: STATUS[statusKey],
    due: dueKey ? DUE[dueKey] : undefined,
    sort: SORT[sortKey],
    priority: prioKey ? PRIORITY_PARAM[prioKey] : undefined,
    assignee,
    q,
  };
  // Bildirimden gelinen tek görev: durumundan bağımsız gösterilir, işlem geçmişi açık başlar
  const openId = firstParam(sp.gorev);
  const single = openId && isUuid(openId) ? openId : null;
  const { tasks, truncated, available } = await listTasks(ctx, single ? { id: single, status: 'all' } : filters);
  const perms: TaskListPermissions = {
    write: access.write,
    close: access.close,
    actor: access.actor,
    members: access.members,
    currentUserId: ctx.user.id,
  };
  const filtered = Boolean(single || dueKey || prioKey || assignee || q || statusKey !== 'acik');
  const nowIso = new Date().toISOString();

  return (
    <>
      <AdminPageHeader
        title="Görevler"
        description="Müşteri, talep ve ilanlarla ilişkili işler. Tamamlamak için yuvarlak işarete dokunun."
        actions={<NewTaskButton perms={perms} />}
      />
      <form method="get" className="mb-5 rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-1)]" role="search" aria-label="Görev filtreleri">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(5,minmax(0,1fr))_auto]">
          <label className="block">
            <span className="mb-1 block text-[12.5px] font-medium text-muted-foreground">Ara</span>
            <Input name="q" type="search" defaultValue={q} maxLength={60} placeholder="Görev başlığı" />
          </label>
          <FilterSelect
            name="durum"
            label="Durum"
            value={statusKey}
            options={[
              ['acik', 'Açık'],
              ['tamamlanan', 'Tamamlanan'],
              ['iptal', 'İptal'],
              ['hepsi', 'Hepsi'],
            ]}
          />
          <FilterSelect
            name="zaman"
            label="Son tarih"
            value={dueKey ?? ''}
            options={[
              ['', 'Tümü'],
              ['gecikmis', 'Geciken'],
              ['bugun', 'Bugün'],
              ['hafta', '7 gün içinde'],
              ['tarihsiz', 'Tarihsiz'],
            ]}
          />
          <FilterSelect
            name="oncelik"
            label="Öncelik"
            value={prioKey ?? ''}
            options={[
              ['', 'Tümü'],
              ...TASK_PRIORITIES.map((p) => [p === 'high' ? 'yuksek' : p === 'low' ? 'dusuk' : 'normal', TASK_PRIORITY_LABELS[p]] as [string, string]),
            ]}
          />
          <FilterSelect
            name="sorumlu"
            label="Sorumlu"
            value={assigneeRaw ?? ''}
            options={[
              ['', 'Herkes'],
              ['ben', 'Bana atananlar'],
              ...(access.seesAll ? ([['atanmamis', 'Atanmamış'], ...access.members.map((m) => [m.id, m.name])] as [string, string][]) : []),
            ]}
          />
          <FilterSelect
            name="sira"
            label="Sırala"
            value={sortKey}
            options={[
              ['tarih', 'Son tarihe göre'],
              ['oncelik', 'Önceliğe göre'],
              ['yeni', 'En yeni'],
            ]}
          />
          <div className="flex items-end gap-2">
            <Button type="submit" className="flex-1 lg:flex-none">
              <SlidersHorizontal aria-hidden /> Uygula
            </Button>
            {filtered && (
              <Button asChild variant="ghost">
                <Link href="/admin/gorevler">Temizle</Link>
              </Button>
            )}
          </div>
        </div>
      </form>

      <Panel title={`${tasks.length}${truncated ? '+' : ''} görev`} description={truncated ? 'İlk 200 görev gösteriliyor; filtreyle daraltın.' : undefined}>
        {!available ? (
          <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[13.5px] text-danger">
            Görevler şu anda yüklenemedi. Sayfayı yenileyin.
          </p>
        ) : tasks.length === 0 ? (
          <EmptyPanel
            icon={ListChecks}
            title={single ? 'Görev bulunamadı' : filtered ? 'Bu filtreyle görev bulunamadı' : 'Henüz görev yok'}
            description={
              single
                ? 'Görev silinmiş ya da artık size görünür değil.'
                : filtered
                  ? 'Filtreleri değiştirin ya da temizleyin.'
                  : 'Müşteri aramaları, tapu randevusu, belge takibi gibi işleri görev olarak ekleyin.'
            }
            action={
              single ? (
                <Button asChild variant="outline">
                  <Link href="/admin/gorevler">Tüm görevler</Link>
                </Button>
              ) : filtered ? undefined : (
                <NewTaskButton perms={perms} label="İlk görevi ekle" />
              )
            }
          />
        ) : (
          <>
            {single && (
              <Link
                href="/admin/gorevler"
                className="mb-2 inline-flex min-h-9 items-center text-[13px] font-semibold text-primary-ink hover:underline pointer-coarse:min-h-11"
              >
                ← Tüm görevler
              </Link>
            )}
            <TaskList key={single ?? 'liste'} tasks={tasks} perms={perms} openTaskId={single} nowIso={nowIso} />
          </>
        )}
      </Panel>
    </>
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
