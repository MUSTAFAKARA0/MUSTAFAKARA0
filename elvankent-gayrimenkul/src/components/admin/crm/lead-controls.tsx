'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { useT } from '#i18n';
import { toast } from '@/components/ui/toast';
import { CalendarPlus, MessageSquarePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTrigger } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/form-controls';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { ILETISIM } from '@/i18n/tr/ortak/iletisim';
import { RANDEVU_FORMU } from '@/i18n/tr/panel/randevu-formu';
import { TALEP_EKRANI } from '@/i18n/tr/panel/talep-ekrani';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import { addLeadActivity, createAppointment, updateLead } from '@/app/actions/admin-crm';

/** Takip tarihi (datetime-local, Türkiye saati) */
export function FollowUpControl({ leadId, value, disabled }: { leadId: string; value: string | null; disabled?: boolean }) {
  const t = useT(TALEP_EKRANI);
  const router = useRouter();
  const [draft, setDraft] = useState(value ? toLocalInput(value) : '');
  const [pending, setPending] = useState(false);
  const [, startTransition] = useTransition();
  async function save(next: string) {
    setPending(true);
    const res = await updateLead(leadId, { next_follow_up_at: next ? fromLocalInput(next) : null });
    setPending(false);
    if (!res.ok) return void toast.error(res.error);
    toast.success(next ? t('takipKaydedildi') : t('takipKaldirildi'));
    startTransition(() => router.refresh());
  }
  return (
    <div>
      <label htmlFor="follow-up" className="mb-1.5 block text-[12.5px] font-semibold text-muted-foreground">
        {t('sonrakiTakip')}
      </label>
      <div className="flex gap-2">
        <Input id="follow-up" type="datetime-local" value={draft} onChange={(e) => setDraft(e.target.value)} disabled={disabled || pending} className="min-w-0" />
        <Button variant="outline" onClick={() => void save(draft)} loading={pending} disabled={disabled}>
          {t('kaydet')}
        </Button>
      </div>
      {value && !disabled && (
        <button type="button" className="mt-1.5 text-[12.5px] font-semibold text-muted-foreground hover:text-foreground" onClick={() => void save('')}>
          {t('takibiKaldir')}
        </button>
      )}
    </div>
  );
}

function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Tarayıcının saat dilimindeki değeri ISO (ofsetli) biçime çevirir */
function fromLocalInput(local: string): string {
  return new Date(local).toISOString();
}

export function ActivityComposer({ leadId }: { leadId: string }) {
  const t = useT(TALEP_EKRANI);
  const turler = etiketHaritasi(CRM, 'etkinlik', useT(CRM));
  const tIletisim = useT(ILETISIM);
  const router = useRouter();
  const [kind, setKind] = useState<'note' | 'call' | 'whatsapp' | 'email' | 'meeting'>('note');
  const [body, setBody] = useState('');
  const [pending, setPending] = useState(false);
  const [, startTransition] = useTransition();
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!body.trim()) return;
        setPending(true);
        const res = await addLeadActivity(leadId, kind, body);
        setPending(false);
        if (!res.ok) return void toast.error(res.error);
        setBody('');
        toast.success(t('kayitEklendi'));
        startTransition(() => router.refresh());
      }}
    >
      <div className="flex flex-col gap-3 sm:flex-row">
        <Select aria-label={t('kayitTuru')} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="sm:w-52">
          {(['note', 'call', 'whatsapp', 'email', 'meeting'] as const).map((k) => (
            <option key={k} value={k}>
              {turler[k]}
            </option>
          ))}
        </Select>
      </div>
      <label htmlFor="activity-body" className="sr-only">
        {t('not')}
      </label>
      <Textarea
        id="activity-body"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={3}
        maxLength={4000}
        placeholder={kind === 'call' ? t('gorusmeIpucu') : t('notIpucu')}
      />
      <p className="text-[12.5px] text-muted-foreground">{tIletisim('ozelVeriEkip')}</p>
      <div className="flex justify-end">
        <Button type="submit" loading={pending} disabled={!body.trim()}>
          {!pending && <MessageSquarePlus />} {t('kaydet')}
        </Button>
      </div>
    </form>
  );
}

export function NewAppointmentDialog({
  customers,
  properties,
  members,
  defaults,
  triggerLabel,
  triggerVariant = 'outline',
}: {
  customers: { id: string; label: string }[];
  properties: { id: string; label: string }[];
  members: { id: string; name: string }[];
  defaults?: { customerId?: string; propertyId?: string | null; leadId?: string };
  triggerLabel?: string;
  triggerVariant?: 'outline' | 'primary';
}) {
  const t = useT(RANDEVU_FORMU);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={triggerVariant} size="sm">
          <CalendarPlus /> {triggerLabel ?? t('olustur')}
        </Button>
      </DialogTrigger>
      <DialogContent title={t('baslik')} description={t('aciklama')} size="lg">
        <form
          className="mt-5 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const fd = new FormData(e.currentTarget);
            const date = String(fd.get('date') ?? '');
            const time = String(fd.get('time') ?? '');
            if (!date || !time) return setError(t('tarihSaatSecin'));
            setPending(true);
            setError(null);
            const res = await createAppointment({
              customer_id: String(fd.get('customer_id') ?? ''),
              property_id: String(fd.get('property_id') ?? '') || null,
              lead_id: defaults?.leadId ?? null,
              scheduled_at: new Date(`${date}T${time}`).toISOString(),
              duration_minutes: Number(fd.get('duration') ?? 45),
              note: String(fd.get('note') ?? '') || null,
              assigned_to: String(fd.get('assigned_to') ?? '') || null,
            });
            setPending(false);
            if (!res.ok) return setError(res.error);
            toast.success(t('olusturuldu'));
            setOpen(false);
            router.refresh();
          }}
        >
          <Field label={t('musteri')} htmlFor="ap-customer" required>
            <Select id="ap-customer" name="customer_id" defaultValue={defaults?.customerId ?? ''} required>
              <option value="">{t('secin')}</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('ilan')} htmlFor="ap-property" optional>
            <Select id="ap-property" name="property_id" defaultValue={defaults?.propertyId ?? ''}>
              <option value="">{t('genelGorusme')}</option>
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </Select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label={t('tarih')} htmlFor="ap-date" required>
              <Input id="ap-date" name="date" type="date" required />
            </Field>
            <Field label={t('saat')} htmlFor="ap-time" required>
              <Input id="ap-time" name="time" type="time" step={900} required />
            </Field>
            <Field label={t('sure')} htmlFor="ap-duration">
              <Select id="ap-duration" name="duration" defaultValue="45">
                {[15, 30, 45, 60, 90, 120].map((m) => (
                  <option key={m} value={m}>
                    {t('dakika', { n: m })}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label={t('sorumlu')} htmlFor="ap-assigned" optional>
            <Select id="ap-assigned" name="assigned_to" defaultValue="">
              <option value="">{t('atanmadi')}</option>
              {members.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label={t('not')} htmlFor="ap-note" optional>
            <Textarea id="ap-note" name="note" rows={2} maxLength={2000} />
          </Field>
          {error && (
            <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger">
              {error}
            </p>
          )}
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
