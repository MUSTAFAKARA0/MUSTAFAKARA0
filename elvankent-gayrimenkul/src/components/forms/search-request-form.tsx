'use client';

import Link from 'next/link';
import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Send } from 'lucide-react';
import { FormSuccess } from '@/components/forms/form-success';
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
import { getPublicDistricts, getPublicNeighborhoods, submitSearchRequest, type SearchRequestState } from '@/app/actions/public';
import { VISITOR_SENSITIVE_HINT } from '@/lib/sensitive-data-hint';
import { cn } from '@/lib/utils';
import '@/lib/zod-tr';
import { criteriaSchema, EMPTY_CRITERIA, newRequestId, type CriteriaInput } from '@/modules/crm/criteria-schema';

/**
 * P2-D · Ziyaretçi arama talebi formu: sade ve aşamalı (1 Ne arıyorsunuz → 2 Nerede, hangi bütçeyle → 3 İletişim). Kriter
 * alanlarının hiçbiri zorunlu değildir; boş bırakılan alan "belirtilmedi" olarak kaydedilir. Tema belirteçleriyle çizilir; her
 * tema için ayrı iş mantığı yoktur. Sunucuda doğrulanır; gizli alan, süre ve hız sınırıyla spam korunur; aynı gönderim
 * (çift tıklama, ağ tekrarı) tek kayıt üretir.
 */
const STEPS = ['Ne arıyorsunuz?', 'Nerede, hangi bütçeyle?', 'İletişim bilgileriniz'] as const;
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
/** Okunamayan liste "bu ilçede mahalle yok" gibi görünmesin: seçici hatayı kendisi yakalar */
async function loadNeighborhoods(district: number) {
  const rows = await getPublicNeighborhoods(district);
  if (!rows) throw new Error('Mahalleler yüklenemedi');
  return rows;
}
const stepOf = (keys: string[]) => STEP_KEYS.findIndex((ks) => keys.some((k) => ks.includes(k)));

