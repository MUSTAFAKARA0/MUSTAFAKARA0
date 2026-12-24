'use client';

import Link from '@/components/common/site-link';
import { useEffect } from 'react';
import { RotateCcw } from 'lucide-react';
import { useT } from '#i18n';
import { Button } from '@/components/ui/button';
import { HATA } from '@/i18n/tr/site/hata';
import { reportClientError } from '@/modules/monitoring/client';

export default function TenantError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT(HATA);
  useEffect(() => {
    console.error(error);
    // digest'li hatalar sunucuda oluşmuştur ve orada zaten raporlanmıştır
    if (!error.digest) reportClientError(error, 'boundary');
  }, [error]);
  return (
    <div role="alert" className="container-page flex flex-col items-center py-24 text-center">
      <h1 className="font-display text-display-lg">{t('baslik')}</h1>
      <p className="mt-4 max-w-md text-muted-foreground">
        {t('aciklama')}
      </p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <Button onClick={reset}>
          <RotateCcw /> {t('tekrarDene')}
        </Button>
        <Button asChild variant="outline">
          <Link href="/">{t('anaSayfayaDon')}</Link>
        </Button>
      </div>
      {error.digest && <p className="mt-6 text-xs text-muted-foreground">{t('hataKodu', { kod: error.digest })}</p>}
    </div>
  );
}
