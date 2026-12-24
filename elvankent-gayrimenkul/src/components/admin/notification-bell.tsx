'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlarmClock, Bell, BellRing, CalendarDays, CheckCheck, ClipboardList, Inbox, Sparkles } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { markNotificationsRead } from '@/app/actions/admin-tasks';
import type { NotificationItem } from '@/modules/crm/notifications';
import { useT } from '#i18n';
import { useFormat } from '@/hooks/use-format';
import { KABUK } from '@/i18n/tr/panel/kabuk';
import { cn } from '@/lib/utils';

const ICONS: Record<string, typeof Bell> = {
  task_assigned: ClipboardList,
  task_due: CalendarDays,
  task_overdue: AlarmClock,
  task_reminder: BellRing,
  lead_assigned: Inbox,
  appointment_assigned: CalendarDays,
  match_new: Sparkles,
};

const COUNT_MS = 60_000; // hafif yoklama: yalnız okunmamış sayısı
const SYNC_MS = 5 * 60_000; // hatırlatma / gecikme üretimi + liste

type Feed = { ok: boolean; unread: number; items?: NotificationItem[] };

async function fetchFeed(full: boolean): Promise<Feed> {
  const res = await fetch(full ? '/api/admin/bildirimler?tam=1' : '/api/admin/bildirimler', { cache: 'no-store', credentials: 'same-origin' });
  if (!res.ok) return { ok: false, unread: 0 };
  return (await res.json()) as Feed;
}

/**
 * P2-C1 · Uygulama içi bildirim zili. Okunmamış sayısı görünür sekmede dakikada bir (hafif GET), bildirim üretimi ve liste
 * açılışta ve 5 dakikada bir yenilenir; sekme arka plandayken sorgu yok. Sunucu eylemi değil GET kullanılır: yoklama
 * kullanıcının kaydetme işlemlerini sıraya sokmaz. Dışarıya e-posta / SMS gönderilmez.
 */
