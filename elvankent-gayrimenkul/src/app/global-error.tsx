'use client';

import { useEffect, useState } from 'react';
import { reportClientError } from '@/modules/monitoring/client';
import './globals.css';

// i18n-disi: kök düzen düştüğü için sözlük sağlayıcısı yoktur; iki dilin metni burada durur
const METIN = { tr: ['Site şu anda yanıt veremiyor', 'Kısa süre içinde tekrar deneyin. Anlayışınız için teşekkür ederiz.', 'Tekrar dene'], en: ['The site is not responding right now', 'Please try again shortly. Thank you for your patience.', 'Try again'] } as const;

/** Kök düzeyde (yerleşim dahil) çöken durumlar için son savunma hattı */
export default function GlobalError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  // Düşen sayfanın dili: bu ekran çizilirken belge hâlâ onundur
  const [dil] = useState<'tr' | 'en'>(() => (typeof document !== 'undefined' && document.documentElement.lang === 'en' ? 'en' : 'tr'));
  const [baslik, aciklama, tekrar] = METIN[dil];
  useEffect(() => {
    if (!error.digest) reportClientError(error, 'boundary');
  }, [error]);
  return (
    <html lang={dil}>
      <body className="flex min-h-dvh items-center justify-center bg-background p-6 font-sans text-foreground">
        <div className="max-w-md text-center">
          <p className="font-display text-6xl text-primary/20" aria-hidden>
            500
          </p>
          <h1 className="mt-4 text-2xl font-bold">{baslik}</h1>
          <p className="mt-3 text-muted-foreground">{aciklama}</p>
          <button
            type="button"
            onClick={reset}
            className="mt-6 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-fg hover:bg-primary-hover"
          >
            {tekrar}
          </button>
        </div>
      </body>
    </html>
  );
}
