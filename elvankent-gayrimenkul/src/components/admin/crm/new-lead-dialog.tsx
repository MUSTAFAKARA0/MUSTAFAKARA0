'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useT } from '#i18n';
import { toast } from '@/components/ui/toast';
import { Plus } from 'lucide-react';
import { NumberInput } from '@/components/ui/number-input';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/choice';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/form-controls';
import { etiketHaritasi, etiketSecenekleri } from '@/i18n/cekirdek';
import { ILETISIM } from '@/i18n/tr/ortak/iletisim';
import { TALEP_FORMU } from '@/i18n/tr/panel/talep-formu';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import { createManualLead, type ManualLeadInput } from '@/app/actions/admin-crm';

interface Option {
  id: string;
  label: string;
}

/** Telefonla / yüz yüze gelen talebi elle kaydetme */
export function NewLeadDialog({ customers, properties, members }: { customers: Option[]; properties: Option[]; members: { id: string; name: string }[] }) {
  const t = useT(TALEP_FORMU);
  const tCrm = useT(CRM);
  const kaynaklar = etiketHaritasi(CRM, 'talepKaynagi', tCrm);
  const router = useRouter();
  const tIletisim = useT(ILETISIM);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'new' | 'existing'>(customers.length ? 'new' : 'new');
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [budgetMin, setBudgetMin] = useState('');
  const [budgetMax, setBudgetMax] = useState('');

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const str = (k: string) => (String(fd.get(k) ?? '').trim() || null);
    const input: ManualLeadInput = {
      customer_id: mode === 'existing' ? str('customer_id') : null,
      full_name: mode === 'new' ? (str('full_name') ?? undefined) : undefined,
      phone: mode === 'new' ? str('phone') : null,
      email: mode === 'new' ? str('email') : null,
      property_id: str('property_id'),
      source: (str('source') ?? 'manual') as ManualLeadInput['source'],
      intent: (str('intent') ?? 'buy') as ManualLeadInput['intent'],
      message: str('message'),
      budget_min: budgetMin ? Number(budgetMin) : null,
      budget_max: budgetMax ? Number(budgetMax) : null,
      desired_location: str('desired_location'),
      assigned_to: str('assigned_to'),
    };
    if (mode === 'existing' && !input.customer_id) {
      setErrors({ customer_id: t('musteriSecin') });
      return;
    }
    setPending(true);
    const res = await createManualLead(input);
    setPending(false);
    if (!res.ok) {
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(res.fieldErrors ?? {})) next[k] = v[0];
      setErrors(next);
      toast.error(res.error);
      return;
    }
    const linked = res.data.linkedCustomerName;
    if (linked !== null && linked.trim().toLocaleLowerCase('tr') !== (input.full_name ?? '').trim().toLocaleLowerCase('tr')) {
      toast.success(linked ? t('baglandi', { ad: linked }) : t('baglandiAdsiz'));
    } else {
      toast.success(t('olusturuldu'));
    }
    setOpen(false);
    router.push(`/admin/talepler/${res.data.id}`);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus /> {t('yeniTalep')}
        </Button>
      </DialogTrigger>
      <DialogContent title={t('yeniTalep')} description={t('aciklama')} size="lg">
        <form onSubmit={onSubmit} className="mt-5 space-y-5" noValidate>
          {customers.length > 0 && (
            <SegmentedControl<'new' | 'existing'>
              label={t('musteri')}
              value={mode}
              onValueChange={setMode}
              options={[
                { value: 'new', label: t('yeniMusteri') },
                { value: 'existing', label: t('kayitliMusteri') },
              ]}
              className="w-full sm:w-80"
            />
          )}
          {mode === 'existing' ? (
            <Field label={t('musteri')} htmlFor="nl-customer" error={errors.customer_id} required>
              <Select id="nl-customer" name="customer_id" defaultValue="">
                <option value="">{t('secin')}</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </Select>
            </Field>
          ) : (
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t('adSoyad')} htmlFor="nl-name" error={errors.full_name} required className="sm:col-span-3">
                <Input id="nl-name" name="full_name" maxLength={100} autoComplete="off" />
              </Field>
              <Field label={t('telefon')} htmlFor="nl-phone" error={errors.phone} className="sm:col-span-1">
                {/* i18n-disi: numara biçimi örneği */}
                <Input id="nl-phone" name="phone" type="tel" inputMode="tel" maxLength={20} placeholder="05XX XXX XX XX" />
              </Field>
              <Field label={t('eposta')} htmlFor="nl-email" error={errors.email} className="sm:col-span-2">
                <Input id="nl-email" name="email" type="email" maxLength={160} />
              </Field>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t('kaynak')} htmlFor="nl-source">
              <Select id="nl-source" name="source" defaultValue="phone">
                {(['phone', 'whatsapp', 'manual', 'website', 'qr'] as const).map((s) => (
                  <option key={s} value={s}>
                    {kaynaklar[s]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('tur')} htmlFor="nl-intent">
              <Select id="nl-intent" name="intent" defaultValue="buy">
                {etiketSecenekleri(CRM, 'talepAmaci', tCrm).map(({ value, label }) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('ilgilendigiIlan')} htmlFor="nl-property" optional className="sm:col-span-2">
              <Select id="nl-property" name="property_id" defaultValue="">
                <option value="">{t('ilanSecilmedi')}</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('butceEnAz')} htmlFor="nl-bmin" error={errors.budget_min} optional>
              <NumberInput id="nl-bmin" value={budgetMin} onValueChange={setBudgetMin} placeholder="₺" />
            </Field>
            <Field label={t('butceEnCok')} htmlFor="nl-bmax" error={errors.budget_max} optional>
              <NumberInput id="nl-bmax" value={budgetMax} onValueChange={setBudgetMax} placeholder="₺" />
            </Field>
            <Field label={t('istenenBolge')} htmlFor="nl-loc" optional>
              <Input id="nl-loc" name="desired_location" maxLength={160} placeholder={t('bolgeIpucu')} />
            </Field>
            <Field label={t('sorumlu')} htmlFor="nl-assigned" optional>
              <Select id="nl-assigned" name="assigned_to" defaultValue="">
                <option value="">{t('atanmadi')}</option>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label={t('not')} htmlFor="nl-message" optional hint={tIletisim('ozelVeriEkip')}>
            <Textarea id="nl-message" name="message" maxLength={3000} rows={3} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t('vazgec')}
            </Button>
            <Button type="submit" loading={pending}>
              {t('kaydet')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
