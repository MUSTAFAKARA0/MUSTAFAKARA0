'use client';

import { confirmSessionLeave } from '@/components/common/dirty-guard';
import Link from '@/components/common/intent-link';
import { NavProgress } from '@/components/common/nav-progress';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState, useSyncExternalStore, useTransition } from 'react';
import { BarChart3, Building, Building2, CalendarDays, CalendarRange, Check, ChevronDown, ChevronsUpDown, ExternalLink, FolderHeart, Globe, Home, Images, Inbox, KanbanSquare, KeyRound, LayoutDashboard, ListChecks, LogOut, MapPinned, Menu, Newspaper, Palette, Plus, Search, Settings2, ShieldCheck, SlidersHorizontal, Sparkles, Sun, UserCog, UserRound, Users, type LucideIcon } from 'lucide-react';
import { ThemeToggle } from '@/components/admin/theme-toggle';
import { Monogram } from '@/components/brand/logo';
import { Button } from '@/components/ui/button';
import { Dialog, DialogTrigger, SheetContent } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { signOut, switchOrganization } from '@/app/actions/auth';
import { cn } from '@/lib/utils';
import type { AdminIconKey, AdminNavItem, AdminNavSection } from '@/components/admin/nav-config';

/**
 * Ofis paneli kabuğu (APEX + SIGNATURE, 2027). White-label: yalnız ofisin adı ve logosu; KARAYS logosu/mavisi yoktur.
 *
 *   ┌──────┬──────────────┬──────────────────────────────────────────┐
 *   │ ray  │ menü sütunu  │ üst çubuk: arama · site · zil · tema · + │
 *   │ ofis │ ofis adı     ├──────────────────────────────────────────┤
 *   │ rengi│ bölümler     │ çalışma alanı (sayfa başlığı şeridi,     │
 *   │ bölüm│ (tüm         │ kartlar, tablolar)                       │
 *   │ atla │ bağlantılar) │                                          │
 *   │ hesap│              │                                          │
 *   └──────┴──────────────┴──────────────────────────────────────────┘
 *
 * - Ray: ofisin derin tonu (--pn-side-bg); ofis işareti, bölüm atlama düğmeleri (menü uzun: tek dokunuşla bölüme gider),
 *   en altta hesap menüsü. Menü sütunu açık yüzeydir; aktif öğe ofis renginde. Bütün bağlantılar tek <nav> içindedir
 *   (yetki/paket süzgeci nav-config.filterNav: kilitli öğe gösterilmez, bu kabuk süzgeci değiştirmez).
 * - Telefonda (< 1024 px) aynı ray + sütun soldan açılan sayfada; üst çubuk ofis işareti + adı, arama ikinci satırda.
 * - Hareket: kabukta yalnız CSS basma/hover geçişleri (panel.css; "hareketi azalt"ta kapalı). Sayfa içeriğinde açılışta bir kez
 *   GSAP girişi vardır (Reveal / CountUp, when="mount", ton ui; @/lib/motion/gsap) — kaydırmaya bağlı efekt yoktur.
 *   ScrollTrigger yalnız kaydırmalı kurulumda (useMotion { scroll: true }) ayrı parçadan yüklenir; panel onu hiç indirmez.
 */
const ICONS: Record<AdminIconKey, LucideIcon> = {
  dashboard: LayoutDashboard,
  today: Sun,
  tasks: ListChecks,
  matches: Sparkles,
  calendar: CalendarRange,
  design: Palette,
  listings: Building2,
  customers: Users,
  leads: Inbox,
  pipeline: KanbanSquare,
  appointments: CalendarDays,
  collections: FolderHeart,
  analytics: BarChart3,
  media: Images,
  regions: MapPinned,
  content: Newspaper,
  seo: Search,
  settings: SlidersHorizontal,
  users: UserCog,
  company: Building,
  security: ShieldCheck,
};

