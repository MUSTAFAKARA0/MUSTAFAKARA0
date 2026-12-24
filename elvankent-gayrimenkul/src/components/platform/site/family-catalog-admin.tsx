'use client';

import { useT } from '#i18n';
import { SITE_AYAR_FORMLARI } from '@/i18n/tr/konsol/site-ayar-formlari';
import { useRouter } from 'next/navigation';
import { useMemo, useState, useTransition } from 'react';
import { toast } from '@/components/ui/toast';
import { setDesignFamilyEnabled } from '@/app/actions/site-builder';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/form-controls';
import { FamilyFilters } from '@/components/site-editor/family-filters';
import { TASARIM_SUZGECI } from '@/i18n/tr/konsol/tasarim-suzgeci';
import { DEFAULT_STATE, filterFamilies, resultText, segmentCounts, sortFamilies, type CatalogState } from '@/components/site-editor/family-catalog-logic';
import type { FamilyMeta } from '@/site-factory/catalog-segments';

interface CatalogFamily {
  id: string;
  name: string;
  description: string;
  audience: string;
  swatch: string[];
  heading: string;
  headingName: string;
  bodyName: string;
  parts: string[];
  enabled: boolean;
  sites: number;
  meta: FamilyMeta;
}

export function FamilyCatalogAdmin({ available, families }: { available: boolean; families: CatalogFamily[] }) {
  const t = useT(SITE_AYAR_FORMLARI);
  const suzgecT = useT(TASARIM_SUZGECI);
  const router = useRouter();
  const [pending, setPending] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const [filter, setFilter] = useState<CatalogState>(DEFAULT_STATE);
  const shown = useMemo(() => sortFamilies(filterFamilies(families, filter), filter.sort), [families, filter]);
  return (
    <div>
      {[...new Set(families.map((f) => f.heading))].map((f) => (
        <link key={f} rel="stylesheet" href={`/fonts/site/${f}/preview.css`} precedence="default" />
      ))}
      {!available && <p className="mb-5 rounded-xl bg-warning-soft p-3 text-[13.5px] text-warning">{t('katalogKapali')}</p>}
      <div className="mb-4">
        <FamilyFilters
          state={filter}
          onChange={setFilter}
          counts={segmentCounts(families)}
          total={families.length}
          resultText={resultText(families.length, shown.length, suzgecT)}
          sortOptions={[
            { value: 'recommended', label: t('siralama.katalog') },
            { value: 'az', label: 'A–Z' },
            { value: 'sites', label: t('siralama.kullanim') },
          ]}
          showDark={families.some((f) => f.meta.contrast === 'dark')}
        />
      </div>
      {shown.length === 0 && <p className="rounded-2xl border border-dashed border-border-strong px-5 py-8 text-center text-[13.5px] text-muted-foreground">{t('katalogBos')}</p>}
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {shown.map((f) => (
          <li key={f.id} className="flex flex-col overflow-hidden rounded-2xl border border-border bg-surface">
            <div className="flex h-24 items-end justify-between px-5 pb-4" style={{ background: f.swatch[2], color: f.swatch[3], opacity: f.enabled ? 1 : 0.55 }}>
              <span className="text-[2.3rem] leading-none" style={{ fontFamily: `"${f.headingName}", serif` }} aria-hidden>
                Aa{/* i18n-disi: yazı tipi örneği */}
              </span>
              <span className="flex gap-1.5" aria-hidden>
                {f.swatch.slice(0, 2).map((c) => (
                  <span key={c} className="size-5 rounded-full ring-1 ring-black/10" style={{ background: c }} />
                ))}
              </span>
            </div>
            <div className="flex flex-1 flex-col p-5">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-[15.5px] font-semibold">{f.name}</h2>
                <Badge variant={f.enabled ? 'success' : 'neutral'}>{f.enabled ? t('acik') : t('kapali')}</Badge>
                <Badge>{t('siteSayisi', { n: f.sites })}</Badge>
              </div>
              <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">{f.description}</p>
              <p className="mt-2 text-[12.5px] text-muted-foreground">
                {f.headingName} / {f.bodyName} · {f.audience}
              </p>
              <div className="mt-auto pt-4">
                <Switch
                  checked={f.enabled}
                  disabled={!available || pending !== null}
                  onCheckedChange={async (value) => {
                    setPending(f.id);
                    const res = await setDesignFamilyEnabled(f.id, value);
                    setPending(null);
                    if (!res.ok) return void toast.error(res.error);
                    toast.success(res.message ?? t('kaydedildi'));
                    startTransition(() => router.refresh());
                  }}
                  label={t('aileAcik', { ad: f.name })}
                />
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
