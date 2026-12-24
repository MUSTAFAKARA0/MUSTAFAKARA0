'use client';

import { useT } from '#i18n';
import { toast } from '@/components/ui/toast';
import { Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { DIL_ADLARI, type Locale } from '@/i18n/cekirdek';
import { SECKI_FORMU } from '@/i18n/tr/panel/secki-formu';

export function CopyLinkButton({ url, dil }: { url: string; /** Aynı sunumun başka dildeki bağlantısı: düğmede dilin adı yazar */ dil?: Locale }) {
  const t = useT(SECKI_FORMU);
  return (
    <Button
      size="xs"
      variant="outline"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(url);
          toast.success(t('kopyalandi'));
        } catch {
          toast.error(t('kopyalanamadi'));
        }
      }}
    >
      <Copy /> {dil ? t('baglantiyiKopyalaDil', { dil: DIL_ADLARI[dil].ad }) : t('baglantiyiKopyala')}
    </Button>
  );
}
