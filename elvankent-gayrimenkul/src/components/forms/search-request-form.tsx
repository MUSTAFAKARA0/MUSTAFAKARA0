'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Send } from 'lucide-react';
import { FormSuccess } from '@/components/forms/form-success';
import { KvkkOkudum } from '@/components/forms/lead-form';
import { Button } from '@/components/ui/button';
import { Checkbox, Field, Input, Textarea } from '@/components/ui/form-controls';
import {
  AreaField,
  BudgetField,
  FeaturePicker,
  LocationPicker,
  PurposeFields,
  RoomPicker,
  withPendingLocation,
  type CriteriaTaxonomy,
  type PendingLocation,
} from '@/components/crm/criteria-fields';
import { getPublicNeighborhoods, submitSearchRequest, type SearchRequestState } from '@/app/actions/public';
import { useT } from '#i18n';
import { useFormTasima } from '@/hooks/use-form-tasima';
import { ILETISIM } from '@/i18n/tr/ortak/iletisim';
import { KRITER } from '@/i18n/tr/ortak/kriter';
import { ARAMA_TALEBI } from '@/i18n/tr/site/arama-talebi';
import { DIL } from '@/i18n/tr/site/dil';
import { TALEP_FORMU } from '@/i18n/tr/site/talep-formu';
import { vurgula } from '@/i18n/vurgula';
import { cn } from '@/lib/utils';
import '@/lib/zod-tr';
import { EMPTY_CRITERIA, makeCriteriaSchema, newRequestId, type CriteriaInput } from '@/modules/crm/criteria-schema';

/**
 * P2-D · Ziyaretçi arama talebi formu: sade ve aşamalı (1 Ne arıyorsunuz → 2 Nerede, hangi bütçeyle → 3 İletişim). Kriter
 * alanlarının hiçbiri zorunlu değildir; boş bırakılan alan "belirtilmedi" olarak kaydedilir. Tema belirteçleriyle çizilir; her
 * tema için ayrı iş mantığı yoktur. Sunucuda doğrulanır; gizli alan, süre ve hız sınırıyla spam korunur; aynı gönderim
 * (çift tıklama, ağ tekrarı) tek kayıt üretir.
 */
const STEPS = ['adim.0', 'adim.1', 'adim.2'] as const;
// Hata anahtarı → adım (sunucu ya da istemci hatasında kullanıcı ilgili adıma döner)
const STEP_KEYS: readonly (readonly string[])[] = [
  ['listing_type', 'category', 'property_type_ids', 'room_counts'],
  [
    'location_any',
    'locations',
    'budget_min',
    'budget_max',
    'currency',
    'budget_any',
    'm2_min',
    'm2_max',
    'm2_any',
    'required_feature_ids',
    'preferred_feature_ids',
    'valid_until',
  ],
];
const stepOf = (keys: string[]) => STEP_KEYS.findIndex((ks) => keys.some((k) => ks.includes(k)));

