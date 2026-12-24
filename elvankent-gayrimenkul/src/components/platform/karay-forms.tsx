'use client';

import { useT } from '#i18n';
import type { T } from '@/i18n/cekirdek';
import { KARAYS_FORMLARI } from '@/i18n/tr/konsol/karays-formlari';
import { useRouter } from 'next/navigation';
import { useRef, useState, useTransition } from 'react';
import { flushSync } from 'react-dom';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Select, Textarea } from '@/components/ui/form-controls';
import { SaveBar } from '@/components/site-editor/site-actions';
import { firstFieldErrors, focusFirstInvalid } from '@/lib/field-errors';
import { leadStatus } from '@/modules/karay/lead-status';
import { addOrgNote, updateKarayLead, updateKarayProfile } from '@/app/actions/karay-admin';
import type { KarayProfileInput } from '@/modules/karay/profile-schema';


/** KARAY talebi: durum ve iç not (yalnızca süper admin) */
export function KarayLeadEditor({ id, status, note }: { id: string; status: string; note: string | null }) {
  const t = useT(KARAYS_FORMLARI);
  const router = useRouter();
  const [value, setValue] = useState(status);
  const [text, setText] = useState(note ?? '');
  const [pending, setPending] = useState(false);
  const [, startTransition] = useTransition();
  const dirty = value !== status || text !== (note ?? '');
  return (
    <form
      className="mt-3 grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)_auto] sm:items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        const res = await updateKarayLead(id, value, text);
        setPending(false);
        if (!res.ok) return void toast.error(res.error);
        toast.success(res.message ?? t('kaydedildi'));
        startTransition(() => router.refresh());
      }}
    >
      <Field label={t('durum')} htmlFor={`st-${id}`}>
        <Select id={`st-${id}`} value={value} onChange={(e) => setValue(e.target.value)}>
          {Object.entries(leadStatus(t)).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('icNot')} htmlFor={`nt-${id}`} optional>
        <Input id={`nt-${id}`} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} placeholder={t('icNotIpucu')} />
      </Field>
      <Button type="submit" size="md" loading={pending} disabled={!dirty}>
        {t('kaydet')}
      </Button>
    </form>
  );
}

type Values = { [K in keyof Omit<KarayProfileInput, 'indexable'>]: string } & { indexable: boolean };

const GROUPS = (t: T<typeof KARAYS_FORMLARI.tr>): { title: string; description: string; fields: { key: keyof Omit<Values, 'indexable'>; label: string; type?: string; textarea?: boolean; hint?: string; max: number }[] }[] => [
  {
    title: t('sirket'),
    description: t('sirketAciklama'),
    fields: [
      { key: 'company_name', label: t('sirketAdi'), max: 80 },
      { key: 'tagline', label: t('kisaTanim'), max: 160, hint: t('kisaTanimIpucu') },
    ],
  },
  {
    title: t('iletisim'),
    description: t('iletisimAciklama'),
    fields: [
      { key: 'contact_email', label: t('eposta'), type: 'email', max: 160 },
      { key: 'contact_phone', label: t('telefon'), type: 'tel', max: 30 },
      { key: 'whatsapp', label: 'WhatsApp', type: 'tel', max: 30 },
      { key: 'address', label: t('adres'), max: 240 },
      { key: 'city', label: t('sehir'), max: 80 },
      { key: 'website_url', label: t('webSitesi'), type: 'url', max: 300 },
    ],
  },
  {
    title: t('sosyal'),
    description: t('sosyalAciklama'),
    fields: [
      { key: 'linkedin_url', label: 'LinkedIn', type: 'url', max: 300 },
      { key: 'instagram_url', label: 'Instagram', type: 'url', max: 300 },
      { key: 'x_url', label: 'X', type: 'url', max: 300 },
      { key: 'youtube_url', label: 'YouTube', type: 'url', max: 300 },
    ],
  },
  {
    title: t('seo'),
    description: t('seoAciklama'),
    fields: [
      { key: 'seo_title', label: t('sayfaBasligi'), max: 70 },
      { key: 'seo_description', label: t('metaAciklama'), textarea: true, max: 200 },
    ],
  },
  {
    title: t('bildirimler'),
    description: t('bildirimlerAciklama'),
    fields: [{ key: 'lead_notify_emails', label: t('bildirimAdresleri'), textarea: true, max: 900 }],
  },
];

