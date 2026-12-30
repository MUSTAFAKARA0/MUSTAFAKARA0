import 'server-only';
import { formatTime } from '@/lib/format';
import { one } from '@/lib/utils';
import { turkishMatch, turkishPattern } from '@/lib/turkish-search';
import { readOrThrow } from '@/lib/supabase/read';
import type { OrgContext } from '@/platform/auth/session';
import { canWriteTasks } from './tasks';
import { isTaskNotificationLive, TIMED_TASK_KINDS, type LiveTaskRow } from './task-notification-live';

/**
 * P2-C1 · Uygulama içi bildirimler (dışarıya e-posta / SMS / WhatsApp GÖNDERİLMEZ) ve görev düzenleyicisinin hedef araması.
 * Tümü çağıranın oturumuyla (RLS) çalışır; GET uç noktalarından çağrılır (sunucu eylemleri istemci başına sırayla çalıştığı için
 * dakikalık yoklama kullanıcının kaydetme işlemlerini bekletmesin).
 */
export interface NotificationItem {
  id: number;
  kind: string;
  title: string;
  detail: string | null;
  href: string | null;
  read: boolean;
  createdAt: string;
}

const KIND_TITLES: Record<string, string> = {
  task_assigned: 'Size görev atandı',
  task_due: 'Bugün son günü olan görev',
  task_overdue: 'Geciken görev',
  task_reminder: 'Görev hatırlatması',
  lead_assigned: 'Size talep atandı',
  appointment_assigned: 'Size randevu atandı',
  match_new: 'Yeni eşleşme',
  collection_opened: 'Sunumunuz ilk kez açıldı',
  collection_appointment: 'Sunumdan randevu isteği',
};

const LIST_LIMIT = 20;
// Bayat zamanlı görev bildirimleri süzüldükten sonra da 20 satır kalabilsin diye biraz fazlası okunur
const LIST_FETCH = 60;
// Rozet: taranan okunmamış zamanlı görev bildirimi üst sınırı; görev durumu yalnız bu bildirimlerin görevleri için okunur
const TIMED_SCAN_LIMIT = 1000;
// .in('id', …) adres uzunluğu sınırlı kalsın diye görev kimlikleri parçalar hâlinde sorulur
const TASK_ID_CHUNK = 200;
const TASK_LIVE_SELECT = 'id, title, status, assigned_to, due_at, all_day';

/** Zil: hatırlatma / bugün / gecikme bildirimlerini üretir (tekil) ve son 20 bildirimi döndürür. Metin okunurken çağıranın
 *  yetkisiyle oluşturulur: erişimi kalkan kaydın adı görünmez.
 *  KT-12: gecikme / bugün bildirimi yalnız görev hâlâ açık, hâlâ çağırana atanmış ve hâlâ gecikmiş / bugün son günü ise
 *  gösterilir (Bugün ekranıyla aynı kural; task-notification-live.ts). Bayat satır silinmez, okundu bilgisi değişmez. */
