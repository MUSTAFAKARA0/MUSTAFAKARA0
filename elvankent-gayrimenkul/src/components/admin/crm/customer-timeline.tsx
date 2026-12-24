import { getT } from '#i18n';
import { etiketHaritasi, type T } from '@/i18n/cekirdek';
import { ATAMA } from '@/i18n/tr/panel/atama';
import { MUSTERI_KARTI } from '@/i18n/tr/panel/musteri-karti';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import Link from '@/components/common/intent-link';
import { ArrowRightLeft, CalendarDays, FolderHeart, Inbox, MessageSquareText, Phone, Trophy, UserRoundCheck, XCircle } from 'lucide-react';
import { WhatsAppIcon } from '@/components/common/brand-icons';
import { getFormat } from '@/hooks/use-format';
import { cn } from '@/lib/utils';
import { isLostReason } from '@/modules/crm/constants';
import { actorText, assignmentText, readAssignment } from '@/modules/crm/assignment';
import type { TimelineItem } from '@/modules/crm/pipeline';

/**
 * P2-B · Müşteri yolculuğu (zaman çizelgesi). Sunucuda çizilir; veri `crm_customer_timeline` ile çağıranın görebildiği
 * kayıtlardan gelir. Günlere gruplanır; her olay türünün simgesi ve kısa açıklaması vardır.
 */
const dayKey = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit' });

function describe(
  item: TimelineItem,
  who: (id: string | null) => string | null,
  nameOf: (id: string) => string | undefined,
  t: T<typeof MUSTERI_KARTI.tr>,
  tCrm: T<typeof CRM.tr>,
  tAtama: T<typeof ATAMA.tr>,
) {
  const d = item.detail as Record<string, string | number | boolean | null | undefined>;
  switch (item.kind) {
    case 'lead_created':
      return {
        icon: Inbox,
        tone: 'info',
        title: t('talepOlustu', { ad: (etiketHaritasi(CRM, 'talepAmaci', tCrm) as Record<string, string>)[item.title] ?? t('genelTalep') }),
        body: null,
      };
    case 'stage_changed': {
      const won = d.outcome === 'won';
      const lost = d.outcome === 'lost';
      return {
        icon: won ? Trophy : lost ? XCircle : ArrowRightLeft,
        tone: won ? 'success' : lost ? 'danger' : 'primary',
        title: `${d.from ? `${d.from} → ` : ''}${d.to ?? item.title}`,
        body:
          [lost && isLostReason(d.lost_reason) ? tCrm(`kayipNedeni.${d.lost_reason}`) : null, who((d.by as string) ?? null)].filter(Boolean).join(' · ') || null,
      };
    }
    case 'activity':
      return {
        icon: item.title === 'call' ? Phone : item.title === 'whatsapp' ? WhatsAppIcon : MessageSquareText,
        tone: 'neutral',
        title: (etiketHaritasi(MUSTERI_KARTI, 'etkinlik', t) as Record<string, string>)[item.title] ?? t('etkinlik.note'),
        body: [typeof d.body === 'string' ? d.body : null, who((d.by as string) ?? null)].filter(Boolean).join(' — ') || null,
      };
    case 'assignment': {
      const a = readAssignment('system', { event: 'assignment', action: item.title, from: d.from, to: d.to, actor: d.actor });
      return {
        icon: UserRoundCheck,
        tone: 'primary',
        title: a ? assignmentText(a, nameOf, tAtama) : t('sorumluDegisti'),
        body: a ? actorText((d.by as string) ?? null, a.actor, nameOf, tAtama) : null,
      };
    }
    case 'appointment':
      return {
        icon: CalendarDays,
        tone: 'accent',
        title: t('randevuOlayi', { durum: (etiketHaritasi(CRM, 'randevuDurumu', tCrm) as Record<string, string>)[item.title] ?? item.title }),
        body: null,
      };
    case 'collection':
      return {
        icon: FolderHeart,
        tone: 'accent',
        title: t('seckiPaylasildi', { ad: item.title }),
        body: d.revoked ? t('baglantiIptal') : t('goruntulenme', { n: Number(d.views ?? 0) }),
      };
  }
}

const TONES: Record<string, string> = {
  info: 'bg-info-soft text-info',
  success: 'bg-success-soft text-success',
  danger: 'bg-danger-soft text-danger',
  primary: 'bg-primary-soft text-primary-ink',
  accent: 'bg-accent-soft text-accent-ink',
  neutral: 'bg-surface-muted text-muted-foreground',
};

export function CustomerTimeline({ items, memberName }: { items: TimelineItem[]; memberName: Map<string, string> }) {
  const t = getT(MUSTERI_KARTI);
  const tCrm = getT(CRM);
  const tAtama = getT(ATAMA);
  const { formatDate, formatTime } = getFormat();
  if (items.length === 0) return <p className="text-[13.5px] text-muted-foreground">{t('zamanBos')}</p>;
  const who = (id: string | null) => (id ? (memberName.get(id) ?? t('ekipUyesi')) : null);
  const groups = new Map<string, TimelineItem[]>();
  for (const it of items) {
    const day = dayKey.format(new Date(it.at)); // İstanbul saatine göre gün (UTC dilimi gece yarısını kaydırmaz)
    groups.set(day, [...(groups.get(day) ?? []), it]);
  }
  return (
    <ol className="space-y-6" aria-label={t('zaman')}>
      {[...groups.entries()].map(([day, list]) => (
        <li key={day}>
          <h3 className="mb-2 text-[12px] font-bold tracking-wide text-muted-foreground uppercase">{formatDate(`${day}T12:00:00Z`)}</h3>
          <ol className="relative space-y-3 border-l-2 border-border pl-5">
            {list.map((it) => {
              const d = describe(it, who, (id) => memberName.get(id), t, tCrm, tAtama);
              const Icon = d.icon;
              return (
                <li key={`${it.kind}-${it.refId}`} className="relative">
                  <span
                    className={cn('absolute top-0.5 -left-[2.05rem] flex size-6 items-center justify-center rounded-full ring-4 ring-surface', TONES[d.tone])}
                    aria-hidden
                  >
                    <Icon className="size-3.5" />
                  </span>
                  <p className="text-[14px] font-semibold">
                    {it.leadId ? (
                      <Link href={`/admin/talepler/${it.leadId}`} className="hover:underline">
                        {d.title}
                      </Link>
                    ) : (
                      d.title
                    )}
                    <span className="numeric ml-2 text-[12px] font-normal text-muted-foreground">{formatTime(it.at)}</span>
                  </p>
                  {d.body && <p className="mt-0.5 line-clamp-3 text-[13px] text-muted-foreground">{d.body}</p>}
                </li>
              );
            })}
          </ol>
        </li>
      ))}
    </ol>
  );
}
