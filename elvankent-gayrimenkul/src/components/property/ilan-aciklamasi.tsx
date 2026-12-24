import { useT } from '#i18n';
import { ILAN_DETAY } from '@/i18n/tr/site/ilan-detay';

/** İlan açıklaması (bütün detay düzenlerinde ortak); çevirisi yoksa üstünde "açıklama Türkçedir" notu çıkar */
export function IlanAciklamasi({ metin, dil, className }: { metin: string; dil: 'tr' | undefined; className: string }) {
  const t = useT(ILAN_DETAY);
  return (
    <>
      {dil && <p className="mb-4 text-sm text-muted-foreground">{t('aciklamaTurkce')}</p>}
      <div className={className} lang={dil}>
        {metin}
      </div>
    </>
  );
}
