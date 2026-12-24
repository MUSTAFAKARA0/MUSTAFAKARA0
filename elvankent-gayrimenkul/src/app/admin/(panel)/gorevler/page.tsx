import { getT } from '#i18n';
import Link from '@/components/common/intent-link';
import { ListChecks, SlidersHorizontal } from 'lucide-react';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { AdminPageHeader, EmptyPanel, Panel } from '@/components/panel/ui';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/form-controls';
import { NewTaskButton } from '@/components/admin/crm/new-task-button';
import { TaskList, type TaskListPermissions } from '@/components/admin/crm/task-list';
import { GOREV_MODULLERI } from '@/i18n/panel-moduller';
import { GOREV } from '@/i18n/tr/panel/gorev';
import { GOREVLER } from '@/i18n/tr/panel/gorevler';
import { firstParam, isUuid } from '@/lib/utils';
import { getTaskAccess, listTasks, type TaskFilters } from '@/modules/crm/tasks';
import { TASK_PRIORITIES, type TaskPriority } from '@/modules/crm/tasks-schema';
import { panelBasligi } from '@/platform/auth/panel-dili';
import { requirePageContext } from '@/platform/auth/session';

export const generateMetadata = panelBasligi(GOREVLER, 'baslik');

const STATUS = { acik: 'open', tamamlanan: 'done', iptal: 'cancelled', hepsi: 'all' } as const;
const DUE = { gecikmis: 'overdue', bugun: 'today', hafta: 'week', tarihsiz: 'none' } as const;
const SORT = { tarih: 'due', oncelik: 'priority', yeni: 'created' } as const;
const PRIORITY_PARAM: Record<string, TaskPriority> = { yuksek: 'high', normal: 'normal', dusuk: 'low' };

/** P2-C1 · Görev listesi: süzgeç ve sıralama adres çubuğunda (paylaşılabilir, geri tuşu çalışır). */
export default async function TasksPage({ searchParams }: PageProps<'/admin/gorevler'>) {
  const ctx = await requirePageContext('/admin/gorevler');
  const [t, tGorev] = [getT(GOREVLER), getT(GOREV)];
  const sp = await searchParams;
  const access = await getTaskAccess(ctx);
  if (!access.read) {
    return (
      <>
        <AdminPageHeader title={t('baslik')} />
        <Panel>
          <EmptyPanel
            icon={ListChecks}
            title={ctx.can('leads.read') ? t('paketDisi') : t('yetkiYok')}
            description={
              ctx.can('leads.read')
                ? t('paketDisiAciklama')
                : t('yetkiYokAciklama')
            }
            action={
              <Button asChild variant="outline">
                <Link href="/admin/bugun">{t('bugunDon')}</Link>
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
    <PanelSozluk moduller={GOREV_MODULLERI}>
      <AdminPageHeader
        title={t('baslik')}
        description={t('aciklama')}
        actions={<NewTaskButton perms={perms} />}
      />
      <form method="get" className="mb-5 rounded-2xl border border-border bg-surface p-4 shadow-[var(--shadow-1)]" role="search" aria-label={t('suzgecler')}>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_repeat(5,minmax(0,1fr))_auto]">
          <label className="block">
            <span className="mb-1 block text-[12.5px] font-medium text-muted-foreground">{t('ara')}</span>
            <Input name="q" type="search" defaultValue={q} maxLength={60} placeholder={t('araIpucu')} />
          </label>
          <FilterSelect
            name="durum"
            label={t('durum')}
            value={statusKey}
            options={[
              ['acik', t('durum.acik')],
              ['tamamlanan', t('durum.tamamlanan')],
              ['iptal', t('durum.iptal')],
              ['hepsi', t('durum.hepsi')],
            ]}
          />
          <FilterSelect
            name="zaman"
            label={t('sonTarih')}
            value={dueKey ?? ''}
            options={[
              ['', t('tumu')],
              ['gecikmis', t('zaman.gecikmis')],
              ['bugun', t('zaman.bugun')],
              ['hafta', t('zaman.hafta')],
              ['tarihsiz', t('zaman.tarihsiz')],
            ]}
          />
          <FilterSelect
            name="oncelik"
            label={t('oncelik')}
            value={prioKey ?? ''}
            options={[
              ['', t('tumu')],
              ...TASK_PRIORITIES.map((p) => [p === 'high' ? 'yuksek' : p === 'low' ? 'dusuk' : 'normal', tGorev(`oncelik.${p}`)] as [string, string]),
            ]}
          />
          <FilterSelect
            name="sorumlu"
            label={t('sorumlu')}
            value={assigneeRaw ?? ''}
            options={[
              ['', t('herkes')],
              ['ben', t('banaAtanan')],
              ...(access.seesAll ? ([['atanmamis', t('atanmamis')], ...access.members.map((m) => [m.id, m.name])] as [string, string][]) : []),
            ]}
          />
          <FilterSelect
            name="sira"
            label={t('sirala')}
            value={sortKey}
            options={[
              ['tarih', t('sira.tarih')],
              ['oncelik', t('sira.oncelik')],
              ['yeni', t('sira.yeni')],
            ]}
          />
          <div className="flex items-end gap-2">
            <Button type="submit" className="flex-1 lg:flex-none">
              <SlidersHorizontal aria-hidden /> {t('uygula')}
            </Button>
            {filtered && (
              <Button asChild variant="ghost">
                <Link href="/admin/gorevler">{t('temizle')}</Link>
              </Button>
            )}
          </div>
        </div>
      </form>

      <Panel title={truncated ? t('gorevSayisiFazla', { adet: tasks.length }) : t('gorevSayisi', { n: tasks.length })} description={truncated ? t('ilk200') : undefined}>
        {!available ? (
          <p role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[13.5px] text-danger">
            {t('yuklenemedi')}
          </p>
        ) : tasks.length === 0 ? (
          <EmptyPanel
            icon={ListChecks}
            title={single ? t('bulunamadi') : filtered ? t('suzgecBos') : t('bos')}
            description={
              single
                ? t('bulunamadiAciklama')
                : filtered
                  ? t('suzgecBosAciklama')
                  : t('bosAciklama')
            }
            action={
              single ? (
                <Button asChild variant="outline">
                  <Link href="/admin/gorevler">{t('tumGorevler')}</Link>
                </Button>
              ) : filtered ? undefined : (
                <NewTaskButton perms={perms} label={t('ilkGorev')} />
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
                {t('tumGorevlereDon')}
              </Link>
            )}
            <TaskList key={single ?? 'liste'} tasks={tasks} perms={perms} openTaskId={single} nowIso={nowIso} />
          </>
        )}
      </Panel>
    </PanelSozluk>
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
