'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form-controls';
import { createOrganization, setOrganizationPlan, setOrganizationTrialEnd } from '@/app/actions/platform';
import { ExtensionPaymentFields, focusPaymentField, type PaymentFieldErrors } from '@/components/platform/extension-payment-fields';
import { InitialInvitationResult } from '@/components/platform/owner-invitation';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { formatDate } from '@/lib/format';
import { EMPTY_PAYMENT, parseExtensionPayment, paymentErrorField, type ExtensionPaymentInput } from '@/modules/billing/extension-payment';
import { istanbulDay } from '@/modules/billing/istanbul-day';
import { currentEnd, endedLateNote, initialPlanSelection, isAssignable, keptLateStart, movesPeriodForward, PAST_DUE_UNAVAILABLE, PERIOD_PATHS_UNAVAILABLE, PLAN_CONFIRM_CODE, TRIAL_PLAN_UNAVAILABLE, trialEndToKeep } from '@/modules/billing/plan-change';
import { PLAN_AAL2_REQUIRED, presetRenewalDay, renewalDayBounds, renewalEndFromDay, RENEWAL_PRESETS } from '@/modules/billing/subscription-term';
import type { InitialInvitation } from '@/modules/platform/invitations/service';

interface PlanFormProps {
  orgId: string;
  plans: { id: string; name: string }[];
  current: string | null;
  status: string | null;
  trialEndsAt: string | null;
  renewalAt: string | null;
  /** Dönem sonu geçince ne olur (modules/billing/term-rules.ts) */
  termRule: string;
  /** platform_change_trial_plan bu ortamda var mı: yoksa süren denemede paket değişikliği kapalıdır */
  trialPlanReady: boolean;
  /** platform_set_org_plan_typed bu ortamda var mı: yoksa dönemi ileri alan atama kapalıdır */
  periodPathsReady: boolean;
  /** Oturum iki adımlı doğrulanmış mı: plan ataması ödemesiz hak açar, yalnız aal2 (sunucu ve veritabanı da denetler) */
  aal2: boolean;
}

/**
 * Dönemi ileri alan işlemin "ücretsiz / havaleyle ödendi" seçimi ("Dönemi uzat" ile aynı alanlar ve aynı kayıt). `force`: veritabanı,
 * ekranın ileri saymadığı bir değişiklikte seçim istedi (ör. iptal bildirimi olan süresiz abonelik).
 */
function usePeriodPayment(id: string) {
  const [value, setValue] = useState<ExtensionPaymentInput>(EMPTY_PAYMENT);
  const [errors, setErrors] = useState<PaymentFieldErrors>({});
  const [forced, setForced] = useState(false);
  /** Alanı belli olan ret o alanın altında gösterilir ve odak oraya gider */
  function reject(code: string, message: string): boolean {
    const field = paymentErrorField(code);
    if (!field) return false;
    if (code === 'extension_type_required') setForced(true);
    setErrors({ [field]: message });
    setTimeout(() => focusPaymentField(id, field));
    return true;
  }
  /** Form gönderilmeden önceki denetim; geçerse true */
  function check(): boolean {
    setErrors({});
    const p = parseExtensionPayment(value);
    return p.ok || !reject(p.code, p.error);
  }
  /** Durum değişince önceki atamanın istediği seçim geçersizdir (ör. "Ödeme gecikmiş" seçim almaz) */
  function release() {
    setForced(false);
    setErrors({});
  }
  return { value, forced, reject, check, release, fields: <ExtensionPaymentFields id={id} legend="Bu dönem nasıl veriliyor?" value={value} errors={errors} onChange={setValue} /> };
}

/** Seçimler mevcut paket, durum ve dönem sonuyla açılır; bu değerler değişince alanlar yeniden kurulur (key). */
export function PlanForm(props: PlanFormProps) {
  return <PlanFields key={[props.current, props.status, props.trialEndsAt, props.renewalAt].join('|')} {...props} />;
}

