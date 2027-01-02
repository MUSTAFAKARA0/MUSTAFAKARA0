import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import Link from '@/components/common/intent-link';
import { AuthCard } from '@/components/panel/auth-card';
import { PlatformAuthCard } from '@/components/panel/platform-auth-card';
import { Button } from '@/components/ui/button';
import { createSessionClient } from '@/lib/supabase/server';
import { openSessionUser } from '@/platform/auth/account-link';
import { getSessionScope, getSessionUser } from '@/platform/auth/session';

// same-origin: adres başka siteye gönderilmez, düğmenin isteği de bu siteden geldiğini taşıyabilir
export const metadata: Metadata = { title: 'Hesap değişikliğini onaylayın', referrer: 'same-origin' };

const FIELDS = ['code', 'token_hash', 'type', 'next'] as const;

/** Açık oturum varken başka hesabın e-posta bağlantısı açıldı: kod henüz kullanılmadı, oturum yalnız düğmeyle değişir */
export default async function ConfirmAccountPage({ searchParams }: PageProps<'/admin/auth/onay'>) {
  const params = await searchParams;
  const fields = FIELDS.flatMap((name) => {
    const value = params[name];
    return typeof value === 'string' && value ? [[name, value] as const] : [];
  });
  const session = await getSessionUser();
  if (!fields.some(([name]) => name === 'code' || name === 'token_hash')) redirect('/admin/giris');
  // Oturum bu arada kapandıysa soracak bir şey yok: bağlantı olağan yoldan açılır. Oturum okunamadıysa hata ekranı çıkar
  if (!session && (await openSessionUser(await createSessionClient()))) throw new Error('Oturum okunamadı');
  if (!session) redirect(`/admin/auth/callback?${new URLSearchParams(fields.map(([name, value]) => [name, value]))}`);

  const Card = params.next === '/platform/sifre-yenile' ? PlatformAuthCard : AuthCard;
  const stay = (await getSessionScope()) === 'platform' ? '/platform' : '/admin';
  return (
    <Card title="Başka bir hesaba geçilsin mi?" description={session.user.email ? `Açık oturum: ${session.user.email}` : undefined}>
      <form method="post" action="/admin/auth/callback" className="space-y-5" data-testid="account-switch">
        {fields.map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <p className="text-sm leading-relaxed text-muted-foreground">
          Açtığınız bağlantı başka bir hesaba ait olabilir. Devam ederseniz bu tarayıcıdaki oturum bağlantının hesabına geçer. Bağlantıyı siz istemediyseniz devam etmeyin.
        </p>
        <div className="space-y-2.5">
          <Button type="submit" className="w-full">
            Devam et
          </Button>
          <Link href={stay} className="block py-2.5 text-center text-sm font-semibold text-primary-ink hover:underline">
            Açık oturumda kal
          </Link>
        </div>
      </form>
    </Card>
  );
}
