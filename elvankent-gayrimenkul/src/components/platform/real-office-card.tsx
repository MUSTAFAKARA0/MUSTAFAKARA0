import { Badge } from '@/components/ui/badge';
import { RealOfficeControl } from '@/components/platform/real-office-control';
import { showsDemoNotice } from '@/lib/site-env';
import { PLAN_AAL2_REQUIRED } from '@/modules/billing/subscription-term';
import { realOfficeState } from '@/modules/platform/real-office';
import type { SessionUser } from '@/platform/auth/session';

/**
 * Konsol › Ofis › "Gerçek ofis": demo ortamında şeridi yalnız bu ofiste kapatır (varsayılan: işaretli değil). Karar
 * veritabanındadır (platform_set_real_office): süper yönetici, iki adımlı doğrulama, kısa ad onayı, işlem kaydı.
 */
export async function RealOfficeCard({ session, org }: { session: SessionUser; org: { id: string; name: string; slug: string; is_default: boolean } }) {
  const state = await realOfficeState(session, org.id);
  const on = state === 'on';
  return (
    <div className="space-y-3 text-[13.5px]" data-testid="real-office" data-state={state}>
      {state === 'unavailable' ? (
        <p className="text-muted-foreground">Bu düğme henüz kullanılamıyor: veritabanı güncellemesi uygulanmamış.</p>
      ) : state === 'unreadable' ? (
        <p className="text-muted-foreground">İşaretin durumu okunamadı. Sayfayı yenileyin; hiçbir şey değişmedi.</p>
      ) : state === 'fictional' ? (
        <>
          <Badge variant="neutral">Kurgusal ofis</Badge>
          <p className="text-muted-foreground">Bu ofis örnek veriyle kuruldu ve gerçek kişilere e-posta göndermez. Gerçek ofis diye işaretlenemez.</p>
        </>
      ) : (
        <>
          <Badge variant={on ? 'success' : 'neutral'}>{on ? 'Gerçek ofis' : 'İşaretli değil'}</Badge>
          <p className="text-muted-foreground">
            {on
              ? '“DEMO ORTAMI” şeridi bu ofisin sitesinde ve panelinde kapalı. Öteki ofislerde görünür.'
              : 'İşaretlenirse “DEMO ORTAMI” şeridi yalnız bu ofisin sitesinde ve panelinde kapanır.'}
          </p>
          <p className="rounded-xl bg-surface-muted px-3 py-2.5">
            <strong className="font-semibold">Değişmez:</strong> ilanların üstündeki DEMO etiketi ve sitenin arama motorlarına kapalı olması (noindex). İşaret bunları kaldırmaz.
          </p>
          {!showsDemoNotice() && <p className="text-muted-foreground">Bu kurulumda demo şeridi zaten hiç görünmez; işaretin görünür bir etkisi olmaz.</p>}
          {org.is_default && <p className="text-warning">Ortak panel girişi bu ofise aittir: işaretlenince şerit o giriş sayfasında da görünmez.</p>}
          {session.mfa.aal === 'aal2' ? (
            <RealOfficeControl orgId={org.id} orgName={org.name} slug={org.slug} marked={on} />
          ) : (
            <p data-testid="real-office-aal2" className="text-warning">
              {PLAN_AAL2_REQUIRED}
            </p>
          )}
        </>
      )}
    </div>
  );
}
