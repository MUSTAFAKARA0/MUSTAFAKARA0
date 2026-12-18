'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { CalendarPlus } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Field, Input, Textarea } from '@/components/ui/form-controls';
import { extendSubscription } from '@/app/actions/billing';
import { EXTENSION_PRESETS, MAX_EXTENSION_NOTE, extensionEndFromDay, extensionError, presetExtensionDay } from '@/modules/billing/manual-extension';

/**
 * P6-2 · Konsol: elle dönem uzatma (havale / EFT). Ödeme alınmaz; yalnız dönem sonu ileri alınır. Asıl denetim
 * veritabanındadır (aal2 süper yönetici, sunucuda olay kimliği, yalnız ileri tarih, en çok 400 gün).
 */
export function ExtensionForm({ orgId, currentEnd, canExtend, aal2 }: { orgId: string; currentEnd: string | null; canExtend: boolean; aal2: boolean }) {
  const router = useRouter();
  const current = currentEnd ? new Date(currentEnd) : null;
  const [day, setDay] = useState(() => presetExtensionDay(current, 1));
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  if (!canExtend) {
    return <p className="text-[13px] text-muted-foreground">Etkin abonelik yok (süresi bitmiş ya da iptal edilmiş). Önce plan atayın; uzatma yalnız deneme, aktif ya da ödemesi gecikmiş abonelikte yapılır.</p>;
  }
  if (!aal2) {
    return <p className="text-[13px] text-muted-foreground">Dönem uzatma için iki adımlı doğrulanmış (aal2) oturum gerekir.</p>;
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const invalid = extensionError(extensionEndFromDay(day), current);
    if (invalid) return void setError(invalid);
    setError(null);
    setPending(true);
    const res = await extendSubscription(orgId, day, note);
    setPending(false);
    if (!res.ok) {
      setError(res.fieldErrors?.period_end?.[0] ?? null);
      return void toast.error(res.error);
    }
    toast.success(res.message ?? 'Dönem uzatıldı.');
    setNote('');
    startTransition(() => router.refresh());
  }

  return (
    <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end" data-testid="extension-form">
      <Field label="Yeni dönem sonu" htmlFor={`ext-${orgId}`} error={error} hint="O günün sonu (İstanbul) kaydedilir. Ödeme alınmaz; yalnız ileri tarih, en çok 400 gün.">
        <Input id={`ext-${orgId}`} type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
      </Field>
      <div className="flex gap-2">
        {EXTENSION_PRESETS.map((p) => (
          <Button key={p.months} type="button" variant="outline" size="sm" onClick={() => setDay(presetExtensionDay(current, p.months))}>
            {p.label}
          </Button>
        ))}
      </div>
      <Field label="Not" htmlFor={`ext-note-${orgId}`} optional className="sm:col-span-2" hint="Örn. havale tarihi. KARAYS notlarına eklenir; denetim kaydına yazılmaz. Kişisel veri yazmayın.">
        <Textarea id={`ext-note-${orgId}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={MAX_EXTENSION_NOTE} rows={2} />
      </Field>
      <div className="sm:col-span-2">
        <Button type="submit" loading={pending}>
          <CalendarPlus aria-hidden /> Dönemi uzat
        </Button>
      </div>
    </form>
  );
}