/** Mevcut süreyi kısaltan ya da baştan başlatan atamayı sunucu onaysız reddeder, metni onay penceresinde gösterilir. */
function PlanFields({
  orgId,
  plans,
  current,
  status,
  trialEndsAt,
  renewalAt,
  termRule,
  trialPlanReady,
  periodPathsReady,
  aal2,
}: PlanFormProps) {
  const payment = usePeriodPayment('plan-payment');
  const router = useRouter();
  const [plan, setPlan] = useState(current ?? plans[0]?.id ?? '');
  const existing = { status, trialEndsAt, renewalAt };
  const end = currentEnd(existing);
  const [now] = useState(() => new Date());
  const [sub, setSub] = useState<string>(() => initialPlanSelection(existing, now).status);
  // ST: "Aktif" atamada dönem sonu zorunlu (dönem sonu olmayan aktif abonelik süresiz tam hak sayılır)
  const [renewal, setRenewal] = useState(() => initialPlanSelection(existing, now).renewalDay);
  // D-6: yarın … bugün+399 (sunucunun her zaman kabul ettiği aralık); "bugün" sunucuda da reddedilir
  const [bounds] = useState(() => renewalDayBounds());
  const [pending, setPending] = useState(false);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  // Atamadan sonraki tazeleme alanları yeniden kurar (key): bitene kadar kilitli kalır ki arada yapılan seçim sessizce silinmesin
  const [refreshing, startTransition] = useTransition();
  const busy = pending || refreshing;
  const keptTrialEnd = trialEndToKeep(existing, sub === 'trialing' ? 'trialing' : 'active', now);
  const trialPlanClosed = Boolean(keptTrialEnd) && !trialPlanReady;
  const target = isAssignable(sub) ? sub : 'active';
  const forward = !keptTrialEnd && ((sub !== 'active' || Boolean(renewal)) && movesPeriodForward(existing, target, sub === 'active' ? renewalEndFromDay(renewal) : null, now) || payment.forced);
  const periodClosed = forward && !periodPathsReady;
  const lateStart = keptLateStart(existing, target, now);
  const endedNote = endedLateNote(existing, target);
  const lateClosed = Boolean(lateStart) && !periodPathsReady;
  const base = end && end.getTime() > now.getTime() ? end : null;

  async function apply(confirmed: boolean): Promise<boolean> {
    setPending(true);
    try {
      const seenTrial = status === 'trialing' && trialEndsAt ? { plan: current ?? '', endsAt: trialEndsAt } : null;
      const res = await setOrganizationPlan(orgId, plan, sub, sub === 'active' ? renewal : null, confirmed, seenTrial, forward ? payment.value : null);
      if (!res.ok) {
        if (res.code === PLAN_CONFIRM_CODE && !confirmed) {
          setQuestion(res.error);
          setAsking(true);
        } else if (!payment.reject(res.code ?? '', res.error)) toast.error(res.error);
        return false;
      }
      toast.success(res.message ?? 'Plan güncellendi.');
      startTransition(() => router.refresh());
      return true;
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      data-testid="plan-form"
      noValidate
      className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        if (forward && !payment.check()) return;
        void apply(false);
      }}
    >
      <Field label="Plan" htmlFor="org-plan">
        <Select id="org-plan" value={plan} disabled={busy} onChange={(e) => setPlan(e.target.value)}>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Abonelik durumu" htmlFor="org-sub">
        <Select
          id="org-sub"
          value={sub}
          disabled={busy}
          onChange={(e) => {
            setSub(e.target.value);
            payment.release();
          }}
        >
          <option value="trialing">{status === 'trialing' ? 'Deneme' : 'Deneme (bugünden 14 gün)'}</option>
          <option value="active">Aktif (dönem sonu zorunlu)</option>
          <option value="past_due">Ödeme gecikmiş</option>
        </Select>
      </Field>
      <Button type="submit" loading={busy} disabled={!aal2 || (sub === 'active' && !renewal) || trialPlanClosed || periodClosed || lateClosed}>
        Uygula
      </Button>
      {!aal2 && (
        <p data-testid="plan-aal2-required" className="text-[13px] text-warning sm:col-span-3">
          {PLAN_AAL2_REQUIRED}
        </p>
      )}
      {keptTrialEnd && (
        <p data-testid="plan-trial-kept" className="text-[13px] text-muted-foreground sm:col-span-3">
          {trialPlanReady ? `Paket değişse de deneme bitişi korunur (${formatDate(keptTrialEnd)}).` : TRIAL_PLAN_UNAVAILABLE}
        </p>
      )}
      {lateStart && (
        <p data-testid="plan-late-kept" className="text-[13px] text-muted-foreground sm:col-span-3">
          {lateClosed ? PAST_DUE_UNAVAILABLE : lateStart.since && lateStart.since.getTime() > now.getTime() ? `Gecikme ek süresi dönem sonunda (${formatDate(lateStart.since)}) başlar; yeniden seçmek değiştirmez.` : `Gecikme ek süresi yeniden başlamaz; ilk başlangıcı${lateStart.since ? ` (${formatDate(lateStart.since)})` : ''} korunur.`}
        </p>
      )}
      {endedNote && (
        <p data-testid="plan-late-ended" className="text-[13px] text-muted-foreground sm:col-span-3">
          {endedNote}
        </p>
      )}
      {sub === 'active' && (
        <div className="grid grid-cols-1 gap-3 sm:col-span-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <Field
            label="Dönem sonu"
            htmlFor="org-renewal"
            hint={`Ödeme alınmaz; en çok 400 gün. ${termRule} Hazır dönemler ${base ? `mevcut bitişten (${formatDate(base)})` : 'bugünden'} sayar.`}
          >
            <Input id="org-renewal" type="date" value={renewal} disabled={busy} min={bounds.min} max={bounds.max} onChange={(e) => setRenewal(e.target.value)} required />
          </Field>
          <div className="flex gap-2">
            {RENEWAL_PRESETS.map((p) => {
              const day = presetRenewalDay(p.id, now, end);
              return (
                <Button key={p.id} type="button" variant="outline" size="sm" disabled={busy || day > bounds.max} title={day > bounds.max ? '400 gün sınırını aşıyor' : undefined} onClick={() => setRenewal(day)}>
                  {p.label}
                </Button>
              );
            })}
          </div>
        </div>
      )}
      {forward && aal2 && (
        <div className="grid grid-cols-1 gap-3 sm:col-span-3 sm:grid-cols-2" data-testid="plan-period-payment">
          {periodClosed ? (
            <p data-testid="plan-period-closed" className="rounded-xl bg-surface-muted px-4 py-3 text-[13.5px] text-muted-foreground sm:col-span-2">
              {PERIOD_PATHS_UNAVAILABLE}
            </p>
          ) : (
            payment.fields
          )}
        </div>
      )}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title="Mevcut süre değişecek"
        description={question}
        confirmLabel="Yine de uygula"
        onConfirm={() => apply(true)}
      />
    </form>
  );
}

