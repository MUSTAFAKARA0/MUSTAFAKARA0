'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, useTransition } from 'react';
import { GitMerge, Mail, MessageCircle, Phone, Plus, Save, Tag, Trash2, X } from 'lucide-react';
import { useT } from '#i18n';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { ARAYUZ } from '@/i18n/tr/ortak/arayuz';
import { MUSTERI_FORMU } from '@/i18n/tr/panel/musteri-formu';
import { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { Field, Input, Select } from '@/components/ui/form-controls';
import {
  addCustomerContact,
  addCustomerTag,
  mergeCustomers,
  purgeCustomer,
  removeCustomerContact,
  removeCustomerTag,
  updateCustomerProfile,
} from '@/app/actions/admin-customers';
import {
  CONTACT_KINDS,
  CUSTOMER_TYPES,
  LIFECYCLE_STAGES,
  PURGE_CONFIRMATION,
  type ContactKind,
  type CustomerType,
  type LifecycleStage,
} from '@/modules/crm/constants';
import type { ActionResult } from '@/platform/actions';

function useRefresh() {
  const router = useRouter();
  const [, start] = useTransition();
  return () => start(() => router.refresh());
}

async function report(res: ActionResult<unknown>, refresh: () => void, kaydedildi: string): Promise<boolean> {
  if (!res.ok) {
    toast.error(res.error);
    return false;
  }
  toast.success(res.message ?? kaydedildi);
  refresh();
  return true;
}

// -----------------------------------------------------------------------------
// Profil: yaşam döngüsü, müşteri tipi, tercih edilen kanal, bölge
// -----------------------------------------------------------------------------
export function CustomerProfileForm({
  id,
  initial,
  disabled,
}: {
  id: string;
  initial: { stage: LifecycleStage | null; customerType: CustomerType | null; preferredContact: ContactKind | null; area: string | null };
  disabled?: boolean;
}) {
  const t = useT(MUSTERI_FORMU);
  const tOrtak = useT(PANEL_ORTAK);
  const tCrm = useT(CRM);
  const refresh = useRefresh();
  const [pending, setPending] = useState(false);
  const uid = useId();
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const s = (k: string) => String(fd.get(k) ?? '');
        setPending(true);
        try {
          const res = await updateCustomerProfile(id, {
            lifecycle_stage: s('lifecycle_stage') as LifecycleStage,
            customer_type: (s('customer_type') || null) as CustomerType | null,
            preferred_contact: (s('preferred_contact') || null) as ContactKind | null,
            area: s('area'),
          });
          await report(res, refresh, tOrtak('kaydedildi'));
        } finally {
          setPending(false);
        }
      }}
    >
      <Field label={t('yasamDongusu')} htmlFor={`${uid}-stage`}>
        <Select id={`${uid}-stage`} name="lifecycle_stage" defaultValue={initial.stage ?? 'prospect'} disabled={disabled}>
          {LIFECYCLE_STAGES.map((s) => (
            <option key={s} value={s}>
              {tCrm(`musteriAsamasi.${s}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('tip')} htmlFor={`${uid}-type`} optional>
        <Select id={`${uid}-type`} name="customer_type" defaultValue={initial.customerType ?? ''} disabled={disabled}>
          <option value="">{t('belirtilmedi')}</option>
          {CUSTOMER_TYPES.map((tip) => (
            <option key={tip} value={tip}>
              {tCrm(`musteriTuru.${tip}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('tercih')} htmlFor={`${uid}-pref`} optional>
        <Select id={`${uid}-pref`} name="preferred_contact" defaultValue={initial.preferredContact ?? ''} disabled={disabled}>
          <option value="">{t('belirtilmedi')}</option>
          {CONTACT_KINDS.map((k) => (
            <option key={k} value={k}>
              {tCrm(`iletisim.${k}`)}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('bolge')} htmlFor={`${uid}-area`} optional hint={t('bolgeIpucu')}>
        <Input id={`${uid}-area`} name="area" defaultValue={initial.area ?? ''} maxLength={120} disabled={disabled} />
      </Field>
      {!disabled && (
        <div className="sm:col-span-2">
          <Button type="submit" size="sm" loading={pending}>
            <Save /> {t('profilKaydet')}
          </Button>
        </div>
      )}
    </form>
  );
}

// -----------------------------------------------------------------------------
// Ek iletişim bilgileri
// -----------------------------------------------------------------------------
const CONTACT_ICON = { phone: Phone, whatsapp: MessageCircle, email: Mail } as const;

export function CustomerContacts({
  customerId,
  contacts,
  canEdit,
}: {
  customerId: string;
  contacts: { id: string; kind: ContactKind; value: string; label: string | null }[];
  canEdit: boolean;
}) {
  const t = useT(MUSTERI_FORMU);
  const tArayuz = useT(ARAYUZ);
  const tOrtak = useT(PANEL_ORTAK);
  const tCrm = useT(CRM);
  const refresh = useRefresh();
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const uid = useId();
  return (
    <div className="space-y-3">
      {contacts.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">{t('iletisimYok')}</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {contacts.map((c) => {
            const Icon = CONTACT_ICON[c.kind];
            const href = c.kind === 'email' ? `mailto:${c.value}` : c.kind === 'whatsapp' ? `https://wa.me/${c.value.replace(/\D/g, '').replace(/^0/, '90')}` : `tel:${c.value.replace(/[^+0-9]/g, '')}`;
            return (
              <li key={c.id} className="flex min-h-12 items-center gap-3 px-3 py-2">
                <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
                <a href={href} className="numeric min-w-0 flex-1 truncate text-[14px] font-medium hover:underline" {...(c.kind === 'whatsapp' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                  {c.value}
                  {c.label && <span className="ml-2 text-[12.5px] font-normal text-muted-foreground">{c.label}</span>}
                </a>
                {canEdit && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={t('iletisimKaldir', { deger: c.value })}
                    onClick={async () => void (await report(await removeCustomerContact(customerId, c.id), refresh, tOrtak('kaydedildi')))}
                  >
                    <X />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {canEdit &&
        (adding ? (
          <form
            className="grid gap-3 rounded-xl border border-border p-3 sm:grid-cols-[8rem_1fr]"
            onSubmit={async (e) => {
              e.preventDefault();
              const fd = new FormData(e.currentTarget);
              setPending(true);
              const res = await addCustomerContact(customerId, {
                kind: String(fd.get('kind')) as ContactKind,
                value: String(fd.get('value') ?? ''),
                label: String(fd.get('label') ?? ''),
              });
              setPending(false);
              if (!res.ok) {
                setError(res.fieldErrors?.value?.[0] ?? res.error);
                return;
              }
              setError(undefined);
              setAdding(false);
              await report(res, refresh, tOrtak('kaydedildi'));
            }}
          >
            <Field label={t('tur')} htmlFor={`${uid}-kind`}>
              <Select id={`${uid}-kind`} name="kind" defaultValue="phone">
                {CONTACT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {tCrm(`iletisim.${k}`)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label={t('numara')} htmlFor={`${uid}-value`} error={error} required>
              <Input id={`${uid}-value`} name="value" maxLength={160} required autoComplete="off" />
            </Field>
            <Field label={t('aciklama')} htmlFor={`${uid}-label`} optional className="sm:col-span-2">
              <Input id={`${uid}-label`} name="label" maxLength={40} placeholder={t('aciklamaOrnek')} />
            </Field>
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" size="sm" loading={pending}>
                {t('ekle')}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setAdding(false)}>
                {tArayuz('vazgec')}
              </Button>
            </div>
          </form>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
            <Plus /> {t('iletisimEkle')}
          </Button>
        ))}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Etiketler
// -----------------------------------------------------------------------------
export function CustomerTags({
  customerId,
  tags,
  allTags,
  canEdit,
}: {
  customerId: string;
  tags: { id: string; name: string }[];
  allTags: { id: string; name: string }[];
  canEdit: boolean;
}) {
  const t = useT(MUSTERI_FORMU);
  const tOrtak = useT(PANEL_ORTAK);
  const refresh = useRefresh();
  const [value, setValue] = useState('');
  const [pending, setPending] = useState(false);
  const listId = useId();
  const suggestions = allTags.filter((a) => !tags.some((x) => x.id === a.id));
  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-2" aria-label={t('etiketler')}>
        {tags.length === 0 && <li className="text-[13px] text-muted-foreground">{t('etiketYok')}</li>}
        {tags.map((tag) => (
          <li key={tag.id} className="inline-flex min-h-8 items-center gap-1 rounded-full bg-primary-soft py-1 pr-1 pl-3 text-[13px] font-semibold text-primary">
            <Tag className="size-3.5" aria-hidden />
            {tag.name}
            {canEdit && (
              <button
                type="button"
                className="ml-0.5 inline-flex size-8 items-center justify-center rounded-full pointer-coarse:size-11 hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
                aria-label={t('etiketKaldir', { ad: tag.name })}
                onClick={async () => void (await report(await removeCustomerTag(customerId, tag.id), refresh, tOrtak('kaydedildi')))}
              >
                <X className="size-3.5" />
              </button>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!value.trim()) return;
            setPending(true);
            const ok = await report(await addCustomerTag(customerId, value), refresh, tOrtak('kaydedildi'));
            setPending(false);
            if (ok) setValue('');
          }}
        >
          <label htmlFor={`${listId}-in`} className="sr-only">
            {t('etiketEkle')}
          </label>
          <Input id={`${listId}-in`} list={listId} value={value} onChange={(e) => setValue(e.target.value)} placeholder={t('etiketOrnek')} maxLength={40} className="flex-1" />
          <datalist id={listId}>
            {suggestions.map((s) => (
              <option key={s.id} value={s.name} />
            ))}
          </datalist>
          <Button type="submit" variant="outline" loading={pending} aria-label={t('etiketiEkle')}>
            <Plus />
          </Button>
        </form>
      )}
    </div>
  );
}

// -----------------------------------------------------------------------------
// Kopya kayıt birleştirme
// -----------------------------------------------------------------------------
export function DuplicateMerge({
  keepId,
  keepName,
  candidate,
}: {
  keepId: string;
  keepName: string;
  candidate: { id: string; fullName: string; reason: string };
}) {
  const t = useT(MUSTERI_FORMU);
  const tOrtak = useT(PANEL_ORTAK);
  const nedenler: Record<string, string> = etiketHaritasi(MUSTERI_FORMU, 'neden', t);
  const refresh = useRefresh();
  const [open, setOpen] = useState(false);
  const reasons = candidate.reason
    .split(',')
    .map((r) => nedenler[r] ?? r)
    .join(', ');
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <GitMerge /> {t('birlestir')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('birlestirSoru')}
        description={t('birlestirAciklama', { kopya: candidate.fullName, neden: reasons, kalan: keepName })}
        confirmLabel={t('birlestir')}
        onConfirm={async () => report(await mergeCustomers(keepId, candidate.id), refresh, tOrtak('kaydedildi'))}
      />
    </>
  );
}

// -----------------------------------------------------------------------------
// Kalıcı silme (yalnız sahip; onay metni yazılır)
// -----------------------------------------------------------------------------
export function PurgeCustomerDialog({ id, name }: { id: string; name: string }) {
  const t = useT(MUSTERI_FORMU);
  const tArayuz = useT(ARAYUZ);
  const router = useRouter();
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const uid = useId();
  return (
    <Dialog open={open} onOpenChange={(v) => !pending && setOpen(v)}>
      <DialogTrigger asChild>
        <Button variant="danger-ghost" size="sm" className="justify-start">
          <Trash2 /> {t('kaliciSilDugme')}
        </Button>
      </DialogTrigger>
      <DialogContent
        title={t('kaliciSilSoru')}
        description={t('kaliciSilAciklama', { ad: name })}
        size="sm"
        role="alertdialog"
      >
        <form
          className="mt-5 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setPending(true);
            const res = await purgeCustomer(id, text);
            setPending(false);
            if (!res.ok) return void toast.error(res.error);
            toast.success(res.message ?? t('silindi'));
            setOpen(false);
            router.push('/admin/musteriler');
          }}
        >
          <Field label={t('onaylamakIcin', { metin: PURGE_CONFIRMATION })} htmlFor={`${uid}-confirm`}>
            <Input id={`${uid}-confirm`} value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" autoCapitalize="characters" />
          </Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={pending}>
              {tArayuz('vazgec')}
            </Button>
            <Button type="submit" variant="danger" loading={pending} disabled={text.trim() !== PURGE_CONFIRMATION}>
              {t('kaliciSil')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
