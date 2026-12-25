'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { AlertTriangle, CalendarPlus } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Field, FieldError, Input, Textarea } from '@/components/ui/form-controls';
import { extendSubscription } from '@/app/actions/billing';
import {
  EXTENSION_PRESETS,
  EXTENSION_TYPE_LABELS,
  EXTENSION_TYPE_REQUIRED,
  EXTENSION_TYPES,
  MAX_EXTENSION_NOTE,
  extensionEndFromDay,
  extensionError,
  extensionTypeNotice,
  presetExtensionDay,
  type ExtensionType,
} from '@/modules/billing/manual-extension';

/**
 * P6-2 · Konsol: elle dönem uzatma (havale / EFT). Ödeme alınmaz; yalnız dönem sonu ileri alınır. Asıl denetim
 * veritabanındadır (aal2 süper yönetici, sunucuda olay kimliği, yalnız ileri tarih, en çok 400 gün, askıdaki ofis reddedilir).
 * `pastCancelledLabel`: aboneliğin geçmiş tarihli iptal kaydı (biçimlenmiş gün); uzatma bu kaydı kaldırır, açıkça uyarılır.
 * Tür (ücretsiz / havaleyle ödendi) önceden seçili gelmez ve seçilmeden gönderilmez.
 */
export function ExtensionForm({
  orgId,
  currentEnd,
  canExtend,
  aal2,
  typeReady,
  pastCancelledLabel = null,
}: {
  orgId: string;
  currentEnd: string | null;
  canExtend: boolean;
  aal2: boolean;
  /** false: tür ödeme satırına değil yalnız işlem kaydına yazılır (bekleyen geçiş) */
  typeReady: boolean;
  pastCancelledLabel?: string | null;
}) {
  const router = useRouter();
  const current = currentEnd ? new Date(currentEnd) : null;
  const [day, setDay] = useState(() => presetExtensionDay(current, 1));
  const [type, setType] = useState<ExtensionType | null>(null);
  const [typeError, setTypeError] = useState<string | null>(null);
  const firstType = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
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
    setError(invalid);
    setTypeError(type ? null : EXTENSION_TYPE_REQUIRED);
    if (invalid || !type) {
      if (!invalid) firstType.current?.focus();
      return;
    }
    setNotice(null);
    setPending(true);
    const res = await extendSubscription(orgId, day, type, note);
    setPending(false);
    if (!res.ok) {
      setError(res.fieldErrors?.period_end?.[0] ?? null);
      setTypeError(res.fieldErrors?.extension_type?.[0] ?? null);
      return void toast.error(res.error);
    }
    // Uzatma uygulandı ama abonelik hâlâ gecikmede ya da tür ödeme satırına yazılamadı: ekranda kalan bildirimle söylenir
    const overdue = res.data.status === 'past_due' ? (res.message ?? 'Dönem uzatıldı; abonelik hâlâ gecikmede görünüyor.') : null;
    setNotice([overdue, extensionTypeNotice(type, res.data.typeSaved)].filter(Boolean).join(' ') || null);
    if (overdue) {
      toast.warning(overdue);
    } else if (res.data.typeSaved === 'none') {
      toast.warning('Dönem uzatıldı; seçiminiz kaydedilemedi.');
    } else {
      toast.success(res.message ?? 'Dönem uzatıldı.');
    }
    setNote('');
    setType(null);
    startTransition(() => router.refresh());
  }

  return (
    <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end" data-testid="extension-form">
      {pastCancelledLabel && (
        <p role="alert" data-testid="extension-cancel-warning" className="flex gap-2 rounded-md border border-warning/30 bg-warning-soft px-3 py-2 text-[13px] text-foreground sm:col-span-2">
          <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
          <span>
            Bu abonelikte {pastCancelledLabel} tarihli iptal kaydı var; uzatma bu kaydı kaldırır (abonelik dönem sonunda iptal edilmez). Kaldırılan tarih denetim kaydında kalır.
          </span>
        </p>
      )}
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
      <fieldset className="sm:col-span-2" aria-describedby={`ext-type-error-${orgId}`} data-testid="extension-type">
        <legend className="mb-1.5 text-[13.5px] font-semibold">
          Bu uzatma nasıl yapılıyor?
          <span className="ml-0.5 text-danger" aria-hidden>
            *
          </span>
        </legend>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {EXTENSION_TYPES.map((t, i) => (
            <label
              key={t}
              className="flex cursor-pointer gap-3 rounded-xl border border-border p-3.5 transition has-[:checked]:border-primary has-[:checked]:bg-primary-soft/40 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-primary/15"
            >
              <input
                ref={i === 0 ? firstType : undefined}
                type="radio"
                name={`extension-type-${orgId}`}
                value={t}
                required
                checked={type === t}
                onChange={() => {
                  setType(t);
                  setTypeError(null);
                }}
                className="mt-1 size-4 shrink-0 accent-primary"
              />
              <span>
                <span className="block text-[14px] font-semibold">{EXTENSION_TYPE_LABELS[t].choice}</span>
                <span className="mt-0.5 block text-[13px] leading-relaxed text-muted-foreground">{EXTENSION_TYPE_LABELS[t].hint}</span>
              </span>
            </label>
          ))}
        </div>
        <FieldError id={`ext-type-error-${orgId}`} message={typeError} />
        {!typeReady && (
          <p data-testid="extension-type-audit-only" className="mt-1.5 text-[12.5px] leading-snug text-muted-foreground">
            Seçiminiz şimdilik ödeme satırına değil işlem kaydına yazılır (bekleyen veritabanı güncellemesi). İşlem kaydı 2 yıl sonra silinir.
          </p>
        )}
      </fieldset>
      <Field label="Not" htmlFor={`ext-note-${orgId}`} optional className="sm:col-span-2" hint="Örn. havale tarihi. KARAYS notlarına eklenir; denetim kaydına yazılmaz. Kişisel veri yazmayın.">
        <Textarea id={`ext-note-${orgId}`} value={note} onChange={(e) => setNote(e.target.value)} maxLength={MAX_EXTENSION_NOTE} rows={2} />
      </Field>
      {notice && (
        <p role="status" data-testid="extension-notice" className="text-[13px] font-medium text-warning sm:col-span-2">
          {notice}
        </p>
      )}
      <div className="sm:col-span-2">
        <Button type="submit" loading={pending}>
          <CalendarPlus aria-hidden /> Dönemi uzat
        </Button>
      </div>
    </form>
  );
}