export function KarayProfileForm({ initial }: { initial: Values }) {
  const t = useT(KARAYS_FORMLARI);
  const router = useRouter();
  const [values, setValues] = useState<Values>(initial);
  const [pending, setPending] = useState(false);
  const [, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const rootRef = useRef<HTMLDivElement>(null);
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  return (
    <div ref={rootRef} className="max-w-4xl space-y-6">
      {GROUPS(t).map((g) => (
        <section key={g.title} className="rounded-2xl border border-border bg-surface p-5">
          <h2 className="text-[15px] font-bold">{g.title}</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">{g.description}</p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {g.fields.map((f) => (
              <Field key={f.key} label={f.label} htmlFor={`kp-${f.key}`} hint={f.hint} error={errors[f.key]} optional={f.key !== 'company_name'} className={f.textarea ? 'sm:col-span-2' : undefined}>
                {f.textarea ? (
                  <Textarea id={`kp-${f.key}`} rows={3} maxLength={f.max} value={values[f.key]} aria-invalid={Boolean(errors[f.key]) || undefined} aria-describedby={errors[f.key] ? `kp-${f.key}-error` : undefined} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} />
                ) : (
                  <Input id={`kp-${f.key}`} type={f.type ?? 'text'} maxLength={f.max} value={values[f.key]} aria-invalid={Boolean(errors[f.key]) || undefined} aria-describedby={errors[f.key] ? `kp-${f.key}-error` : undefined} onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} />
                )}
              </Field>
            ))}
          </div>
          {g.title.startsWith('SEO') && (
            <div className="mt-4">
              <Checkbox
                checked={values.indexable}
                onChange={(e) => setValues((v) => ({ ...v, indexable: e.target.checked }))}
                label={t('dizin')}
                description={t('dizinAciklama')}
              />
            </div>
          )}
        </section>
      ))}
      <SaveBar
        direct
        pending={pending}
        dirty={dirty}
        note={t('kaydetNotu')}
        onReset={() => {
          setValues(initial);
          setErrors({});
        }}
        onSave={async () => {
          setPending(true);
          const res = await updateKarayProfile(values);
          setPending(false);
          setErrors({});
          if (!res.ok) {
            flushSync(() => setErrors(firstFieldErrors(res.fieldErrors)));
            focusFirstInvalid(rootRef.current);
            return void toast.error(res.error);
          }
          toast.success(res.message ?? t('kaydedildi'));
          startTransition(() => router.refresh());
        }}
      />
    </div>
  );
}

/** KARAY iç notu ekleme (müşteri detayında; yalnızca süper admin) */
export function OrgNoteForm({ orgId }: { orgId: string }) {
  const t = useT(KARAYS_FORMLARI);
  const router = useRouter();
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [, startTransition] = useTransition();
  return (
    <form
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        const res = await addOrgNote(orgId, text);
        setPending(false);
        if (!res.ok) return void toast.error(res.error);
        toast.success(res.message ?? t('notEklendi'));
        setText('');
        startTransition(() => router.refresh());
      }}
    >
      <Field label={t('yeniNot')} htmlFor="org-note">
        <Textarea id="org-note" rows={3} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} placeholder={t('notIpucu')} />
      </Field>
      <div>
        <Button type="submit" size="sm" loading={pending} disabled={!text.trim()}>
          {t('notEkle')}
        </Button>
      </div>
    </form>
  );
}