export function CreateOrgForm({ plans }: { plans: { id: string; name: string }[] }) {
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<{ id: string; email: string; ownerAccount: 'invitation_pending' | 'existing_account'; invitation: InitialInvitation; warnings: string[] } | null>(null);

  if (done) {
    return (
      <div className="space-y-4">
        <p className="rounded-xl bg-success-soft p-4 text-[14px] text-success">Organizasyon oluşturuldu.</p>
        {done.warnings.length > 0 && (
          <ul role="alert" className="space-y-1.5 rounded-xl bg-warning-soft p-4 text-[13.5px] text-warning" data-testid="create-warnings">
            {done.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
        {done.ownerAccount === 'invitation_pending' ? (
          <div className="rounded-xl border border-border p-4">
            <InitialInvitationResult orgId={done.id} email={done.email} invitation={done.invitation} />
            <p className="mt-3 text-[12.5px] text-muted-foreground">Sahip şifresini davet e-postasındaki tek kullanımlık bağlantıyla kendisi belirler; şifre kimseye gösterilmez.</p>
          </div>
        ) : (
          <p className="text-[13.5px] text-muted-foreground">{done.email} adresli mevcut hesap sahip olarak eklendi; mevcut şifresiyle giriş yapar. Hesabına ve şifresine dokunulmadı; davet e-postası gönderilmedi.</p>
        )}
        <Button onClick={() => router.push(`/platform/organizasyonlar/${done.id}`)}>Organizasyona git</Button>
      </div>
    );
  }

  return (
    <form
      className="grid gap-5 sm:grid-cols-2"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setPending(true);
        setErrors({});
        setFormError(null);
        const res = await createOrganization({
          name: String(fd.get('name') ?? ''),
          slug: String(fd.get('slug') ?? ''),
          prefix: String(fd.get('prefix') ?? ''),
          plan: String(fd.get('plan') ?? ''),
          owner_name: String(fd.get('owner_name') ?? ''),
          owner_email: String(fd.get('owner_email') ?? ''),
        });
        setPending(false);
        if (!res.ok) {
          const next: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.fieldErrors ?? {})) next[k] = v[0];
          setErrors(next);
          if (!Object.keys(next).length) setFormError(res.error);
          return;
        }
        setDone({ id: res.data.id, email: res.data.ownerEmail, ownerAccount: res.data.ownerAccount, invitation: res.data.invitation, warnings: res.data.warnings });
        router.refresh();
      }}
    >
      <Field label="Organizasyon adı" htmlFor="co-name" required error={errors.name} className="sm:col-span-2">
        <Input id="co-name" name="name" maxLength={80} required placeholder="ör. Örnek Gayrimenkul" />
      </Field>
      <Field label="Kısa ad (alt alan adı)" htmlFor="co-slug" required error={errors.slug} hint="ornek → ornek.platformadresi.com">
        <Input id="co-slug" name="slug" maxLength={40} required placeholder="ornek" autoComplete="off" spellCheck={false} />
      </Field>
      <Field label="İlan no öneki" htmlFor="co-prefix" required error={errors.prefix} hint="2–5 harf; ilan numaraları ABC-2026-0001 biçiminde üretilir.">
        <Input id="co-prefix" name="prefix" maxLength={5} required placeholder="ABC" className="uppercase" autoComplete="off" />
      </Field>
      <Field label="Plan" htmlFor="co-plan" error={errors.plan} hint="Yeni organizasyon 14 günlük deneme süresiyle başlar.">
        <Select id="co-plan" name="plan" defaultValue={plans[0]?.id}>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="hidden sm:block" />
      <Field label="Sahip adı soyadı" htmlFor="co-owner-name" required error={errors.owner_name}>
        <Input id="co-owner-name" name="owner_name" maxLength={100} required autoComplete="off" />
      </Field>
      <Field label="Sahip e-postası" htmlFor="co-owner-email" required error={errors.owner_email} hint="Hesap yoksa oluşturulur ve sahibe şifresini kendisinin belirleyeceği aktivasyon daveti açılışla birlikte otomatik gönderilir.">
        <Input id="co-owner-email" name="owner_email" type="email" maxLength={160} required autoComplete="off" />
      </Field>
      {formError && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger sm:col-span-2">
          {formError}
        </p>
      )}
      <div className="sm:col-span-2">
        <Button type="submit" loading={pending}>
          Organizasyonu oluştur
        </Button>
      </div>
    </form>
  );
}

