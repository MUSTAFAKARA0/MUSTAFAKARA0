'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, Input } from '@/components/ui/form-controls';
import { setOrganizationRealOffice } from '@/app/actions/platform';

const FIELD = 'real-office-slug';

/** İki adımlı onay: düğme pencereyi açar, ofisin kısa adı yazılmadan işlem gönderilmez (sunucu ve veritabanı da karşılaştırır) */
export function RealOfficeControl({ orgId, orgName, slug, marked }: { orgId: string; orgName: string; slug: string; marked: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function toggle(next: boolean) {
    setOpen(next);
    if (next) {
      setTyped('');
      setError(null);
    }
  }

  async function confirm(): Promise<boolean> {
    if (typed.trim() !== slug) {
      setError('Kısa ad eşleşmiyor. Hiçbir şey değişmedi.');
      document.getElementById(FIELD)?.focus();
      return false;
    }
    setError(null);
    let res: Awaited<ReturnType<typeof setOrganizationRealOffice>>;
    try {
      res = await setOrganizationRealOffice(orgId, typed.trim(), !marked);
    } catch {
      // Yanıt gelmedi: istek sunucuya ulaşmış da olabilir, "değişmedi" denmez
      setError('Bağlantı kurulamadı; işlem yapılmış olabilir. Sayfayı yenileyip durumu kontrol edin.');
      return false;
    }
    if (!res.ok) {
      setError(res.error);
      return false;
    }
    toast.success(res.message ?? 'Kaydedildi.');
    startTransition(() => router.refresh());
    return true;
  }

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => toggle(true)}>
        {marked ? 'İşareti geri al' : 'Gerçek ofis olarak işaretle'}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={toggle}
        title={marked ? `${orgName}: gerçek ofis işareti kaldırılsın mı?` : `${orgName} gerçek ofis olarak işaretlensin mi?`}
        description={
          marked
            ? 'Demo ortamında “DEMO ORTAMI” şeridi bu ofisin sitesinde ve panelinde yeniden görünür. İşlem kaydına yazılır.'
            : 'Demo ortamında “DEMO ORTAMI” şeridi bu ofisin sitesinde ve panelinde kapanır. İlan üstündeki DEMO etiketi ve arama motoru engeli (noindex) değişmez. Sonradan geri alınabilir; işlem kaydına yazılır.'
        }
        confirmLabel={marked ? 'İşareti geri al' : 'İşaretle'}
        onConfirm={confirm}
      >
        <Field
          className="mt-4"
          label="Ofisin kısa adı"
          htmlFor={FIELD}
          error={error}
          hint={
            <>
              Onaylamak için <strong className="font-semibold break-all text-foreground">{slug}</strong> yazın.
            </>
          }
        >
          <Input
            id={FIELD}
            value={typed}
            onChange={(e) => {
              setTyped(e.target.value);
              setError(null);
            }}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={error ? true : undefined}
            aria-describedby={`${FIELD}-${error ? 'error' : 'hint'}`}
          />
        </Field>
      </ConfirmDialog>
    </>
  );
}