export function NotificationBell() {
  const t = useT(KABUK);
  const { formatRelativeDate, formatTime } = useFormat();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unread, setUnread] = useState(0);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('loading');
  const [announce, setAnnounce] = useState('');
  const [nudge, setNudge] = useState(0);
  const unreadRef = useRef(0);
  const seq = useRef(0);
  const lastSync = useRef(0);
  const failures = useRef(0);

  const apply = useCallback((n: number, initial: boolean) => {
    const prev = unreadRef.current;
    unreadRef.current = n;
    setUnread(n);
    if (!initial && n > prev) {
      setAnnounce(t('bildirim.okunmamis', { n }));
      setNudge((k) => k + 1);
    }
  }, [t]);

  const load = useCallback(
    async (full: boolean) => {
      const my = ++seq.current;
      const initial = lastSync.current === 0;
      try {
        const r = await fetchFeed(full);
        if (my !== seq.current) return; // daha yeni bir istek var: eski yanıtı yok say
        if (!r.ok) {
          failures.current += 1;
          if (full) setState('error');
          return;
        }
        failures.current = 0;
        if (full) {
          setItems(r.items ?? []);
          lastSync.current = Date.now();
          setState('idle');
        }
        apply(r.unread, initial);
      } catch {
        if (my !== seq.current) return;
        failures.current += 1;
        if (full) setState('error');
      }
    },
    [apply],
  );

  useEffect(() => {
    // İlk eşitleme bir sonraki karede (ilk çizimi geciktirmez); hata üst üste gelirse aralık uzar
    const first = window.setTimeout(() => void load(true), 0);
    let timer = 0;
    const schedule = () => {
      const backoff = Math.min(8, 2 ** failures.current);
      const jitter = Math.round(Math.random() * 5_000);
      timer = window.setTimeout(tick, COUNT_MS * backoff + jitter);
    };
    const tick = () => {
      if (document.visibilityState === 'visible') void load(Date.now() - lastSync.current > SYNC_MS);
      schedule();
    };
    schedule();
    const onVisible = () => {
      if (document.visibilityState === 'visible' && Date.now() - lastSync.current > 30_000) void load(true);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(first);
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  async function openItem(n: NotificationItem) {
    setOpen(false);
    if (!n.read) {
      setItems((xs) => xs.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
      apply(Math.max(0, unreadRef.current - 1), true);
      void markNotificationsRead([n.id]).then((r) => r.ok && apply(r.unread, true));
    }
    if (n.href) router.push(n.href);
  }

  async function readAll() {
    setItems((xs) => xs.map((x) => ({ ...x, read: true })));
    apply(0, true);
    const r = await markNotificationsRead(null);
    if (r.ok) apply(r.unread, true);
    setAnnounce(t('bildirim.hepsiOkundu'));
  }

  const label = unread > 0 ? t('bildirim.etiket', { n: unread }) : t('bildirim.baslik');
  return (
    <>
      <span role="status" className="sr-only">
        {announce}
      </span>
      <Popover
        open={open}
        onOpenChange={(v) => {
          setOpen(v);
          if (v) void load(true);
        }}
      >
        <PopoverTrigger asChild>
          <button
            type="button"
            aria-label={label}
            className="relative inline-flex size-10 items-center justify-center rounded-xl border border-border-strong bg-surface text-foreground transition hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none pointer-coarse:size-11"
          >
            <Bell key={nudge} aria-hidden className={cn('size-5', unread > 0 && 'origin-top motion-safe:animate-[bell-nudge_0.9s_ease-in-out_1]')} />
            {unread > 0 && (
              <span
                aria-hidden
                className="absolute -top-1.5 -right-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-danger px-1 text-[11px] leading-5 font-bold text-white tabular-nums ring-2 ring-surface"
              >
                {unread > 99 ? '99+' : unread}
              </span>
            )}
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" aria-label={t('bildirim.baslik')} className="w-[min(24rem,calc(100vw-2rem))] p-0">
          <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
            <p className="text-[14.5px] font-bold">{t('bildirim.baslik')}</p>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => void readAll()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-2 text-[12.5px] font-semibold text-primary-ink hover:bg-primary-soft pointer-coarse:min-h-11"
              >
                <CheckCheck aria-hidden className="size-4" /> {t('bildirim.tumunuOku')}
              </button>
            )}
          </div>
          <div className="max-h-[min(28rem,70dvh)] overflow-y-auto">
            {state === 'error' && items.length === 0 && (
              <p className="px-4 py-6 text-center text-[13.5px] text-muted-foreground">
                {t('bildirim.yuklenemedi')}{' '}
                <button type="button" className="font-semibold text-primary-ink underline underline-offset-2" onClick={() => void load(true)}>
                  {t('bildirim.tekrarDene')}
                </button>
              </p>
            )}
            {state === 'loading' && items.length === 0 && (
              <div className="space-y-2 p-4" aria-hidden>
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-12 animate-pulse rounded-lg bg-surface-muted" />
                ))}
              </div>
            )}
            {state === 'idle' && items.length === 0 && (
              <div className="flex flex-col items-center px-4 py-8 text-center">
                <Bell aria-hidden className="size-8 text-muted-foreground/60" />
                <p className="mt-2 text-[13.5px] font-medium">{t('bildirim.yok')}</p>
                <p className="text-[12.5px] text-muted-foreground">{t('bildirim.yokAciklama')}</p>
              </div>
            )}
            {items.length > 0 && (
              <ul aria-label={t('bildirim.son')}>
                {items.map((n) => {
                  const Icon = ICONS[n.kind] ?? Bell;
                  return (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => void openItem(n)}
                        className={cn(
                          'flex w-full items-start gap-3 border-b border-border/60 px-4 py-3 text-left transition hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none',
                          !n.read && 'bg-primary-soft/35',
                        )}
                      >
                        <span
                          aria-hidden
                          className={cn(
                            'mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-full',
                            n.kind === 'task_overdue' ? 'bg-danger-soft text-danger' : 'bg-surface-muted text-foreground/75',
                          )}
                        >
                          <Icon className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13.5px] font-semibold">
                            {n.title}
                            {!n.read && <span className="sr-only">{` ${t('bildirim.okunmadi')}`}</span>}
                          </span>
                          {n.detail && <span className="block truncate text-[13px] text-foreground/80">{n.detail}</span>}
                          <span className="block text-[12px] text-muted-foreground">
                            {formatRelativeDate(n.createdAt)} · {formatTime(n.createdAt)}
                          </span>
                        </span>
                        {!n.read && <span aria-hidden className="mt-2 size-2 shrink-0 rounded-full bg-primary" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </PopoverContent>
      </Popover>
    </>
  );
}
