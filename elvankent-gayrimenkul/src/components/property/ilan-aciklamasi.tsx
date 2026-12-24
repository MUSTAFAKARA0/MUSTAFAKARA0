import { useT } from '#i18n';
import { useIlanMetniDili } from '@/components/property/use-ilan-metni-dili';
import { ILAN_DETAY } from '@/i18n/tr/site/ilan-detay';

/** İlan açıklaması (bütün detay düzenlerinde ortak); çevirisi yoksa üstünde "açıklama Türkçedir" notu çıkar */
export function IlanAciklamasi({ metin, className }: { metin: string; className: string }) {
  const t = useT(ILAN_DETAY);
  const dil = useIlanMetniDili();
  return (
    <>
      {dil && <p className="mb-4 text-sm text-muted-foreground">{t('aciklamaTurkce')}</p>}
      <div className={className} lang={dil}>
        {metin}
      </div>
    </>
  );
}
