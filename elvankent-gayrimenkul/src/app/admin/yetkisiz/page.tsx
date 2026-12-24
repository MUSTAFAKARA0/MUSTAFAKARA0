import { vurgula } from '@/i18n/vurgula';
import { GIRIS_SAYFASI } from '@/i18n/tr/panel/giris-sayfasi';
import { YETKILER } from '@/i18n/tr/panel/yetkiler';
import Link from '@/components/common/intent-link';
import { ShieldAlert } from 'lucide-react';
import { RealOfficeScope } from '@/components/common/real-office-scope';
import { Button } from '@/components/ui/button';
import { firstParam } from '@/lib/utils';
import { panelBasligi, panelCevirici } from '@/platform/auth/panel-dili';
import { PERMISSIONS } from '@/platform/auth/permissions';
import { getOrgContext } from '@/platform/auth/session';

export const generateMetadata = panelBasligi(GIRIS_SAYFASI, 'yetki.sayfa');

export default async function ForbiddenPage({ searchParams }: PageProps<'/admin/yetkisiz'>) {
  const cevir = await panelCevirici();
  const [t, tYetki] = [cevir(GIRIS_SAYFASI), cevir(YETKILER)];
  const permission = firstParam((await searchParams).izin);
  const bilinen = PERMISSIONS.find((p) => p === permission);
  const label = permission === 'platform' ? tYetki('platform') : bilinen && tYetki(`yetki.${bilinen}`);
  const ctx = await getOrgContext();
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <RealOfficeScope orgId={ctx?.org.id} />
      <div className="max-w-md text-center">
        <ShieldAlert className="mx-auto size-12 text-warning" aria-hidden />
        <h1 className="mt-4 font-display text-2xl">{t('yetki.baslik')}</h1>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {label ? (
            vurgula(t('yetki.gerekli', { yetki: label }), label, <strong className="text-foreground">{label}</strong>)
          ) : (
            t('yetki.rol')
          )}
        </p>
        <Button asChild className="mt-6">
          <Link href="/admin">{t('paneleDon')}</Link>
        </Button>
      </div>
    </main>
  );
}