export function SearchRequestForm({ taxonomy, className }: { taxonomy: CriteriaTaxonomy; className?: string }) {
  const ta = useT(ARAMA_TALEBI);
  const tf = useT(TALEP_FORMU);
  const tIletisim = useT(ILETISIM);
  const tKriter = useT(KRITER);
  const sema = useMemo(() => makeCriteriaSchema(tKriter), [tKriter]);
  const uid = `sr${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [step, setStep] = useState(0);
  const [value, setValue] = useState<CriteriaInput>(EMPTY_CRITERIA);
  const [contact, setContact] = useState({ fullName: '', phone: '', email: '', message: '', kvkk: false, marketing: false, website: '' });
  const [state, setState] = useState<SearchRequestState>({ status: 'idle' });
  const [pending, setPending] = useState(false);
  const [requestId] = useState(newRequestId);
  const [pendingLoc, setPendingLoc] = useState<PendingLocation>(null);
  const mountedAt = useRef(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const set = <K extends keyof CriteriaInput>(key: K, v: CriteriaInput[K]) => setValue((prev) => ({ ...prev, [key]: v }));

  useEffect(() => {
    mountedAt.current = Date.now();
  }, []);

  // Dil değişince adım ve yazılanlar korunur; onay kutuları (metnin dili değişti) ve bot tuzağı taşınmaz
  const t = useT(DIL);
  const [onayYeniden, setOnayYeniden] = useState(false);
  useFormTasima(
    'arama-talebi',
    () => {
      if (state.status === 'success') return null;
      const { fullName, phone, email, message } = contact;
      return { step, value: withPendingLocation(value, pendingLoc), alanlar: { fullName, phone, email, message }, onayVardi: contact.kvkk || contact.marketing || onayYeniden };
    },
    (v) => {
      setStep(v.step);
      setValue(v.value);
      setContact((c) => ({ ...c, ...v.alanlar }));
      setOnayYeniden(v.onayVardi);
    },
  );

  function go(next: number, focusError = false) {
    setStep(next);
    // Adım değişince odak yeni adım başlığına; hata varsa ilk hatalı alana (ekran okuyucu ve klavye kullanıcısı yerini kaybetmez)
    requestAnimationFrame(() => {
      const bad = focusError ? formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]') : null;
      (bad ?? headingRef.current)?.focus();
    });
  }

  // "İleri": yalnız bu adımın alanları denetlenir; geçersizse adımda kalınır
  function next() {
    const parsed = sema.safeParse(withPendingLocation(value, pendingLoc));
    const errors: Record<string, string> = {};
    if (!parsed.success) for (const i of parsed.error.issues) errors[String(i.path[0] ?? '_')] ??= i.message;
    const own = Object.keys(errors).filter((k) => STEP_KEYS[step]?.includes(k));
    if (own.length > 0) {
      setState({ status: 'error', errors: Object.fromEntries(own.map((k) => [k, errors[k]!])) });
      go(step, true);
      return;
    }
    if (pendingLoc) setValue((v) => withPendingLocation(v, pendingLoc));
    setState({ status: 'idle' });
    go(step + 1);
  }

  async function submit() {
    if (pending) return;
    setPending(true);
    try {
      const res = await submitSearchRequest(
        {
          ...contact,
          email: contact.email || undefined,
          phone: contact.phone || undefined,
          message: contact.message || undefined,
          requestId,
          elapsed: Date.now() - mountedAt.current,
        },
        withPendingLocation(value, pendingLoc),
      );
      setState(res);
      if (res.status === 'error' && res.errors) {
        const at = stepOf(Object.keys(res.errors));
        go(at >= 0 ? at : step, true);
      }
    } catch {
      setState({ status: 'error', message: ta('baglantiYok') });
    } finally {
      setPending(false);
    }
  }

  if (state.status === 'success') return <FormSuccess message={state.message} className={className} />;

  const err = state.errors ?? {};
  const budgetErr =
    err.budget_max ??
    err.budget_min ??
    (Number.isNaN(value.budget_min as number) || Number.isNaN(value.budget_max as number) ? ta('tamSayiOrnekli') : undefined);
  const areaErr = err.m2_max ?? err.m2_min ?? (Number.isNaN(value.m2_min as number) || Number.isNaN(value.m2_max as number) ? ta('tamSayi') : undefined);

  return (
    <form
      ref={formRef}
      className={cn('space-y-5', className)}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (step < STEPS.length - 1) next();
        else void submit();
      }}
    >
      <ol className="flex gap-2" aria-label={ta('formAdimlari')}>
        {STEPS.map((s, i) => (
          <li key={s} className="flex-1" aria-current={i === step ? 'step' : undefined}>
            <span className={cn('block h-1.5 rounded-full', i <= step ? 'bg-primary' : 'bg-border')} aria-hidden />
            <span className="sr-only">{ta(i === step ? 'adimSimdi' : i < step ? 'adimTamam' : 'adimSirada', { sira: i + 1, ad: ta(s) })}</span>
          </li>
        ))}
      </ol>
      <h3 ref={headingRef} tabIndex={-1} className="font-display text-xl outline-none">
        <span className="numeric mr-2 text-[13px] font-semibold text-muted-foreground">
          {step + 1}/{STEPS.length}
        </span>
        {ta(STEPS[step]!)}
      </h3>

      {/* Bot tuzağı: kullanıcılardan ve ekran okuyuculardan gizli */}
      <div aria-hidden inert className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={`${uid}-website`}>{tf('webSiteniz')}</label>
        <input
          id={`${uid}-website`}
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={contact.website}
          onChange={(e) => setContact((c) => ({ ...c, website: e.target.value }))}
        />
      </div>

      {step === 0 && (
        <div className="space-y-5">
          <PurposeFields value={value} set={set} idPrefix={uid} taxonomy={taxonomy} compact />
          <RoomPicker value={value} set={set} idPrefix={uid} />
          {(err.room_counts || err.property_type_ids) && <p className="text-[13px] font-medium text-danger">{err.room_counts ?? err.property_type_ids}</p>}
        </div>
      )}

      {step === 1 && (
        <div className="space-y-5">
          <LocationPicker
            value={value}
            set={set}
            taxonomy={taxonomy}
            loadNeighborhoods={(d) => getPublicNeighborhoods(d)}
            max={5}
            onPendingChange={setPendingLoc}
          />
          {(err.locations || err.location_any) && <p className="text-[13px] font-medium text-danger">{err.locations ?? err.location_any}</p>}
          <BudgetField value={value} set={set} idPrefix={uid} error={budgetErr} />
          <AreaField value={value} set={set} idPrefix={uid} error={areaErr} />
          <details className="rounded-xl border border-border">
            <summary className="flex min-h-11 cursor-pointer items-center px-4 text-[14px] font-semibold">
              {ta('gelismis')}
              {value.required_feature_ids.length + value.preferred_feature_ids.length > 0 && (
                <span className="ml-2 text-[12.5px] font-normal text-muted-foreground">
                  {ta('secili', { n: value.required_feature_ids.length + value.preferred_feature_ids.length })}
                </span>
              )}
            </summary>
            <div className="border-t border-border p-4">
              <FeaturePicker value={value} set={set} taxonomy={taxonomy} />
              {(err.preferred_feature_ids || err.required_feature_ids) && (
                <p className="mt-2 text-[13px] font-medium text-danger">{err.preferred_feature_ids ?? err.required_feature_ids}</p>
              )}
            </div>
          </details>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <Field label={tf('adSoyad')} htmlFor={`${uid}-name`} error={err.fullName} required>
            <Input
              id={`${uid}-name`}
              autoComplete="name"
              maxLength={100}
              value={contact.fullName}
              onChange={(e) => setContact((c) => ({ ...c, fullName: e.target.value }))}
              aria-invalid={Boolean(err.fullName)}
            />
          </Field>
          <p id={`${uid}-reach`} className="text-[13px] text-muted-foreground">
            {vurgula(ta('ulasim', { veya: ta('veya') }), ta('veya'), <strong className="font-semibold text-foreground/85">{ta('veya')}</strong>)}
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={tf('telefon')} htmlFor={`${uid}-phone`} error={err.phone}>
              <Input
                id={`${uid}-phone`}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder={tf('telefonOrnek')}
                maxLength={20}
                aria-describedby={`${uid}-reach`}
                value={contact.phone}
                onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))}
                aria-invalid={Boolean(err.phone)}
              />
            </Field>
            <Field label={tf('eposta')} htmlFor={`${uid}-email`} error={err.email}>
              <Input
                id={`${uid}-email`}
                type="email"
                inputMode="email"
                autoComplete="email"
                maxLength={160}
                aria-describedby={`${uid}-reach`}
                value={contact.email}
                onChange={(e) => setContact((c) => ({ ...c, email: e.target.value }))}
                aria-invalid={Boolean(err.email)}
              />
            </Field>
          </div>
          <Field label={ta('eklemek')} htmlFor={`${uid}-msg`} optional hint={tIletisim('ozelVeriZiyaretci')} error={err.message}>
            <Textarea
              id={`${uid}-msg`}
              rows={3}
              maxLength={1000}
              value={contact.message}
              onChange={(e) => setContact((c) => ({ ...c, message: e.target.value }))}
            />
          </Field>
          <div className="space-y-3">
            {onayYeniden && !contact.kvkk && (
              <p role="status" className="text-[13px] font-medium text-foreground/85">
                {t('onayYeniden')}
              </p>
            )}
            <Checkbox
              id={`${uid}-kvkk`}
              checked={contact.kvkk}
              onChange={(e) => setContact((c) => ({ ...c, kvkk: e.target.checked }))}
              aria-invalid={Boolean(err.kvkk)}
              label={
                <KvkkOkudum />
              }
            />
            {err.kvkk && (
              <p role="alert" className="text-[13px] font-medium text-danger">
                {err.kvkk}
              </p>
            )}
            <Checkbox
              id={`${uid}-marketing`}
              checked={contact.marketing}
              onChange={(e) => setContact((c) => ({ ...c, marketing: e.target.checked }))}
              label={ta('pazarlama')}
            />
          </div>
        </div>
      )}

      {step < STEPS.length - 1 && <p className="text-[12.5px] text-muted-foreground">{ta('bosBirak')}</p>}
      {state.status === 'error' && state.message && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger">
          {state.message}
        </p>
      )}

      <div className="flex gap-2">
        {step > 0 && (
          <Button type="button" variant="outline" size="lg" onClick={() => go(step - 1)}>
            <ArrowLeft aria-hidden /> {ta('geri')}
          </Button>
        )}
        <Button type="submit" size="lg" className="flex-1" loading={pending}>
          {step < STEPS.length - 1 ? (
            <>
              {ta('ileri')} <ArrowRight aria-hidden />
            </>
          ) : pending ? (
            tf('gonderiliyor')
          ) : (
            <>
              <Send aria-hidden /> {ta('talebiGonder')}
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
