'use client';

import { useT } from '#i18n';
import { vurgula } from '@/i18n/vurgula';
import { IKI_ADIM_KURALI } from '@/i18n/tr/panel/dogrulama-kurali';
import Link from '@/components/common/intent-link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { toast } from '@/components/ui/toast';
import { Switch } from '@/components/ui/form-controls';
import { setRequireAdminMfa } from '@/app/actions/mfa';

/** Sahip ve yöneticiler için iki adımlı doğrulama zorunluluğu (yalnızca ofis sahibi değiştirir) */
export function MfaPolicyToggle({ enabled, canChange, selfHasMfa }: { enabled: boolean; canChange: boolean; selfHasMfa: boolean }) {
  const t = useT(IKI_ADIM_KURALI);
  const router = useRouter();
  const [value, setValue] = useState(enabled);
  const [pending, setPending] = useState(false);
  return (
    <div className="space-y-3">
      <Switch
        checked={value}
        disabled={!canChange || pending || (!selfHasMfa && !value)}
        onCheckedChange={async (next) => {
          setPending(true);
          const res = await setRequireAdminMfa(next);
          setPending(false);
          if (!res.ok) return toast.error(res.error);
          setValue(next);
          toast.success(res.message ?? t('kaydedildi'));
          router.refresh();
        }}
        label={t('etiket')}
        description={t('aciklama')}
      />
      {!canChange && <p className="text-[12.5px] text-muted-foreground">{t('yalnizSahip')}</p>}
      {canChange && !selfHasMfa && !value && (
        <p className="text-[12.5px] text-muted-foreground">
          {vurgula(
            t('once', { baglanti: t('kurun') }),
            t('kurun'),
            <Link href="/admin/hesap#iki-adimli" className="font-semibold text-primary underline-offset-2 hover:underline">
              {t('kurun')}
            </Link>,
          )}
        </p>
      )}
    </div>
  );
}
