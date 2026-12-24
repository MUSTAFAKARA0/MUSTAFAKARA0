import { getT } from '#i18n';
import type { T } from '@/i18n/cekirdek';
import { KONSOL_SAYFALARI } from '@/i18n/tr/konsol/sayfalar';
import Link from '@/components/common/intent-link';
import { Mail, MapPin, Phone } from 'lucide-react';
import { HelperMascot } from '@/components/brand/helper-mascot';
import { AdminPageHeader, EmptyPanel } from '@/components/panel/ui';
import { KarayLeadEditor } from '@/components/platform/karay-forms';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { KARAYS_TALEP_MODULLERI } from '@/i18n/panel-moduller';
import { KARAYS_FORMLARI } from '@/i18n/tr/konsol/karays-formlari';
import { leadStatus } from '@/modules/karay/lead-status';
import { Badge } from '@/components/ui/badge';
import { mailtoHref } from '@/lib/contact-links';
import { getFormat } from '@/hooks/use-format';
import { cn, firstParam } from '@/lib/utils';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const generateMetadata = konsolBasligi(KONSOL_SAYFALARI, 'talepler.baslik');

const FILTERS = (t: T<typeof KONSOL_SAYFALARI.tr>) => ([
  { key: 'acik', label: t('talepler.acik'), statuses: ['new', 'contacted', 'qualified'] },
  { key: 'yeni', label: t('talepler.yeni'), statuses: ['new'] },
  { key: 'kapali', label: t('talepler.kapali'), statuses: ['closed'] },
  { key: 'tumu', label: t('talepler.tumu'), statuses: ['new', 'contacted', 'qualified', 'closed'] },
] as const);

/**
 * KARAY'a gelen potansiyel müşteri (emlak ofisi) talepleri — /karay formu. Kiracıların
 * kendi talep/CRM kayıtlarından tamamen ayrıdır (ayrı tablo, ayrı yetki).
 */
export default async function KarayLeadsPage({ searchParams }: PageProps<'/platform/talepler'>) {
  await konsolDili();
  const t = getT(KONSOL_SAYFALARI);
  const { formatDateTime } = getFormat();
  const durumlar = leadStatus(getT(KARAYS_FORMLARI));
  const suzgecler = FILTERS(t);
  const session = await requireSuperAdminPage();
  const key = firstParam((await searchParams).durum) ?? 'acik';
  const filter = suzgecler.find((f) => f.key === key) ?? suzgecler[0];
  const { data, error } = await session.supabase
    .from('platform_leads')
    .select('id, created_at, kind, full_name, email, phone, company, city, message, status, note, handled_at')
    .in('status', [...filter.statuses])
    .order('created_at', { ascending: false })
    .limit(200);
  const rows = error ? [] : (data ?? []);
  return (
    <PanelSozluk moduller={KARAYS_TALEP_MODULLERI}>
      <>
        <AdminPageHeader
          title={t('talepler.baslik')}
          description={t('talepler.aciklama')}
          actions={
            <a href="/karay#iletisim" target="_blank" rel="noopener noreferrer" className="text-[13.5px] font-semibold text-primary-ink hover:underline">
              {t('talepler.formuGor')}
            </a>
          }
        />
        <nav aria-label={t('talepler.suzgec')} className="mb-5 flex flex-wrap gap-2">
          {suzgecler.map((f) => (
            <Link
              key={f.key}
              href={`/platform/talepler?durum=${f.key}`}
              aria-current={f.key === filter.key ? 'page' : undefined}
              className={cn('rounded-full border px-3.5 py-1.5 text-[13.5px] font-semibold', f.key === filter.key ? 'border-primary bg-primary text-primary-fg' : 'border-border bg-surface text-foreground/80 hover:border-border-strong')}
            >
              {f.label}
            </Link>
          ))}
        </nav>
        {error && <p className="mb-4 rounded-xl bg-warning-soft px-4 py-3 text-sm text-warning">{t('talepler.yuklenemedi')}</p>}
        {rows.length === 0 ? (
          <EmptyPanel illustration={<HelperMascot width={96} className="h-auto w-24" />} title={t('talepler.bos')} description={t('talepler.bosAciklama')} />
        ) : (
          <ul className="space-y-3">
            {rows.map((r) => {
              const st = durumlar[r.status] ?? durumlar.new;
              return (
                <li key={r.id} className="rounded-2xl border border-border bg-surface p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="text-[15.5px] font-bold">{r.full_name}</span>
                        <Badge variant={r.kind === 'demo' ? 'primary-soft' : 'neutral'}>{r.kind === 'demo' ? t('talepler.demo') : t('talepler.bilgi')}</Badge>
                        <Badge variant={st.tone}>{st.label}</Badge>
                      </p>
                      <p className="mt-1 text-[13px] text-muted-foreground">
                        {[r.company, formatDateTime(r.created_at)].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                  </div>
                  <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[14px]">
                    {r.email && (
                      <li className="inline-flex items-center gap-1.5">
                        <Mail className="size-4 text-muted-foreground" aria-hidden />
                        <a href={mailtoHref(r.email)} className="break-all hover:underline">
                          {r.email}
                        </a>
                      </li>
                    )}
                    {r.phone && (
                      <li className="inline-flex items-center gap-1.5">
                        <Phone className="size-4 text-muted-foreground" aria-hidden />
                        <a href={`tel:${r.phone.replace(/[^+0-9]/g, '')}`} className="hover:underline">
                          {r.phone}
                        </a>
                      </li>
                    )}
                    {r.city && (
                      <li className="inline-flex items-center gap-1.5">
                        <MapPin className="size-4 text-muted-foreground" aria-hidden /> {r.city}
                      </li>
                    )}
                  </ul>
                  {r.message && <p className="mt-3 rounded-xl bg-surface-muted px-4 py-3 text-[14px] leading-relaxed whitespace-pre-line">{r.message}</p>}
                  <KarayLeadEditor id={r.id} status={r.status} note={r.note} />
                </li>
              );
            })}
          </ul>
        )}
      </>
    </PanelSozluk>
  );
}
