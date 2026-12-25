'use client';

import { useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { setClosedDate } from '@/app/actions/admin-properties';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/form-controls';
import { toast } from '@/components/ui/toast';
import { istanbulDay } from '@/modules/billing/istanbul-day';
import { closedDay, formatDayLong, isClosedStatus, isOffSite, lastVisibleDay } from '@/modules/properties/closed-day';
import { useEditor } from './editor-context';
import { StepSection } from './fields';

/** Satılan / kiralanan ilanın günü, siteden kalkma günü ve gün düzeltmesi. Geçiş uygulanmamışsa (closed_on yok) hiç çıkmaz */
export function ClosedDate({ onSaved }: { onSaved: (day: string, updatedAt: string) => void }) {
  const { values, perms, readOnly } = useEditor();
  const current = closedDay(values);
  const [day, setDay] = useState(current ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  if (!isClosedStatus(values.status) || values.closed_on === undefined) return null;
  const word = values.status === 'sold' ? 'Satış' : 'Kiralama';
  const last = current && formatDayLong(lastVisibleDay(current));

  async function save() {
    setSaving(true);
    setError(undefined);
    const res = await setClosedDate(values.id, day, values.updated_at);
    setSaving(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onSaved(day, res.data.updatedAt);
    toast.success(`${word} tarihi düzeltildi.`);
  }

  return (
    <StepSection title={`${word} tarihi`} description={`${word} gününden sonraki 3. günün sonunda (23.59) ilan siteden kendiliğinden kalkar; panelde, raporlarda ve müşteri kaydında durur.`}>
      <p className="flex items-start gap-2 rounded-xl bg-surface-muted p-3 text-[13.5px]" data-testid="closed-status">
        <CalendarClock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span>
          {!last ? (
            `${word} tarihi bilinmiyor; ilan sitede görünmüyor.`
          ) : (
            <>
              {isOffSite(values) ? 'Siteden kalktı: ' : 'Siteden kalkma günü: '}
              <strong className="font-semibold">{last}, 23.59</strong>
            </>
          )}
        </span>
      </p>
      {perms.publish && !readOnly && (
        <div className="mt-4 flex flex-wrap items-end gap-2">
          <Field label={`${word} tarihi`} htmlFor="closed-on" error={error}>
            <Input id="closed-on" type="date" value={day} min={istanbulDay(new Date(values.created_at))} max={istanbulDay(new Date())} onChange={(e) => setDay(e.target.value)} aria-invalid={Boolean(error)} />
          </Field>
          <Button variant="outline" loading={saving} disabled={!day || day === current} onClick={() => void save()}>
            Tarihi düzelt
          </Button>
        </div>
      )}
    </StepSection>
  );
}