export function SearchRequestForm({ taxonomy, className }: { taxonomy: CriteriaTaxonomy; className?: string }) {
  const uid = `sr${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [step, setStep] = useState(0);
  const [value, setValue] = useState<CriteriaInput>(EMPTY_CRITERIA);
  const [contact, setContact] = useState({ fullName: '', phone: '', email: '', message: '', kvkk: false, marketing: false, website: '' });
  const [state, setState] = useState<SearchRequestState>({ status: 'idle' });
  const [pending, setPending] = useState(false);
  const [requestId] = useState(newRequestId);
  const [pendingLoc, setPendingLoc] = useState<PendingLocation>(null);
  // Sayfayla yalnız iller gelir; seçilen ilin ilçeleri burada birikir (eklenmiş konumların adı kaybolmaz)
  const [districts, setDistricts] = useState(taxonomy.districts);
  const [districtLoad, setDistrictLoad] = useState<{ city: number; failed: boolean } | null>(null);
  const mountedAt = useRef(0);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const set = <K extends keyof CriteriaInput>(key: K, v: CriteriaInput[K]) => setValue((prev) => ({ ...prev, [key]: v }));

  useEffect(() => {
    mountedAt.current = Date.now();
  }, []);

  async function loadDistricts(city: number) {
    if (districts.some((d) => d.city_id === city)) return setDistrictLoad(null);
    setDistrictLoad({ city, failed: false });
    const rows = await getPublicDistricts(city).catch(() => null);
    if (rows) setDistricts((prev) => (prev.some((d) => d.city_id === city) ? prev : [...prev, ...rows]));
    // İl bu arada değiştiyse eski yanıt yeni ilin durumunu bozmaz
    setDistrictLoad((now) => (now?.city !== city ? now : rows ? null : { city, failed: true }));
  }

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
    const parsed = criteriaSchema.safeParse(withPendingLocation(value, pendingLoc));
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
      setState({ status: 'error', message: 'Bağlantı kurulamadı. Lütfen tekrar deneyin veya bizi arayın.' });
    } finally {
      setPending(false);
    }
  }

  if (state.status === 'success') return <FormSuccess message={state.message} className={className} />;

  const err = state.errors ?? {};
  const budgetErr =
    err.budget_max ??
    err.budget_min ??
    (Number.isNaN(value.budget_min as number) || Number.isNaN(value.budget_max as number) ? 'Tam sayı girin (ör. 4.500.000).' : undefined);
  const areaErr = err.m2_max ?? err.m2_min ?? (Number.isNaN(value.m2_min as number) || Number.isNaN(value.m2_max as number) ? 'Tam sayı girin.' : undefined);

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
      <ol className="flex gap-2" aria-label="Form adımları">
        {STEPS.map((s, i) => (
          <li key={s} className="flex-1" aria-current={i === step ? 'step' : undefined}>
            <span className={cn('block h-1.5 rounded-full', i <= step ? 'bg-primary' : 'bg-border')} aria-hidden />
            <span className="sr-only">
              {i + 1}. adım: {s}
              {i === step ? ' (şu an)' : i < step ? ' (tamamlandı)' : ''}
            </span>
          </li>
        ))}
      </ol>
      <h3 ref={headingRef} tabIndex={-1} className="font-display text-xl outline-none">
        <span className="numeric mr-2 text-[13px] font-semibold text-muted-foreground">
          {step + 1}/{STEPS.length}
        </span>
        {STEPS[step]}
      </h3>

      {/* Bot tuzağı: kullanıcılardan ve ekran okuyuculardan gizli */}
      <div aria-hidden inert className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={`${uid}-website`}>Web siteniz</label>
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
            taxonomy={{ ...taxonomy, districts }}
            loadNeighborhoods={loadNeighborhoods}
            max={5}
            onPendingChange={(p) => {
              setPendingLoc(p);
              if (p) void loadDistricts(p.city_id);
              else setDistrictLoad(null);
            }}
          />
          {districtLoad && !value.location_any && (
            <p role={districtLoad.failed ? 'alert' : 'status'} className={cn('text-[13px]', districtLoad.failed ? 'font-medium text-danger' : 'text-muted-foreground')}>
              {districtLoad.failed ? 'İlçeler yüklenemedi. ' : 'İlçeler yükleniyor…'}
              {districtLoad.failed && (
                <button type="button" onClick={() => void loadDistricts(districtLoad.city)} className="font-semibold underline underline-offset-2 pointer-coarse:min-h-11">
                  Yeniden dene
                </button>
              )}
            </p>
          )}
          {(err.locations || err.location_any) && <p className="text-[13px] font-medium text-danger">{err.locations ?? err.location_any}</p>}
          <BudgetField value={value} set={set} idPrefix={uid} error={budgetErr} />
          <AreaField value={value} set={set} idPrefix={uid} error={areaErr} />
          <details className="rounded-xl border border-border">
            <summary className="flex min-h-11 cursor-pointer items-center px-4 text-[14px] font-semibold">
              Gelişmiş tercihler (isteğe bağlı)
              {value.required_feature_ids.length + value.preferred_feature_ids.length > 0 && (
                <span className="ml-2 text-[12.5px] font-normal text-muted-foreground">
                  {value.required_feature_ids.length + value.preferred_feature_ids.length} seçili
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
          <Field label="Ad soyad" htmlFor={`${uid}-name`} error={err.fullName} required>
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
            Size ulaşabilmemiz için telefon <strong className="font-semibold text-foreground/85">veya</strong> e-posta yazın (en az biri).
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Telefon" htmlFor={`${uid}-phone`} error={err.phone}>
              <Input
                id={`${uid}-phone`}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="05XX XXX XX XX"
                maxLength={20}
                aria-describedby={`${uid}-reach`}
                value={contact.phone}
                onChange={(e) => setContact((c) => ({ ...c, phone: e.target.value }))}
                aria-invalid={Boolean(err.phone)}
              />
            </Field>
            <Field label="E-posta" htmlFor={`${uid}-email`} error={err.email}>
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
          <Field label="Eklemek istedikleriniz" htmlFor={`${uid}-msg`} optional hint={VISITOR_SENSITIVE_HINT} error={err.message}>
            <Textarea
              id={`${uid}-msg`}
              rows={3}
              maxLength={1000}
              value={contact.message}
              onChange={(e) => setContact((c) => ({ ...c, message: e.target.value }))}
            />
          </Field>
          <div className="space-y-3">
            <Checkbox
              id={`${uid}-kvkk`}
              checked={contact.kvkk}
              onChange={(e) => setContact((c) => ({ ...c, kvkk: e.target.checked }))}
              aria-invalid={Boolean(err.kvkk)}
              label={
                <>
                  Talebimin yanıtlanması amacıyla kişisel verilerimin işlenmesine ilişkin{' '}
                  <Link href="/kvkk" target="_blank" className="font-semibold text-primary-ink underline underline-offset-2">
                    KVKK Aydınlatma Metni
                  </Link>
                  &apos;ni okudum.
                </>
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
              label="Yeni ilan ve kampanyalardan haberdar olmak için benimle iletişime geçilmesine izin veriyorum. (İsteğe bağlı; talebimin yanıtlanması için gerekli değildir.)"
            />
          </div>
        </div>
      )}

      {step < STEPS.length - 1 && <p className="text-[12.5px] text-muted-foreground">Bilmediğiniz alanları boş bırakabilirsiniz.</p>}
      {state.status === 'error' && state.message && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger">
          {state.message}
        </p>
      )}

      <div className="flex gap-2">
        {step > 0 && (
          <Button type="button" variant="outline" size="lg" onClick={() => go(step - 1)}>
            <ArrowLeft aria-hidden /> Geri
          </Button>
        )}
        <Button type="submit" size="lg" className="flex-1" loading={pending}>
          {step < STEPS.length - 1 ? (
            <>
              İleri <ArrowRight aria-hidden />
            </>
          ) : pending ? (
            'Gönderiliyor…'
          ) : (
            <>
              <Send aria-hidden /> Talebi gönder
            </>
          )}
        </Button>
      </div>
    </form>
  );
}
