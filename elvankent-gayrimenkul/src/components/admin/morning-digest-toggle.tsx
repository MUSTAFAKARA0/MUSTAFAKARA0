'use client';

import { useT } from '#i18n';
import { AYAR_FORMLARI } from '@/i18n/tr/panel/ayar-formlari';
import { useState, useTransition } from 'react';
import { Switch } from '@/components/ui/form-controls';
import { toast } from '@/components/ui/toast';
import { setMorningDigest } from '@/app/actions/admin-digest';

/** P2-C2 · Sabah özeti aç / kapat (varsayılan kapalı). Paket yoksa açma kapalı; kapatma her zaman serbest. */
export function MorningDigestToggle({ initial, canEnable }: { initial: boolean; canEnable: boolean }) {
  const t = useT(AYAR_FORMLARI);
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <Switch
      label={t('ozet')}
      description={
        canEnable || on
          ? t('ozetAciklama')
          : t('ozetPaket')
      }
      checked={on}
      disabled={!on && !canEnable}
      onCheckedChange={(next) =>
        // İşlem sürerken odak kaybolmasın diye düğme devre dışı bırakılmaz; ikinci tıklama yok sayılır
        !pending &&
        start(async () => {
          const prev = on;
          setOn(next);
          const res = await setMorningDigest(next);
          if (!res.ok) {
            setOn(prev);
            toast.error(res.error);
            return;
          }
          toast.success(res.message ?? (next ? t('ozetAcildi') : t('ozetKapatildi')));
        })
      }
    />
  );
}
