'use client';

import { useEffect, useState } from 'react';
import { useT } from '#i18n';
import { SegmentedControl } from '@/components/ui/choice';
import { useFormTasima } from '@/hooks/use-form-tasima';
import { TALEP_FORMU } from '@/i18n/tr/site/talep-formu';
import type { CriteriaTaxonomy } from '@/components/crm/criteria-fields';
import { LeadForm } from '@/components/forms/lead-form';
import { SearchRequestForm } from '@/components/forms/search-request-form';

/**
 * İletişim sayfası talep formu: "Mesaj gönder" (eski form, aynen) ya da "Gayrimenkul arıyorum" (P2-D yapılandırılmış arama
 * talebi). Sayfa statik önbelleklidir; doğrudan bağlantı için adres sonuna #arama eklenir.
 */
export function ContactForms({ taxonomy }: { taxonomy: CriteriaTaxonomy | null }) {
  const t = useT(TALEP_FORMU);
  const [mode, setMode] = useState<'message' | 'search'>('message');
  useEffect(() => {
    // Statik sayfada adres karması yalnız tarayıcıda okunur (ilk çizimden sonra; sunucu çıktısıyla uyumsuzluk olmaz)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (window.location.hash === '#arama') setMode('search');
  }, []);
  useFormTasima('iletisim-sekme', () => mode, setMode);
  if (!taxonomy) return <LeadForm kind="contact" className="mt-6" />;
  return (
    <div className="mt-6 space-y-6">
      <SegmentedControl<'message' | 'search'>
        label={t('talepTuru')}
        value={mode}
        onValueChange={setMode}
        options={[
          { value: 'message', label: t('mesajGonder') },
          { value: 'search', label: t('gayrimenkulAriyorum') },
        ]}
        // Dar ekranda (320 px) etiketler iki satıra iner; yatay taşma olmaz
        className="w-full [&>button]:h-auto [&>button]:min-h-11 [&>button]:py-1.5 [&>button]:leading-tight [&>button]:whitespace-normal"
      />
      {/* İkisi de bağlı kalır: tür değiştirince yazılanlar kaybolmaz */}
      <div hidden={mode !== 'message'}>
        <LeadForm kind="contact" />
      </div>
      <div hidden={mode !== 'search'}>
        <SearchRequestForm taxonomy={taxonomy} />
      </div>
    </div>
  );
}
