'use client';

import { useT } from '#i18n';
import { SITE_AYAR_FORMLARI } from '@/i18n/tr/konsol/site-ayar-formlari';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from '@/components/ui/toast';
import { KeyRound } from 'lucide-react';
import { setOrgDesignFamilies } from '@/app/actions/site-builder';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/form-controls';
import { vurgulaCok } from '@/i18n/vurgula';

/**
 * KARAY › Site › Tema: ofis yöneticisinin kendi panelinde (Site tasarımı) seçebileceği aileler.
 * Global olarak kapatılmış aile izinli olsa bile ofise gösterilmez.
 */
export function FamilyAccessForm({ orgId, available, granted, families }: { orgId: string; available: boolean; granted: string[]; families: { id: string; name: string; disabled: boolean }[] }) {
  const t = useT(SITE_AYAR_FORMLARI);
  const router = useRouter();
  const [selected, setSelected] = useState(() => new Set(granted));
  const [pending, setPending] = useState(false);
  const [, startTransition] = useTransition();
  const dirty = [...selected].sort().join() !== [...granted].sort().join();
  return (
    <section aria-labelledby="ofis-aileleri" className="mt-2 rounded-2xl border border-dashed border-border-strong bg-surface p-5">
      <h2 id="ofis-aileleri" className="flex items-center gap-2 text-[17px] font-semibold">
        <KeyRound className="size-4.5 text-primary-ink" aria-hidden /> {t('ofisTasarimlari')}
      </h2>
      <p className="mt-1 max-w-2xl text-[13.5px] text-muted-foreground">
        {vurgulaCok(t('ofisTasarimlariAciklama', { yonetici: t('ofisYoneticisi'), yer: t('tasarimSekmesi') }), [
          [t('ofisYoneticisi'), <strong key="y" className="font-semibold text-foreground">{t('ofisYoneticisi')}</strong>],
          [t('tasarimSekmesi'), <strong key="s" className="font-semibold text-foreground">{t('tasarimSekmesi')}</strong>],
        ])}
      </p>
      {!available ? (
        <p className="mt-4 rounded-xl bg-warning-soft p-3 text-[13.5px] text-warning">{t('izinKapali')}</p>
      ) : (
        <>
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {families.map((f) => (
              <Checkbox
                key={f.id}
                checked={selected.has(f.id)}
                onChange={(e) =>
                  setSelected((s) => {
                    const n = new Set(s);
                    if (e.target.checked) n.add(f.id);
                    else n.delete(f.id);
                    return n;
                  })
                }
                label={f.name}
                description={f.disabled ? t('globalKapali') : undefined}
              />
            ))}
          </div>
          <div className="mt-4 flex items-center gap-3">
            <Button
              size="sm"
              disabled={!dirty}
              loading={pending}
              onClick={async () => {
                setPending(true);
                const res = await setOrgDesignFamilies(orgId, [...selected]);
                setPending(false);
                if (!res.ok) return void toast.error(res.error);
                toast.success(res.message ?? t('kaydedildi'));
                startTransition(() => router.refresh());
              }}
            >
              {t('izinleriKaydet')}
            </Button>
            <Badge>{t('aileSayisi', { n: selected.size })}</Badge>
          </div>
        </>
      )}
    </section>
  );
}