/** Ray düğmeleri: bölüm başlığına göre simge ve kısa ad (başlıksız ilk bölüm "Ofis") */
const SECTION_META: Record<string, { icon: LucideIcon; short: string }> = {
  '': { icon: Home, short: 'Ofis' },
  'Müşteri ilişkileri': { icon: Users, short: 'Müşteri' },
  // "Yalnız site ve ilan" kipinde bu bölümde yalnız Analitik kalır (nav-config.filterNav)
  Raporlar: { icon: BarChart3, short: 'Rapor' },
  'Web sitesi': { icon: Globe, short: 'Site' },
  Yönetim: { icon: Settings2, short: 'Yönetim' },
};

export interface ShellProps {
  nav: AdminNavSection[];
  /** logoUrl: ofisin yüklediği logo (Şirket ayarları); yoksa ad baş harfleri gösterilir */
  org: { id: string; name: string; logoUrl?: string | null };
  orgs: { id: string; name: string; roleLabel: string }[];
  user: { name: string; email: string; roleLabel: string };
  siteUrl: string | null;
  canCreateListing: boolean;
  passwordChangeRequired: boolean;
  /** Üst çubukta tema düğmesinin solu (bildirim zili) */
  headerExtra?: React.ReactNode;
  /** Menü öğesi yanında gösterilecek sayılar (ör. yeni talepler) */
  badges?: Record<string, number>;
  /** "Yalnız site ve ilan" kipi: arama yalnız ilanda */
  siteOnly?: boolean;
  children: React.ReactNode;
}

function isActive(item: AdminNavItem, pathname: string): boolean {
  const prefixes = item.match ?? [item.href];
  return prefixes.some((p) => (p === '/admin' ? pathname === '/admin' : pathname === p || pathname.startsWith(`${p}/`)));
}

const sectionKey = (s: AdminNavSection) => s.title ?? '';
const sectionId = (i: number, idPrefix: string) => `${idPrefix}-bolum-${i}`;

