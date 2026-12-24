import { getT } from '#i18n';
import { SITE_AYRINTI } from '@/i18n/tr/konsol/site-ayrinti';
import Link from '@/components/common/intent-link';
import { CheckCircle2, Circle } from 'lucide-react';
import { Panel } from '@/components/panel/ui';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import { SiteStatusForm } from '@/components/platform/site/status-form';
import { getFormat } from '@/hooks/use-format';
import { PanelSozluk } from '@/components/panel/panel-sozluk';
import { SITE_AYAR_MODULLERI } from '@/i18n/panel-moduller';
import { SITE_SEKMELERI } from '@/i18n/tr/konsol/site-sekmeleri';
import { tasarimMetni } from '@/site-factory/tasarim-dili';
import { getSiteOr404 } from '@/modules/platform/sites';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';
import { findPalette } from '@/theme-engine/palettes';
import { THEMES } from '@/theme-engine/themes';

export const generateMetadata = konsolBasligi(SITE_SEKMELERI, 'merkez');

export default async function SiteGeneralPage({ params }: PageProps<'/platform/siteler/[id]'>) {
  await konsolDili();
  const t = getT(SITE_AYRINTI);
  const { formatDate } = getFormat();
  const session = await requireSuperAdminPage();
  const site = await getSiteOr404(session, (await params).id);
  const d = site.draft;
  const colorLabel = d.colors.mode === 'brand' ? t('markaRenkleri') : `${tasarimMetni(`palet.${d.colors.preset}`, findPalette(d.colors.preset)?.name ?? t('palet'))}${d.colors.mode === 'custom' ? ` ${t('ozellestirilmis')}` : ''}`;
  const rows: [string, string, string][] = [
    [t('satir.tema'), tasarimMetni(`tema.${d.theme}`, THEMES[d.theme].name), 'tema'],
    [t('satir.renkler'), colorLabel, 'renkler'],
    [t('satir.menu'), d.navigation ? t('menuOzel', { n: d.navigation.length }) : t('varsayilanMenu'), 'menu'],
    [t('satir.anaSayfa'), d.home ? t('bolumSayisi', { n: d.home.sections.filter((s) => s.enabled).length }) : t('varsayilanBolumler'), 'ana-sayfa'],
    ['SEO', d.seo.robots === 'noindex' ? t('aramaKapali') : t('aramaAcik'), 'seo'],
  ];
  // Kurulum kontrol listesi (gerçek kayıtlardan; taslaktaki marka dahil)
  const b = site.brand;
  const checklist: { label: string; done: boolean; tab: string }[] = [
    { label: t('adim.logo'), done: Boolean(b.logo_url), tab: 'marka' },
    { label: t('adim.iletisim'), done: Boolean(b.phone || b.email), tab: 'marka' },
    { label: t('adim.adres'), done: Boolean(b.address_line || b.address_city), tab: 'marka' },
    { label: t('adim.tema'), done: 'theme' in site.draftRaw, tab: 'tema' },
    { label: t('adim.seo'), done: Boolean(d.seo.title && d.seo.description), tab: 'seo' },
    { label: t('adim.paylasim'), done: Boolean(b.og_image_url), tab: 'marka' },
    { label: t('adim.alanAdi'), done: Boolean(site.primaryDomain), tab: 'alan-adi' },
    { label: t('adim.yayin'), done: site.version > 0 && site.status === 'active', tab: '' },
  ];
  const doneCount = checklist.filter((c) => c.done).length;
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-6">
        <Panel
          title={t('kontrolListesi')}
          description={doneCount === checklist.length ? t('hepsiTamam') : t('adimlar', { tamam: doneCount, toplam: checklist.length })}
        >
          <Progress value={(doneCount / checklist.length) * 100} label={t('ilerleme')} className="mb-4" />
          <ul className="grid gap-2 sm:grid-cols-2">
            {checklist.map((c) => (
              <li key={c.label}>
                <Link
                  href={`/platform/siteler/${site.org.id}${c.tab ? `/${c.tab}` : ''}`}
                  className={cn('flex min-h-11 items-center gap-2.5 rounded-xl border px-3 py-2 text-[13.5px] transition hover:border-border-strong', c.done ? 'border-border text-muted-foreground' : 'border-amber-300 bg-amber-50/60 font-semibold text-foreground')}
                >
                  {c.done ? <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden /> : <Circle className="size-4 shrink-0 text-amber-600" aria-hidden />}
                  <span>{c.label}</span>
                  <span className="sr-only">{t(c.done ? 'tamam' : 'eksik')}</span>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title={t('taslakOzeti')} description={t('taslakOzetiAciklama')}>
          <dl className="divide-y divide-border">
            {rows.map(([k, v, tab]) => (
              <div key={k} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                <dt className="text-[13.5px] text-muted-foreground">{k}</dt>
                <dd className="flex items-center gap-3 text-[14px] font-semibold">
                  {v}
                  <Link href={`/platform/siteler/${site.org.id}/${tab}`} className="text-[13px] font-semibold text-primary-ink hover:underline">
                    {t('duzenle')}
                  </Link>
                </dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel title={t('yayinBilgisi')}>
          <dl className="grid gap-4 text-[14px] sm:grid-cols-3">
            <div>
              <dt className="text-[12.5px] text-muted-foreground">{t('canliSurum')}</dt>
              <dd className="mt-1 font-semibold">{site.version > 0 ? t('surum', { surum: site.version }) : t('varsayilanGorunum')}</dd>
            </div>
            <div>
              <dt className="text-[12.5px] text-muted-foreground">{t('sonYayin')}</dt>
              <dd className="mt-1 font-semibold">{site.publishedAt ? formatDate(site.publishedAt) : '—'}</dd>
            </div>
            <div>
              <dt className="text-[12.5px] text-muted-foreground">{t('sonTaslak')}</dt>
              <dd className="mt-1 font-semibold">{site.draftUpdatedAt ? formatDate(site.draftUpdatedAt) : '—'}</dd>
            </div>
          </dl>
        </Panel>
      </div>
      <div className="space-y-6">
        <Panel id="site-durumu" title={t('siteDurumu')} className="scroll-mt-24">
          <PanelSozluk moduller={SITE_AYAR_MODULLERI}>
            <SiteStatusForm orgId={site.org.id} status={site.status} message={site.maintenanceMessage} />
          </PanelSozluk>
        </Panel>
        <Panel title={t('nasilCalisir')}>
          <ol className="list-decimal space-y-1.5 pl-5 text-[13.5px] leading-relaxed text-muted-foreground">
            <li>{t('nasil.1')}</li>
            <li>{t('nasil.2')}</li>
            <li>{t('nasil.3')}</li>
            <li>{t('nasil.4')}</li>
          </ol>
          <p className="mt-3 text-[12.5px] text-muted-foreground">{t('nasilNotu')}</p>
        </Panel>
      </div>
    </div>
  );
}
