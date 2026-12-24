'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useT } from '#i18n';
import { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';
import { toast } from '@/components/ui/toast';
import type { VariantProps } from 'class-variance-authority';
import { Button, type buttonVariants } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Select } from '@/components/ui/form-controls';
import type { ActionResult } from '@/platform/actions';

type AnyResult = ActionResult<unknown>;

/** Sunucu işlemini çalıştırır: yükleniyor durumu, onay, bildirim ve sayfa tazeleme */
export function ActionButton({
  action,
  children,
  confirm,
  successMessage,
  redirectTo,
  variant = 'outline',
  size = 'sm',
  className,
  disabled,
}: {
  action: () => Promise<AnyResult>;
  children: React.ReactNode;
  confirm?: { title: string; description?: string; confirmLabel?: string; cancelLabel?: string; destructive?: boolean };
  successMessage?: string;
  redirectTo?: string;
  variant?: VariantProps<typeof buttonVariants>['variant'];
  size?: VariantProps<typeof buttonVariants>['size'];
  className?: string;
  disabled?: boolean;
}) {
  const t = useT(PANEL_ORTAK);
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();

  async function run(): Promise<boolean> {
    setPending(true);
    try {
      const res = await action();
      if (!res.ok) {
        toast.error(res.error);
        return false;
      }
      toast.success(successMessage ?? res.message ?? t('islemTamam'));
      if (redirectTo) router.push(redirectTo);
      else startTransition(() => router.refresh());
      return true;
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button variant={variant} size={size} className={className} loading={pending} disabled={disabled} onClick={() => (confirm ? setOpen(true) : void run())}>
        {children}
      </Button>
      {confirm && (
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          title={confirm.title}
          description={confirm.description}
          confirmLabel={confirm.confirmLabel}
          cancelLabel={confirm.cancelLabel}
          destructive={confirm.destructive}
          onConfirm={run}
        />
      )}
    </>
  );
}

/**
 * Değiştiği anda kaydedilen seçim kutusu (durum, atanan kişi...). `confirm` içinde karşılığı olan değer hemen kaydedilmez:
 * önce onay penceresi açılır, vazgeçilirse seçim eski değerinde kalır (etkisi geniş durumlar için, ör. ofisi askıya alma).
 */
export function AutoSaveSelect({
  label,
  value,
  options,
  onSave,
  disabled,
  allowEmpty,
  emptyLabel,
  className,
  confirm,
}: {
  label: string;
  value: string | null;
  options: { value: string; label: string }[];
  onSave: (value: string | null) => Promise<AnyResult>;
  disabled?: boolean;
  allowEmpty?: boolean;
  emptyLabel?: string;
  className?: string;
  confirm?: Record<string, { title: string; description: string; confirmLabel: string }>;
}) {
  const t = useT(PANEL_ORTAK);
  const router = useRouter();
  const [current, setCurrent] = useState(value ?? '');
  const [pending, setPending] = useState(false);
  // Onay bekleyen değer; kapanış animasyonunda metin boşalmasın diye açık/kapalı ayrı tutulur
  const [asked, setAsked] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();

  async function save(next: string): Promise<boolean> {
    const previous = current;
    setCurrent(next);
    setPending(true);
    try {
      const res = await onSave(next || null);
      if (!res.ok) {
        setCurrent(previous);
        toast.error(res.error);
        return false;
      }
      toast.success(res.message ?? t('kaydedildi'));
      startTransition(() => router.refresh());
      return true;
    } finally {
      setPending(false);
    }
  }

  const question = asked !== null ? confirm?.[asked] : undefined;
  const select = (
    <label className={className}>
      <span className="mb-1.5 block text-[12.5px] font-semibold text-muted-foreground">{label}</span>
      <Select
        aria-label={label}
        value={current}
        disabled={disabled || pending}
        aria-busy={pending || undefined}
        onChange={(e) => {
          const next = e.target.value;
          if (confirm?.[next]) {
            setAsked(next);
            setOpen(true);
            return;
          }
          void save(next);
        }}
      >
        {allowEmpty && <option value="">{emptyLabel ?? t('secilmedi')}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </Select>
    </label>
  );
  if (!confirm) return select;
  return (
    <>
      {select}
      {question && asked !== null && (
        <ConfirmDialog
          open={open}
          onOpenChange={setOpen}
          title={question.title}
          description={question.description}
          confirmLabel={question.confirmLabel}
          onConfirm={() => save(asked)}
        />
      )}
    </>
  );
}
