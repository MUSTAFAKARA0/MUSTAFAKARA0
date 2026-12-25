import { Phone } from 'lucide-react';
import { WhatsAppIcon } from '@/components/common/brand-icons';
import { Button } from '@/components/ui/button';
import { formatPhoneDisplay } from '@/lib/format';
import { telHref, whatsappHref } from '@/lib/contact-links';
import type { Tenant } from '@/platform/tenant/tenant';

/** Ofisin yayımladığı telefon ve WhatsApp bağlantısı (yoksa ya da numara geçersizse null) */
export function officeContact(tenant: Tenant, message: string) {
  const s = tenant.settings;
  return {
    tel: telHref(s.phone),
    phoneLabel: s.phone ? formatPhoneDisplay(s.phone) : null,
    whatsapp: tenant.site.overrides.whatsapp === false ? null : whatsappHref(s.whatsapp ?? s.phone, message),
  };
}

/**
 * "Yalnız site ve ilan" kipinde formun yerine geçen kutu: ziyaretçi ofise kendisi ulaşır, sitede kişisel veri istenmez.
 * Çağıran, telefon da WhatsApp da yoksa kutuyu hiç çizmez.
 */
export function DirectContact({ title, text, contact }: { title: string; text: string; contact: ReturnType<typeof officeContact> }) {
  return (
    <div data-testid="direct-contact">
      <h2 className="font-display text-[1.75rem] leading-tight">{title}</h2>
      <p className="mt-2 text-[15px] leading-relaxed text-muted-foreground">{text}</p>
      <div className="mt-6 grid gap-2.5 sm:max-w-sm">
        {contact.whatsapp && (
          <Button asChild variant="whatsapp" size="lg" className="w-full">
            <a href={contact.whatsapp} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon className="size-5" /> WhatsApp&apos;tan yazın
            </a>
          </Button>
        )}
        {contact.tel && (
          <Button asChild variant="outline" size="lg" className="w-full">
            <a href={contact.tel}>
              <Phone /> <span className="numeric">Arayın: {contact.phoneLabel}</span>
            </a>
          </Button>
        )}
      </div>
    </div>
  );
}
