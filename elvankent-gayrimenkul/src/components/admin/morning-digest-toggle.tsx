'use client';

import { useState, useTransition } from 'react';
import { Switch } from '@/components/ui/form-controls';
import { toast } from '@/components/ui/toast';
import { setMorningDigest } from '@/app/actions/admin-digest';

/** P2-C2 · Sabah özeti aç / kapat (varsayılan kapalı). Paket yoksa ya da gönderim kapalıyken (sending) açılamaz; kapatma her zaman serbest. */
export function MorningDigestToggle({ initial, canEnable, sending }: { initial: boolean; canEnable: boolean; sending: boolean }) {
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  return (
    <Switch
      label="Sabah özeti e-postası"
      description={
        !canEnable && !on
          ? 'Sabah özeti Profesyonel ve Kurumsal paketlerde.'
          : !sending
            ? 'Yakında. Şu anda sabah özeti gönderilmiyor.'
            : 'Her sabah (yaklaşık 07:00–08:00, İstanbul) geciken ve bugünkü görevlerinizin, randevularınızın ve yeni taleplerin SAYILARI gönderilir. Müşteri adı, telefon ya da not içermez. İş yoksa e-posta gelmez.'
      }
      checked={on}
      disabled={!on && !(canEnable && sending)}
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
          toast.success(res.message ?? (next ? 'Sabah özeti açıldı.' : 'Sabah özeti kapatıldı.'));
        })
      }
    />
  );
}
