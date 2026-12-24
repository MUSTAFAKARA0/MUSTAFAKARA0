import { getT } from '#i18n';
import { ABONELIK_SAYFASI } from '@/i18n/tr/panel/abonelik-sayfasi';
import { telHref, whatsappHref } from '@/lib/contact-links';
import type { PlatformContactInfo } from '@/modules/platform/public-contact';

/**
 * Ofis sahibine KARAYS'ın iletişim yolları (Platform › KARAYS ayarları; herkese açık profil). Yalnız kayıtlı alanlar gösterilir;
 * hiçbiri yoksa bölüm hiç çizilmez (uydurma adres ya da numara yazılmaz).
 */
export function PlatformContact({ contact }: { contact: PlatformContactInfo }) {
  const t = getT(ABONELIK_SAYFASI);
  const items = [
    { label: t('iletisim.eposta'), value: contact.email, href: contact.email ? `mailto:${contact.email}` : null },
    { label: t('iletisim.telefon'), value: contact.phone, href: telHref(contact.phone) },
    { label: t('iletisim.whatsapp'), value: contact.whatsapp, href: whatsappHref(contact.whatsapp) },
  ].filter((i): i is { label: string; value: string; href: string } => Boolean(i.value && i.href));
  if (items.length === 0) return null;
  return (
    <dl className="mt-3 space-y-1.5 border-t border-border pt-3 text-[13.5px]" data-testid="platform-contact">
      {items.map((i) => (
        <div key={i.label} className="flex flex-wrap justify-between gap-x-3">
          <dt className="text-muted-foreground">{i.label}</dt>
          <dd className="min-w-0">
            <a href={i.href} className="font-semibold break-all hover:underline">
              {i.value}
            </a>
          </dd>
        </div>
      ))}
    </dl>
  );
}
