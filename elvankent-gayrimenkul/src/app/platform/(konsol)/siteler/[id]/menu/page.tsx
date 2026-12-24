import type { Metadata } from 'next';
import { NavigationForm } from '@/components/site-editor/structure-forms';
import { defaultNavigation } from '@/site-config/defaults';
import { getSiteOr404 } from '@/modules/platform/sites';
import { requireSuperAdminPage } from '@/platform/auth/session';

export const metadata: Metadata = { title: 'Menü · Web Sitesi' };

export default async function Page({ params }: PageProps<'/platform/siteler/[id]/menu'>) {
  const session = await requireSuperAdminPage();
  const site = await getSiteOr404(session, (await params).id);
  return <NavigationForm initial={site.draft.navigation} defaults={defaultNavigation()} english={site.draft.header.languages.includes('en')} />;
}
