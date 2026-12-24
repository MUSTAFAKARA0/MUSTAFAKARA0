import { requireSiteTenant } from '@/site-config/load';

/** loading.tsx yanıtı 200 ile akıtmaya başlar; kapalı ofiste /en ve bilinmeyen kiracı burada, akıştan ÖNCE gerçek 404 olur */
export default async function Layout({ children, params }: LayoutProps<'/t/[tenant]/ilan/[slug]'>) {
  const { tenant, slug } = await params;
  await requireSiteTenant(tenant, `/ilan/${slug}`);
  return children;
}