export async function loadNotifications(ctx: OrgContext): Promise<{ ok: boolean; unread: number; items: NotificationItem[] }> {
  const sync = await ctx.supabase.rpc('crm_sync_my_notifications');
  if (sync.error) return { ok: false, unread: 0, items: [] };
  const { data, error } = await ctx.supabase
    .from('notifications')
    .select('id, kind, entity_id, dedupe_key, read_at, created_at')
    .eq('organization_id', ctx.org.id)
    .order('created_at', { ascending: false })
    .limit(LIST_FETCH);
  if (error) return { ok: false, unread: 0, items: [] };
  const fetched = data ?? [];
  const taskIds = [...new Set(fetched.filter((r) => r.kind.startsWith('task_')).map((r) => r.entity_id))];
  const tasks = taskIds.length ? await ctx.supabase.from('tasks').select(TASK_LIVE_SELECT).in('id', taskIds) : null;
  // Görev çağıranın oturumuyla (RLS) okunur: göremediği görevin durumu bilinmez → zamanlı bildirimi gizlenir (sızıntı yok)
  const liveTask = new Map<string, LiveTaskRow>(((tasks && !tasks.error ? tasks.data : null) ?? []).map((t) => [t.id, t]));
  const now = new Date();
  const rows = fetched.filter((r) => isTaskNotificationLive(r, liveTask.get(r.entity_id), ctx.user.id, now)).slice(0, LIST_LIMIT);
  const ids = (kind: string) => [...new Set(rows.filter((r) => r.kind.startsWith(kind)).map((r) => r.entity_id))];
  // Eşleşme: yalnız ilan referans numarası (müşteri adı bildirimde gösterilmez); olay RLS ile görünmüyorsa metin yok
  const [leads, appts, matches, shows] = await Promise.all([
    ids('lead_').length ? ctx.supabase.from('leads').select('id, customer:customers(full_name)').in('id', ids('lead_')) : null,
    ids('appointment_').length
      ? ctx.supabase.from('appointments').select('id, scheduled_at, customer:customers(full_name)').in('id', ids('appointment_'))
      : null,
    ids('match_').length ? ctx.supabase.from('match_events').select('id, property:properties(reference_no)').in('id', ids('match_')) : null,
    // Sunum: başlık serbest metindir (müşteri adı içerebilir) → bildirimde GÖSTERİLMEZ; yalnız erişim (RLS) doğrulanır
    ids('collection_').length ? ctx.supabase.from('collections').select('id').in('id', ids('collection_')) : null,
  ]);
  // Okunamayan kayıt "artık erişilebilir değil" diye gösterilmez
  if ([tasks, leads, appts, matches, shows].some((r) => r?.error)) return { ok: false, unread: 0, items: [] };
  const taskTitle = new Map((tasks?.data ?? []).map((t) => [t.id, t.title]));
  const leadName = new Map((leads?.data ?? []).map((l) => [l.id, one(l.customer)?.full_name ?? 'Talep']));
  const matchRef = new Map((matches?.data ?? []).map((m) => [m.id, one(m.property)?.reference_no ?? 'İlan']));
  const showIds = new Set((shows?.data ?? []).map((c) => c.id));
  const appt = new Map((appts?.data ?? []).map((a) => [a.id, `${formatTime(a.scheduled_at)} · ${one(a.customer)?.full_name ?? 'Randevu'}`]));
  const items = rows.map((r): NotificationItem => {
    let detail: string | null = null;
    let href: string | null = null;
    if (r.kind.startsWith('task_')) {
      detail = taskTitle.get(r.entity_id) ?? null;
      href = detail ? `/admin/gorevler?gorev=${r.entity_id}` : null;
    } else if (r.kind === 'lead_assigned') {
      detail = leadName.get(r.entity_id) ?? null;
      href = detail ? `/admin/talepler/${r.entity_id}` : null;
    } else if (r.kind === 'match_new') {
      const ref = matchRef.get(r.entity_id);
      detail = ref ? `${ref} · müşteri kriterine uydu` : null;
      href = ref ? '/admin/eslesmeler' : null;
    } else if (r.kind === 'collection_opened' || r.kind === 'collection_appointment') {
      const visible = showIds.has(r.entity_id);
      detail = visible ? (r.kind === 'collection_opened' ? 'Müşteriniz paylaştığınız seçkiyi açtı' : 'Talep ayrıntısı Talepler ekranında') : null;
      href = visible ? `/admin/koleksiyonlar/${r.entity_id}` : null;
    } else if (r.kind === 'appointment_assigned') {
      detail = appt.get(r.entity_id) ?? null;
      href = detail ? '/admin/randevular' : null;
    }
    return {
      id: r.id,
      kind: r.kind,
      title: KIND_TITLES[r.kind] ?? 'Bildirim',
      detail: detail ?? 'Kayıt artık erişilebilir değil',
      href,
      read: Boolean(r.read_at),
      createdAt: r.created_at,
    };
  });
  return { ok: true, unread: await unreadCount(ctx), items };
}

