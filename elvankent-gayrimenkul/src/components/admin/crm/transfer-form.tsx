'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import { useT } from '#i18n';
import { ArrowRightLeft } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Checkbox, Field, Select } from '@/components/ui/form-controls';
import { KAYIT_DEVRI } from '@/i18n/tr/panel/kayit-devri';
import { transferOwnership } from '@/app/actions/admin-customers';

/**
 * P2-A · Toplu danışman devri. Kaynak eski (pasif) üye de olabilir — ayrılan danışmanın kayıtları; hedef etkin üye ya da ortak havuz.
 * Devir yalnız atamayı değiştirir: yeni kayıt açmaz, kısıtlı abonelikte de açıktır. Eski danışmanın erişimi hemen kalkar.
 */
export function TransferForm({ members }: { members: { id: string; name: string; active: boolean }[] }) {
  const t = useT(KAYIT_DEVRI);
  const router = useRouter();
  const uid = useId();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [includeClosed, setIncludeClosed] = useState(true);
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? '';
  const valid = Boolean(from) && from !== to;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('kimden')} htmlFor={`${uid}-from`}>
          <Select
            id={`${uid}-from`}
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              if (e.target.value === to) setTo('');
            }}
          >
            <option value="">{t('danismanSecin')}</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.active ? m.name : t('pasif', { ad: m.name })}
              </option>
            ))}
          </Select>
        </Field>
        <Field label={t('kime')} htmlFor={`${uid}-to`}>
          <Select id={`${uid}-to`} value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">{t('havuz')}</option>
            {members
              .filter((m) => m.active && m.id !== from)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
          </Select>
        </Field>
      </div>
      <Checkbox checked={includeClosed} onChange={(e) => setIncludeClosed(e.target.checked)} label={t('kapanmislar')} description={t('kapanmislarAciklama')} />
      <Button variant="outline" disabled={!valid} onClick={() => setOpen(true)}>
        <ArrowRightLeft /> {t('kayitlariDevret')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('onayBaslik')}
        description={t('onayAciklama', { kimden: name(from), talepler: includeClosed ? t('butunTalepler') : t('acikTalepler'), kime: to ? name(to) : t('havuza') })}
        confirmLabel={t('devret')}
        onConfirm={async () => {
          const res = await transferOwnership({ from, to: to || null, includeClosed });
          if (!res.ok) {
            toast.error(res.error);
            return false;
          }
          toast.success(t('devredildi', { musteri: res.data.customers, talep: res.data.leads, randevu: res.data.appointments }));
          setFrom('');
          start(() => router.refresh());
          return true;
        }}
      />
    </div>
  );
}
