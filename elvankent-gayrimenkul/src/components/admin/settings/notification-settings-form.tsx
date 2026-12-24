'use client';

import { useT } from '#i18n';
import { AYAR_FORMLARI } from '@/i18n/tr/panel/ayar-formlari';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { Plus, Save, Send, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Field, Input, Switch } from '@/components/ui/form-controls';
import { saveNotificationSettings, sendTestNotification } from '@/app/actions/admin-settings';

const MAX = 5;

export function NotificationSettingsForm({
  initial,
  fallbackEmail,
  emailReady,
}: {
  initial: { notify_new_lead: boolean; emails: string[] };
  /** Adres girilmezse bildirimlerin gideceği şirket e-postası */
  fallbackEmail: string | null;
  /** Sunucuda e-posta sağlayıcısı yapılandırılmış mı */
  emailReady: boolean;
}) {
  const t = useT(AYAR_FORMLARI);
  const router = useRouter();
  const [enabled, setEnabled] = useState(initial.notify_new_lead);
  const [emails, setEmails] = useState<string[]>(initial.emails.length ? initial.emails : ['']);
  const [pending, setPending] = useState<'save' | 'test' | null>(null);

  const update = (i: number, value: string) => setEmails((list) => list.map((e, j) => (j === i ? value : e)));

  return (
    <form
      className="space-y-5"
      onSubmit={async (e) => {
        e.preventDefault();
        setPending('save');
        const res = await saveNotificationSettings({ notify_new_lead: enabled, emails: emails.map((x) => x.trim()).filter(Boolean) });
        setPending(null);
        if (!res.ok) return toast.error(res.fieldErrors?.emails?.[0] ?? res.error);
        toast.success(res.message ?? t('kaydedildi'));
        router.refresh();
      }}
    >
      <Switch
        checked={enabled}
        onCheckedChange={setEnabled}
        label={t('yeniTaleptePosta')}
        description={t('yeniTalepteAciklama')}
      />
      <Field
        label={t('adresler')}
        htmlFor="notify-email-0"
        hint={fallbackEmail ? t('adreslerIpucu', { n: MAX, adres: fallbackEmail }) : t('adreslerIpucuBos', { n: MAX })}
      >
        <ul className="space-y-2">
          {emails.map((value, i) => (
            <li key={i} className="flex gap-2">
              <Input
                id={`notify-email-${i}`}
                type="email"
                inputMode="email"
                autoComplete="email"
                aria-label={t('adresAdi', { n: i + 1 })}
                value={value}
                onChange={(e) => update(i, e.target.value)}
                placeholder={t('adresOrnek')}
                maxLength={160}
              />
              {emails.length > 1 && (
                <Button type="button" variant="ghost" size="icon" aria-label={t('adresKaldir', { n: i + 1 })} onClick={() => setEmails((l) => l.filter((_, j) => j !== i))}>
                  <X />
                </Button>
              )}
            </li>
          ))}
        </ul>
        {emails.length < MAX && (
          <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => setEmails((l) => [...l, ''])}>
            <Plus /> {t('adresEkle')}
          </Button>
        )}
      </Field>
      {!emailReady && (
        <p className="rounded-xl bg-warning-soft p-3 text-[13px] leading-relaxed text-warning">
          {t('epostaHazirDegil')}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={pending !== null}>
          <Save /> {pending === 'save' ? t('kaydediliyor') : t('bildirimleriKaydet')}
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={pending !== null || !emailReady}
          onClick={async () => {
            setPending('test');
            const res = await sendTestNotification();
            setPending(null);
            if (!res.ok) return toast.error(res.error);
            toast.success(res.message ?? t('gonderildi'));
            router.refresh();
          }}
        >
          <Send /> {pending === 'test' ? t('gonderiliyor') : t('testGonder')}
        </Button>
      </div>
    </form>
  );
}
