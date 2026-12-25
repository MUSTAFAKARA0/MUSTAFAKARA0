import { ActionButton } from '@/components/panel/action-controls';
import { Badge } from '@/components/ui/badge';
import { setOrganizationSiteOnly } from '@/app/actions/platform';

/**
 * Konsol › Organizasyon › "Yalnız site ve ilan": ofis bazında açılır (varsayılan kapalı). Karar veritabanındadır
 * (platform_set_site_only): kayıt varsa açmaz, hiçbir kayıt silmez, işlem kaydı yazar. Geçiş uygulanmamışsa düğme yoktur.
 */
export function SiteOnlyCard({ orgId, orgName, available, enabled }: { orgId: string; orgName: string; available: boolean; enabled: boolean }) {
  return (
    <div className="space-y-3 text-[13.5px]" data-testid="site-only" data-state={!available ? 'unavailable' : enabled ? 'on' : 'off'}>
      {!available ? (
        <p className="text-muted-foreground">Bu kip henüz kullanılamıyor: veritabanı güncellemesi uygulanmamış.</p>
      ) : (
        <>
          <Badge variant={enabled ? 'warning' : 'neutral'}>{enabled ? 'Açık' : 'Kapalı'}</Badge>
          <p className="text-muted-foreground">
            {enabled
              ? 'Müşteri, talep, eşleşme, sunum, randevu ve görev kapalı. Sitede form yerine telefon ve WhatsApp düğmesi var. İlanın gizli adres notu ve ilan görüntülenmesi kaydedilmez.'
              : 'Açılırsa ofis yalnız site ve ilan için çalışır: müşteri bölümleri, ziyaretçi formları ve görüntülenme sayacı kapanır, telefon ve WhatsApp düğmesi kalır. Ofiste müşteri kaydı varsa açılmaz.'}
          </p>
          <ActionButton
            action={async () => {
              'use server';
              return setOrganizationSiteOnly(orgId, !enabled);
            }}
            confirm={
              enabled
                ? { title: `${orgName}: müşteri bölümleri açılsın mı?`, description: 'Ofis yeniden müşteri ve talep kaydedebilir; sitedeki formlar açılır ve ziyaretçiden kişisel veri toplanmaya başlar.', confirmLabel: 'Müşteri bölümlerini aç' }
                : { title: `${orgName}: yalnız site ve ilan kipine alınsın mı?`, description: 'Müşteri, talep, eşleşme, sunum, randevu, görev, sitedeki formlar ve görüntülenme sayacı kapanır. Hiçbir kayıt silinmez; ofiste kayıt varsa işlem yapılmaz.', confirmLabel: 'Kipi aç' }
            }
          >
            {enabled ? 'Kipi kapat' : 'Kipi aç'}
          </ActionButton>
        </>
      )}
    </div>
  );
}