/** Etkin ofisteki okunmamış bildirim sayısı (listeyle aynı kapsam ve aynı KT-12 kuralı: bayat gecikme / bugün bildirimi sayılmaz).
 *  Dakikalık yoklama: okunmamış zamanlı bildirim yoksa görev sorgusu hiç atılmaz; varsa yalnız o bildirimlerin görevleri okunur. */
export async function unreadCount(ctx: OrgContext): Promise<number> {
  const [others, timed] = await Promise.all([
    ctx.supabase
      .from('notifications')
      .select('id', { count: 'exact', head: true })
      .eq('organization_id', ctx.org.id)
      .is('read_at', null)
      .not('kind', 'in', `(${TIMED_TASK_KINDS.join(',')})`),
    ctx.supabase
      .from('notifications')
      .select('kind, entity_id, dedupe_key')
      .eq('organization_id', ctx.org.id)
      .is('read_at', null)
      .in('kind', [...TIMED_TASK_KINDS])
      .order('created_at', { ascending: false })
      .limit(TIMED_SCAN_LIMIT),
  ]);
  if (others.error) console.warn(JSON.stringify({ event: 'unread_count_failed', code: others.error.code ?? null }));
  const base = others.count ?? 0;
  const rows = (timed.error ? null : timed.data) ?? [];
  if (rows.length === 0) return base;
  const ids = [...new Set(rows.map((r) => r.entity_id))];
  const chunks: string[][] = [];
  for (let k = 0; k < ids.length; k += TASK_ID_CHUNK) chunks.push(ids.slice(k, k + TASK_ID_CHUNK));
  // Görev çağıranın oturumuyla (RLS) okunur; sorgu hatasında o parçanın bildirimleri sayılmaz (fail-closed)
  const parts = await Promise.all(
    chunks.map((chunk) => ctx.supabase.from('tasks').select('id, status, assigned_to, due_at, all_day').eq('organization_id', ctx.org.id).in('id', chunk)),
  );
  const liveTask = new Map<string, LiveTaskRow>(parts.flatMap((p) => (p.error ? [] : (p.data ?? []))).map((t) => [t.id, t]));
  const now = new Date();
  return base + rows.filter((r) => isTaskNotificationLive(r, liveTask.get(r.entity_id), ctx.user.id, now)).length;
}

// Görev düzenleyicisi: müşteri ve ilan arama (yalnız çağıranın görebildiği kayıtlar)
export interface TaskTarget {
  id: string;
  label: string;
}

export async function searchTaskTargets(ctx: OrgContext, kind: 'customer' | 'property', q: string): Promise<TaskTarget[]> {
  if (!canWriteTasks(ctx)) return [];
  const term = String(q ?? '')
    .replace(/[^\p{L}\p{N}\s.-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 40);
  if (term.length < 2) return [];
  if (kind === 'customer') {
    const { data } = await readOrThrow(
      'Müşteriler',
      ctx.supabase
        .from('customers')
        .select('id, full_name')
        .eq('organization_id', ctx.org.id)
        .is('deleted_at', null)
        .is('anonymized_at', null)
        .filter('full_name', 'imatch', turkishPattern(term))
        .order('full_name')
        .limit(8),
    );
    return (data ?? []).map((c) => ({ id: c.id, label: c.full_name }));
  }
  if (!ctx.can('properties.read')) return [];
  const { data } = await readOrThrow(
    'İlanlar',
    ctx.supabase
      .from('properties')
      .select('id, reference_no, title')
      .eq('organization_id', ctx.org.id)
      .is('deleted_at', null)
      .or(`${turkishMatch('title', term)},${turkishMatch('reference_no', term)}`)
      .order('created_at', { ascending: false })
      .limit(8),
  );
  return (data ?? []).map((p) => ({ id: p.id, label: `${p.reference_no} · ${p.title}` }));
}
