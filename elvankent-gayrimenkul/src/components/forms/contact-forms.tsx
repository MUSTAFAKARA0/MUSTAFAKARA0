'use client';

import { useEffect, useState } from 'react';
import { SegmentedControl } from '@/components/ui/choice';
import type { CriteriaTaxonomy } from '@/components/crm/criteria-fields';
import { LeadForm } from '@/components/forms/lead-form';
import { SearchRequestForm } from '@/components/forms/search-request-form';

/**
 * İletişim sayfası talep formu: "Mesaj gönder" (eski form, aynen) ya da "Gayrimenkul arıyorum" (P2-D yapılandırılmış arama
 * talebi). Sayfa statik önbelleklidir; doğrudan bağlantı için adres sonuna #arama eklenir.
 */
export function ContactForms({ taxonomy }: { taxonomy: CriteriaTaxonomy | null }) {
  const [mode, setMode] = useState<'message' | 'search'>('message');
  useEffect(() => {
    // Statik sayfada adres karması yalnız tarayıcıda okunur (ilk çizimden sonra; sunucu çıktısıyla uyumsuzluk olmaz)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (window.location.hash === '#arama') setMode('search');
  }, []);
  if (!taxonomy) return <LeadForm kind="contact" className="mt-6" />;
  return (
    <div className="mt-6 space-y-6">
      <SegmentedControl<'message' | 'search'>
        label="Talep türü"
        value={mode}
        onValueChange={setMode}
        options={[
          { value: 'message', label: 'Mesaj gönder' },
          { value: 'search', label: 'Gayrimenkul arıyorum' },
        ]}
        className="w-full"
      />
      {mode === 'message' ? <LeadForm kind="contact" /> : <SearchRequestForm taxonomy={taxonomy} />}
    </div>
  );
}
