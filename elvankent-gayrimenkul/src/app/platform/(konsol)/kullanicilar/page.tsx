import { getT } from '#i18n';
import { KONSOL_SAYFALARI } from '@/i18n/tr/konsol/sayfalar';
import { Search, Users } from 'lucide-react';
import { AdminPageHeader, EmptyPanel, Panel, TableWrap, td, Th } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/form-controls';
import { getFormat } from '@/hooks/use-format';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { ROLLER } from '@/i18n/tr/panel/roller';
import { vurgula } from '@/i18n/vurgula';
import { cn, firstParam } from '@/lib/utils';
import { type OrgRole } from '@/platform/auth/permissions';
import { konsolBasligi, konsolDili } from '@/platform/auth/panel-dili';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const generateMetadata = konsolBasligi(KONSOL_SAYFALARI, 'kullanicilar.baslik');

type Membership = { organization: string; slug: string; role: OrgRole; status: string };

export default async function PlatformUsersPage({ searchParams }: PageProps<'/platform/kullanicilar'>) {
  await konsolDili();
  const t = getT(KONSOL_SAYFALARI);
  const { formatDate, formatRelativeDate } = getFormat();
  const roller: Partial<Record<string, string>> = etiketHaritasi(ROLLER, 'rol', getT(ROLLER));
  const session = await requireSuperAdminPage();
  const raw = (firstParam((await searchParams).q) ?? '').trim().slice(0, 80);
  const q = raw.replace(/[%_\\]/g, '');
  const { data, error } = await session.supabase.rpc('platform_users', { p_search: q.length >= 2 ? q : (null as unknown as string), p_limit: 200 });
  const users = data ?? [];

  return (
    <>
      <AdminPageHeader title={t('kullanicilar.baslik')} description={t('kullanicilar.aciklama')} />
      <Panel bodyClassName="p-0 sm:p-0">
        <form action="/platform/kullanicilar" role="search" className="relative border-b border-border p-4 sm:px-6">
          <Search className="pointer-events-none absolute top-1/2 left-7 size-4 -translate-y-1/2 text-muted-foreground sm:left-9" aria-hidden />
          <label htmlFor="pu-q" className="sr-only">
            {t('kullanicilar.ara')}
          </label>
          <Input id="pu-q" name="q" defaultValue={raw} placeholder={t('kullanicilar.ara')} className="h-10 pl-10" />
        </form>
        {error ? (
          <EmptyPanel icon={Users} title={t('kullanicilar.yuklenemedi')} />
        ) : users.length === 0 ? (
          <EmptyPanel icon={Users} title={t('kullanicilar.bos')} />
        ) : (
          <TableWrap caption={t('kullanicilar.tablo')} zebra className="[&_table]:min-w-[860px]">
            <thead className="border-b border-border bg-surface-muted/50">
              <tr>
                <Th>{t('kullanicilar.sutunKullanici')}</Th>
                <Th>{t('kullanicilar.sutunUyelik')}</Th>
                <Th>{t('kullanicilar.sutunGiris')}</Th>
                <Th>{t('kullanicilar.sutunKayit')}</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {users.map((u) => {
                const memberships = (u.memberships as Membership[]) ?? [];
                return (
                  <tr key={u.user_id}>
                    <td className={cn(td, 'max-w-72')}>
                      <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                        <span className="truncate">{u.full_name || '—'}</span>
                        {u.is_super_admin && <Badge variant="accent-soft">{t('kullanicilar.superAdmin')}</Badge>}
                      </p>
                      <p className="truncate text-[12.5px] text-muted-foreground">{u.email}</p>
                    </td>
                    <td className={td}>
                      {memberships.length === 0 ? (
                        <span className="text-[13px] text-muted-foreground">{t('kullanicilar.uyelikYok')}</span>
                      ) : (
                        <ul className="space-y-0.5 text-[13px]">
                          {memberships.map((m) => (
                            <li key={m.slug}>
                              <span className="font-medium">{m.organization}</span>
                              <span className="text-muted-foreground">
                                {' '}
                                · {roller[m.role] ?? m.role}
                                {m.status !== 'active' && ` · ${t('kullanicilar.devreDisi')}`}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </td>
                    <td className={cn(td, 'whitespace-nowrap text-muted-foreground')}>{u.last_sign_in_at ? formatRelativeDate(u.last_sign_in_at) : t('kullanicilar.hic')}</td>
                    <td className={cn(td, 'whitespace-nowrap text-muted-foreground')}>{formatDate(u.created_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
        <p className="border-t border-border px-6 py-3 text-[12.5px] text-muted-foreground">
          {vurgula(t('kullanicilar.not', { komut: 'npm run create-admin' }), 'npm run create-admin', <code>npm run create-admin</code>)}{/* i18n-disi: komut */}
        </p>
      </Panel>
    </>
  );
}
