'use client';

import { useId, useState } from 'react';
import { reportMissingNeighborhood } from '@/app/actions/locations';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form-controls';
import { exactOption, type SearchOption } from '@/modules/properties/location-search';

/** "Mahallem listede yok": ad yalnız bildirilir, ortak listeye eklenmez; ilan mahallesiz kaydedilir. */
export function MissingNeighborhood({
  propertyId,
  districtId,
  options,
  canReport,
  onReported,
}: {
  propertyId: string;
  districtId: number;
  options: readonly SearchOption<number>[];
  /** Bildirim tablosu bu ortamda var mı */
  canReport: boolean;
  onReported: () => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [available, setAvailable] = useState(canReport);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit() {
    if (pending) return;
    const listed = exactOption(options, name);
    if (listed) return setError(`Bu ad listede var: ${listed.label}. Mahalle alanından seçin.`);
    setError(null);
    setPending(true);
    try {
      const res = await reportMissingNeighborhood({ propertyId, districtId, name });
      if (res.ok) {
        setSent(res.data.name);
        onReported();
      } else if (res.code === 'report_unavailable') setAvailable(false);
      else setError(res.fieldErrors?.name?.[0] ?? res.error);
    } catch {
      setError('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="mt-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? `${id}-panel` : undefined}
        onClick={() => setOpen((v) => !v)}
        className="text-[13px] font-semibold text-primary-ink hover:underline pointer-coarse:min-h-11"
      >
        Mahallem listede yok
      </button>
      {open && (
        <div id={`${id}-panel`} className="mt-2">
          {available && !sent && (
            <div className="flex max-w-md flex-col gap-2 sm:flex-row sm:items-start">
              <Field label="Mahallenin adı" htmlFor={`${id}-name`} error={error} className="min-w-0 flex-1">
                <Input
                  id={`${id}-name`}
                  value={name}
                  maxLength={80}
                  autoComplete="off"
                  aria-invalid={Boolean(error)}
                  aria-describedby={error ? `${id}-name-error` : undefined}
                  onChange={(e) => {
                    setName(e.target.value);
                    setError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                    e.preventDefault();
                    void submit();
                  }}
                />
              </Field>
              <Button type="button" variant="outline" className="sm:mt-[1.6rem]" onClick={() => void submit()} loading={pending} disabled={!name.trim()}>
                Bildir
              </Button>
            </div>
          )}
          <p role="status" className="mt-1.5 text-[12.5px] text-muted-foreground">
            {sent && `“${sent}” bildirildi. `}
            İlanı mahallesiz kaydedebilirsiniz; il ve ilçe yeterlidir.
          </p>
        </div>
      )}
    </div>
  );
}