function SubLinks({ item, onNavigate }: { item: AdminNavItem; onNavigate?: () => void }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const current = `${pathname}${params.get('durum') ? `?durum=${params.get('durum')}` : ''}`;
  return (
    <ul className="pn-sub">
      {item.children?.map((child) => {
        const active = current === child.href;
        return (
          <li key={child.href}>
            <Link href={child.href} onClick={onNavigate} aria-current={active ? 'page' : undefined}>
              {child.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function NavList({ nav, badges, onNavigate, idPrefix }: { nav: AdminNavSection[]; badges?: Record<string, number>; onNavigate?: () => void; idPrefix: string }) {
  const pathname = usePathname();
  // Alt öğeler (durum süzgeçleri, ilan sekmeleriyle aynı) varsayılan kapalı; açma düğmesi ile gösterilir
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  return (
    <nav aria-label="Yönetim menüsü" className="pn-navlist">
      {nav.map((section, i) => (
        <div key={section.title ?? i} className="pn-navsec" id={sectionId(i, idPrefix)}>
          {section.title && <p className="pn-side-title">{section.title}</p>}
          <ul className="pn-navgroup">
            {section.items.map((item) => {
              const Icon = ICONS[item.icon];
              const active = isActive(item, pathname);
              const count = badges?.[item.href] ?? 0;
              const hasChildren = Boolean(item.children && item.children.length > 0);
              return (
                <li key={item.href} className="relative">
                  <Link href={item.href} onClick={onNavigate} aria-current={active && !hasChildren ? 'page' : undefined} data-active={active} className="pn-nav">
                    <Icon className="pn-nav__icon" aria-hidden />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {count > 0 && (
                      <span className="pn-count ks-num">
                        {count > 99 ? '99+' : count}
                        <span className="sr-only"> yeni</span>
                      </span>
                    )}
                    {hasChildren && <span className="w-9 shrink-0" aria-hidden />}
                  </Link>
                  {hasChildren && (
                    <button
                      type="button"
                      aria-expanded={Boolean(expanded[item.href])}
                      aria-label={`${item.label} alt menüsü`}
                      onClick={() => setExpanded((e) => ({ ...e, [item.href]: !e[item.href] }))}
                      className="pn-side-btn"
                    >
                      <ChevronDown className={cn('size-4 transition-transform', expanded[item.href] && 'rotate-180')} aria-hidden />
                    </button>
                  )}
                  {expanded[item.href] && hasChildren && (
                    <Suspense fallback={null}>
                      <SubLinks item={item} onNavigate={onNavigate} />
                    </Suspense>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function OrgMark({ org, size = 'md' }: { org: ShellProps['org']; size?: 'md' | 'sm' }) {
  return org.logoUrl ? (
    <span className={cn('pn-orglogo', size === 'sm' && 'pn-orglogo--sm')}>
      {/* eslint-disable-next-line @next/next/no-img-element -- marka görseli Storage'dan, sabit küçük kutu */}
      <img src={org.logoUrl} alt="" width={40} height={40} className="max-h-full max-w-full object-contain" />
    </span>
  ) : (
    <Monogram name={org.name} className={cn('pn-mono-mark', size === 'sm' ? 'size-10 text-[0.95rem]' : 'size-11 text-[1rem]')} />
  );
}

// Menü öğeleri sunucu eylemini doğrudan çağırır: menü seçimde kapanıp içeriğini
// kaldırdığı için içindeki bir <form> gönderilmeden DOM'dan çıkar ("form is not connected").
function OrgSwitcher({ org, orgs, userRole }: Pick<ShellProps, 'org' | 'orgs'> & { userRole: string }) {
  const [pending, startTransition] = useTransition();
  const trigger = (
    <span className="flex w-full items-center gap-2 px-3 py-2 text-left">
      {/* Ofis kimliği: ofis adı + kullanıcının rolü. Platform (KARAYS) markası burada yer almaz. */}
      <span className="min-w-0 flex-1">
        <span className="pn-side-name block truncate">{org.name}</span>
        <span className="pn-side-sub mt-0.5 block truncate">Ofis Yönetimi · {userRole}</span>
      </span>
      {orgs.length > 1 && <ChevronsUpDown className="pn-side-sub size-4 shrink-0" aria-hidden />}
    </span>
  );
  if (orgs.length <= 1) return <div className="pn-orghead">{trigger}</div>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="pn-side-trigger pn-orghead w-full" aria-label="Ofis değiştir">
        {trigger}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Ofisleriniz</DropdownMenuLabel>
        {orgs.map((o) => (
          <DropdownMenuItem
            key={o.id}
            disabled={pending}
            onSelect={() =>
              startTransition(async () => {
                if (!(await confirmSessionLeave())) return;
                const data = new FormData();
                data.set('orgId', o.id);
                await switchOrganization(data);
              })
            }
          >
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{o.name}</span>
              <span className="block text-[12px] text-muted-foreground">{o.roleLabel}</span>
            </span>
            {o.id === org.id && <Check className="!text-primary-ink" aria-hidden />}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserMenu({ user, siteUrl }: Pick<ShellProps, 'user' | 'siteUrl'>) {
  const [pending, startTransition] = useTransition();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="pn-rail__btn pn-rail__user" aria-label="Hesap menüsü" title={`${user.name} · ${user.roleLabel}`}>
        <span className="pn-avatar">{user.name.trim().charAt(0).toLocaleUpperCase('tr-TR') || '?'}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="right" className="w-64">
        <DropdownMenuLabel className="normal-case tracking-normal">
          <span className="block truncate text-[13px] font-semibold text-foreground">{user.name}</span>
          <span className="block truncate text-[12px] font-medium text-muted-foreground">{user.email}</span>
          <span className="block truncate text-[12px] font-medium text-muted-foreground">{user.roleLabel}</span>
        </DropdownMenuLabel>
        <DropdownMenuItem asChild>
          <Link href="/admin/hesap">
            <UserRound /> Hesabım
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href="/admin/hesap#sifre">
            <KeyRound /> Şifre değiştir
          </Link>
        </DropdownMenuItem>
        {siteUrl && (
          <DropdownMenuItem asChild>
            <a href={siteUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink /> Siteyi görüntüle
            </a>
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          destructive
          disabled={pending}
          onSelect={() =>
            startTransition(async () => {
              if (await confirmSessionLeave()) await signOut();
            })
          }
        >
          <LogOut /> {pending ? 'Çıkış yapılıyor…' : 'Çıkış yap'}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const NARROW = '(max-width: 639px)';
function subscribeNarrow(cb: () => void) {
  const mq = window.matchMedia(NARROW);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

function SearchBox({ className, id, siteOnly }: { className?: string; id: string; siteOnly?: boolean }) {
  // Dar ekranda sığan kısa yer tutucu (uzun metin kesilirdi); etiket ve arama davranışı aynıdır
  const narrow = useSyncExternalStore(subscribeNarrow, () => window.matchMedia(NARROW).matches, () => false);
  return (
    <form action="/admin/ara" method="get" role="search" className={cn('pn-search', className)}>
      <Search className="pn-search__icon" aria-hidden />
      <label htmlFor={id} className="sr-only">
        Panelde ara
      </label>
      <input id={id} name="q" type="search" placeholder={siteOnly ? 'İlan no veya başlık ara' : narrow ? 'İlan, müşteri, telefon ara' : 'İlan no, başlık, müşteri, telefon…'} maxLength={80} className="pn-input pn-search__input" />
    </form>
  );
}

/** Ray + menü sütunu (masaüstünde sabit, telefonda açılır sayfa içinde aynısı) */
function Sidebar({ nav, org, orgs, user, siteUrl, badges, onNavigate, idPrefix, listReady = true }: Pick<ShellProps, 'nav' | 'org' | 'orgs' | 'user' | 'siteUrl' | 'badges'> & { onNavigate?: () => void; idPrefix: string; listReady?: boolean }) {
  const pathname = usePathname();
  const activeSection = nav.findIndex((s) => s.items.some((it) => isActive(it, pathname)));
  const jump = (i: number) => {
    // Bölüme kaydırır ve odağı bölümün ilk bağlantısına verir (görünür, klavyeyle hemen kullanılabilir hedef)
    const section = document.getElementById(sectionId(i, idPrefix));
    if (!section) return;
    section.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    section.querySelector<HTMLAnchorElement>('a.pn-nav')?.focus({ preventScroll: true });
  };
  return (
    <div className="pn-sidebar">
      <div className="pn-rail">
        <span className="pn-rail__mark" title={org.name}>
          <OrgMark org={org} size="sm" />
        </span>
        <ul className="pn-rail__list" aria-label="Menü bölümleri">
          {nav.map((s, i) => {
            const meta = SECTION_META[sectionKey(s)] ?? { icon: Home, short: sectionKey(s) || 'Ofis' };
            const Icon = meta.icon;
            // Görünen kısa ad, okunan adda da geçer ("Site" ↔ "Web sitesi"): sesle kullanımda düğme görünen adıyla bulunur
            const title = s.title ?? 'Ofis';
            const name = title.startsWith(meta.short) ? title : `${meta.short}: ${title}`;
            return (
              <li key={sectionKey(s) || i}>
                <button type="button" className="pn-rail__btn" data-active={i === activeSection} aria-label={`${name} bölümüne git`} onClick={() => jump(i)}>
                  <Icon className="size-5" aria-hidden />
                  <span className="pn-rail__label" aria-hidden>
                    {meta.short}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <div className="pn-rail__foot">
          <UserMenu user={user} siteUrl={siteUrl} />
        </div>
      </div>
      <div className="pn-column">
        <OrgSwitcher org={org} orgs={orgs} userRole={user.roleLabel} />
        <div className="pn-side-scroll">
          {listReady && <NavList nav={nav} badges={badges} onNavigate={onNavigate} idPrefix={idPrefix} />}
        </div>
        {/* Hiyerarşi: ofis, KARAYS altyapısının müşterisidir (platform yönetimine erişim yoktur); logo yok, yalnız küçük not */}
        <p className="pn-side-sep pn-credit">KARAYS altyapısıyla çalışır</p>
      </div>
    </div>
  );
}

/**
 * Telefon menüsünün içi iki adımda çizilir: önce ray ve ofis adı (açılan sayfa hemen görünür), bağlantı listesi bir sonraki
 * karede. Yavaş telefonda ilk dokunuşun yanıtı kısalır. İlk odak yine "Kapat" düğmesindedir; liste gelince odak yer değiştirmez.
 */
function MobileSidebar(props: Omit<React.ComponentProps<typeof Sidebar>, 'listReady'>) {
  const [listReady, setListReady] = useState(false);
  useEffect(() => {
    let second = 0;
    const first = requestAnimationFrame(() => {
      second = requestAnimationFrame(() => setListReady(true));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, []);
  return <Sidebar {...props} listReady={listReady} />;
}

/** Telefon menüsü: açık/kapalı durumu burada tutulur; menü açılırken kabuğun geri kalanı (gizli masaüstü menüsü dahil) yeniden çizilmez */
function MobileMenu({ nav, org, orgs, user, siteUrl, badges }: Pick<ShellProps, 'nav' | 'org' | 'orgs' | 'user' | 'siteUrl' | 'badges'>) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <button type="button" className="pn-iconbtn inline-flex lg:hidden" aria-label="Menüyü aç">
          <Menu className="size-6" />
        </button>
      </DialogTrigger>
      <SheetContent side="left" title={org.name} description="Yönetim menüsü" hideHeader className="pn-sheet p-0 [&>div:nth-child(2)]:p-0">
        <div className="pn-side h-full">
          <MobileSidebar nav={nav} org={org} orgs={orgs} user={user} siteUrl={siteUrl} badges={badges} onNavigate={() => setOpen(false)} idPrefix="cep" />
        </div>
      </SheetContent>
    </Dialog>
  );
}

export function AdminShell({ nav, org, orgs, user, siteUrl, canCreateListing, passwordChangeRequired, badges, headerExtra, siteOnly, children }: ShellProps) {
  return (
    <NavProgress>
      <div className="pn-shell">
        <a
          href="#admin-icerik"
          className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-xl focus:bg-surface focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:shadow-md"
        >
          İçeriğe geç
        </a>
        <aside className="pn-side fixed inset-y-0 left-0 z-30 hidden lg:block">
          <Sidebar nav={nav} org={org} orgs={orgs} user={user} siteUrl={siteUrl} badges={badges} idPrefix="masa" />
        </aside>

        <header className="pn-top sticky top-0 z-20">
          <div className="pn-top__row">
            <MobileMenu nav={nav} org={org} orgs={orgs} user={user} siteUrl={siteUrl} badges={badges} />
            {/* Telefonda ofis kimliği (masaüstünde rayda ve menü sütununda) */}
            <Link href="/admin" className="pn-top__brand flex lg:hidden">
              <OrgMark org={org} size="sm" />
              <span className="pn-top__name" aria-hidden>
                {org.name}
              </span>
              {/* Dar telefonda görünen ad gizlenir; okunan ad her genişlikte aynıdır */}
              <span className="sr-only">{org.name} – Ofis Yönetimi</span>
            </Link>
            <SearchBox siteOnly={siteOnly} id="admin-search" className="hidden max-w-md min-w-0 flex-1 lg:flex" />
            <div className="ml-auto flex items-center gap-2">
              {siteUrl && (
                <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
                  <a href={siteUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink /> Siteyi gör
                  </a>
                </Button>
              )}
              {headerExtra}
              <ThemeToggle />
              {canCreateListing && (
                <Button asChild size="sm" className="max-sm:h-11 max-sm:min-w-11">
                  <Link href="/admin/ilanlar/yeni" aria-label="Yeni ilan">
                    <Plus /> <span className="hidden sm:inline">Yeni ilan</span>
                  </Link>
                </Button>
              )}
            </div>
          </div>
          {passwordChangeRequired && (
            <div className="pn-top__notice">
              Devam etmek için yeni şifrenizi belirleyin.{' '}
              <Link href="/admin/hesap#sifre" className="font-bold underline underline-offset-2">
                Şifreyi şimdi değiştir
              </Link>
            </div>
          )}
        </header>
        {/* Telefonda arama üst çubuğun altında tam genişlik (yapışkan değil; masaüstünde üst çubukta) */}
        <div className="pn-msearch lg:hidden">
          <SearchBox siteOnly={siteOnly} id="admin-search-cep" className="flex" />
        </div>

        <main id="admin-icerik" className="pn-main">
          {children}
        </main>
      </div>
    </NavProgress>
  );
}
