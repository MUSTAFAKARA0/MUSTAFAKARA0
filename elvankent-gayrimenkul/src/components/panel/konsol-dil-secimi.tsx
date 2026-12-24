import { useT } from '#i18n';
import { DIL_ADLARI, LOCALES } from '@/i18n/cekirdek';
import { KONSOL_KABUK } from '@/i18n/tr/konsol/kabuk';
import { cn } from '@/lib/utils';

/** Konsolun dil seçicisi: düz form, JavaScript'siz de çalışır; dokunma alanı en az 44 px. `don`: seçimden sonra dönülecek ekran. */
export function KonsolDilSecimi({ don, className }: { don: string; className?: string }) {
  const t = useT(KONSOL_KABUK);
  return (
    <form method="post" action="/platform/dil" data-konsol-dil className={className}>
      <input type="hidden" name="don" value={don} />
      <div role="group" aria-label={t('dilSecimi')} className="flex items-center">
        {LOCALES.map((dil) => (
          <button
            key={dil}
            type="submit"
            name="dil"
            value={dil}
            lang={dil}
            aria-pressed={dil === t.locale}
            className={cn('inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2 text-[13.5px] hover:underline', dil === t.locale && 'font-bold underline decoration-2 underline-offset-[5px]')}
          >
            {DIL_ADLARI[dil].ad}
          </button>
        ))}
      </div>
    </form>
  );
}
