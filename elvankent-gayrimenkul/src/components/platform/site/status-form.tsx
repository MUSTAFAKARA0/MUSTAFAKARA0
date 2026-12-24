'use client';

import { useT } from '#i18n';
import { SITE_AYAR_FORMLARI } from '@/i18n/tr/konsol/site-ayar-formlari';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Field, Select, Textarea } from '@/components/ui/form-controls';
import { setSiteStatus } from '@/app/actions/site-builder';
import type { SiteStatus } from '@/site-config/schema';

/** Site durumu: yayında · bakım modu · yayında değil (ofis paneli her durumda çalışır) */
export function SiteStatusForm({ orgId, status, message }: { orgId: string; status: SiteStatus; message: string | null }) {
  const t = useT(SITE_AYAR_FORMLARI);
  const router = useRouter();
  const [value, setValue] = useState<SiteStatus>(status);
  const [text, setText] = useState(message ?? '');
  const [pending, setPending] = useState(false);
  const [, startTransition] = useTransition();
  const dirty = value !== status || text !== (message ?? '');
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        const res = await setSiteStatus(orgId, { status: value, message: text });
        setPending(false);
        if (!res.ok) return void toast.error(res.error);
        toast.success(res.message ?? t('kaydedildi'));
        startTransition(() => router.refresh());
      }}
    >
      <Field label={t('siteDurumu')} htmlFor="site-status" hint={t('siteDurumuIpucu')}>
        <Select id="site-status" value={value} onChange={(e) => setValue(e.target.value as SiteStatus)}>
          <option value="active">{t('durum.active')}</option>
          <option value="maintenance">{t('durum.maintenance')}</option>
          <option value="draft">{t('durum.draft')}</option>
        </Select>
      </Field>
      {value !== 'active' && (
        <Field label={t('mesaj')} htmlFor="site-message" optional>
          <Textarea id="site-message" rows={3} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('mesajOrnek')} />
        </Field>
      )}
      <Button type="submit" size="sm" loading={pending} disabled={!dirty}>
        {t('durumuKaydet')}
      </Button>
    </form>
  );
}
