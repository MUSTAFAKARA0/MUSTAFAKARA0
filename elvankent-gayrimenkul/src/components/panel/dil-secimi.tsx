import { getT } from '#i18n';
import { DIL_ADLARI, LOCALES } from '@/i18n/cekirdek';
import { GIRIS_SAYFASI } from '@/i18n/tr/panel/giris-sayfasi';
import { cn } from '@/lib/utils';

/**
 * Giriş ve şifre sayfalarının dil seçicisi: düz form, JavaScript'siz de çalışır. Diller kendi adıyla; seçili dil
 * aria-pressed ile bildirilir. Dokunma alanı en az 44 px. `don`: seçimden sonra dönülecek panel adresi.
 */
export function PanelDilSecimi({ don }: { don: string }) {
  const t = getT(GIRIS_SAYFASI);
  return (
    <form method="post" action="/admin/dil" data-panel-dil>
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
            className={cn(
              'inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg px-2 text-[color:var(--pn-ink-2)] hover:text-[color:var(--pn-ink)]',
              dil === t.locale && 'font-bold underline decoration-2 underline-offset-[5px]',
            )}
          >
            {DIL_ADLARI[dil].ad}
          </button>
        ))}
      </div>
    </form>
  );
}