/** PILOT · deneme (pilot) bitiş tarihi; yalnız abonelik "Deneme" durumundayken gösterilir */
export function TrialEndForm({ orgId, endsAt, termRule, periodPathsReady }: { orgId: string; endsAt: string | null; termRule: string; periodPathsReady: boolean }) {
  const router = useRouter();
  const payment = usePeriodPayment('trial-payment');
  const currentDay = endsAt ? istanbulDay(new Date(endsAt)) : '';
  const [day, setDay] = useState(currentDay);
  const forward = Boolean(day) && (day > currentDay || payment.forced);
  const periodClosed = forward && !periodPathsReady;
  const [pending, setPending] = useState(false);
  // Kaydettikten sonraki tazeleme formu yeniden kurar (key): bitene kadar kilitli kalır ki arada yazılan tarih sessizce silinmesin
  const [refreshing, startTransition] = useTransition();
  const busy = pending || refreshing;
  return (
    <form
      data-testid="trial-end-form"
      noValidate
      className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        if (forward && !payment.check()) return;
        setPending(true);
        const res = await setOrganizationTrialEnd(orgId, day, forward ? payment.value : null);
        setPending(false);
        if (!res.ok) {
          if (!payment.reject(res.code ?? '', res.error)) toast.error(res.error);
          return;
        }
        toast.success(res.message ?? 'Güncellendi.');
        startTransition(() => router.refresh());
      }}
    >
      <Field label="Deneme / pilot bitişi" htmlFor="org-trial-end" hint={`Ödeme alınmaz; en çok 365 gün. ${termRule}`}>
        <Input id="org-trial-end" type="date" value={day} disabled={busy} onChange={(e) => setDay(e.target.value)} required />
      </Field>
      <Button type="submit" variant="outline" loading={busy} disabled={!day || periodClosed}>
        Bitişi kaydet
      </Button>
      {forward && (
        <div className="grid grid-cols-1 gap-3 sm:col-span-2 sm:grid-cols-2" data-testid="trial-period-payment">
          {periodClosed ? (
            <p data-testid="trial-period-closed" className="rounded-xl bg-surface-muted px-4 py-3 text-[13.5px] text-muted-foreground sm:col-span-2">
              {PERIOD_PATHS_UNAVAILABLE}
            </p>
          ) : (
            payment.fields
          )}
        </div>
      )}
    </form>
  );
}
