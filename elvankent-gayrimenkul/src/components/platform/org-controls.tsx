'use client';

import { OFIS_FORMLARI } from '@/i18n/tr/konsol/ofis-formlari';
import { useT } from '#i18n';
import { OFIS_FORMU } from '@/i18n/tr/konsol/ofis-formu';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/form-controls';
import { createOrganization, setOrganizationPlan, setOrganizationTrialEnd } from '@/app/actions/platform';
import { InitialInvitationResult } from '@/components/platform/owner-invitation';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useFormat } from '@/hooks/use-format';
import { ABONELIK_KURALI } from '@/i18n/tr/konsol/abonelik-kurali';
import { currentEnd, initialPlanSelection, PLAN_CONFIRM_CODE, trialEndToKeep } from '@/modules/billing/plan-change';
import { presetRenewalDay, renewalDayBounds, RENEWAL_PRESETS } from '@/modules/billing/subscription-term';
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
  /** Oturum iki adımlı doğrulanmış mı: plan ataması ödemesiz hak açar, yalnız aal2 (sunucu ve veritabanı da denetler) */
  aal2: boolean;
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
  aal2,
}: PlanFormProps) {
  const t = useT(OFIS_FORMLARI);
  const kural = useT(ABONELIK_KURALI);
  const { formatDate } = useFormat();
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
  const base = end && end.getTime() > now.getTime() ? end : null;

  async function apply(confirmed: boolean): Promise<boolean> {
    setPending(true);
    try {
      const seenTrial = status === 'trialing' && trialEndsAt ? { plan: current ?? '', endsAt: trialEndsAt } : null;
      const res = await setOrganizationPlan(orgId, plan, sub, sub === 'active' ? renewal : null, confirmed, seenTrial);
      if (!res.ok) {
        if (res.code === PLAN_CONFIRM_CODE && !confirmed) {
          setQuestion(res.error);
          setAsking(true);
        } else toast.error(res.error);
        return false;
      }
      toast.success(res.message ?? t('planGuncellendi'));
      startTransition(() => router.refresh());
      return true;
    } finally {
      setPending(false);
    }
  }

  return (
    <form
      data-testid="plan-form"
      className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end"
      onSubmit={(e) => {
        e.preventDefault();
        void apply(false);
      }}
    >
      <Field label={t('plan')} htmlFor="org-plan">
        <Select id="org-plan" value={plan} disabled={busy} onChange={(e) => setPlan(e.target.value)}>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field label={t('abonelikDurumu')} htmlFor="org-sub">
        <Select id="org-sub" value={sub} disabled={busy} onChange={(e) => setSub(e.target.value)}>
          <option value="trialing">{status === 'trialing' ? t('deneme') : t('denemeYeni')}</option>
          <option value="active">{t('aktif')}</option>
          <option value="past_due">{t('gecikmis')}</option>
        </Select>
      </Field>
      <Button type="submit" loading={busy} disabled={!aal2 || (sub === 'active' && !renewal) || trialPlanClosed}>
        {t('uygula')}
      </Button>
      {!aal2 && (
        <p data-testid="plan-aal2-required" className="text-[13px] text-warning sm:col-span-3">
          {kural('ikiAdimGerekli')}
        </p>
      )}
      {keptTrialEnd && (
        <p data-testid="plan-trial-kept" className="text-[13px] text-muted-foreground sm:col-span-3">
          {trialPlanReady ? t('denemeKorunur', { tarih: formatDate(keptTrialEnd) }) : kural('denemePlaniKapali')}
        </p>
      )}
      {sub === 'active' && (
        <div className="grid grid-cols-1 gap-3 sm:col-span-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <Field
            label={t('donemSonu')}
            htmlFor="org-renewal"
            hint={t('donemIpucu', { kural: termRule, nereden: base ? t('mevcutBitisten', { tarih: formatDate(base) }) : t('bugunden') })}
          >
            <Input id="org-renewal" type="date" value={renewal} disabled={busy} min={bounds.min} max={bounds.max} onChange={(e) => setRenewal(e.target.value)} required />
          </Field>
          <div className="flex gap-2">
            {RENEWAL_PRESETS.map((p) => {
              const day = presetRenewalDay(p.id, now, end);
              return (
                <Button key={p.id} type="button" variant="outline" size="sm" disabled={busy || day > bounds.max} title={day > bounds.max ? t('sinirAsiyor') : undefined} onClick={() => setRenewal(day)}>
                  {kural(`hazir.${p.id}`)}
                </Button>
              );
            })}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={asking}
        onOpenChange={setAsking}
        title={t('sureDegisecek')}
        description={question}
        confirmLabel={t('yineDeUygula')}
        onConfirm={() => apply(true)}
      />
    </form>
  );
}

export function CreateOrgForm({ plans }: { plans: { id: string; name: string }[] }) {
  const t = useT(OFIS_FORMU);
  const router = useRouter();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState<{ id: string; email: string; ownerAccount: 'invitation_pending' | 'existing_account'; invitation: InitialInvitation; warnings: string[] } | null>(null);

  if (done) {
    return (
      <div className="space-y-4">
        <p className="rounded-xl bg-success-soft p-4 text-[14px] text-success">{t('olusturuldu')}</p>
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
            <p className="mt-3 text-[12.5px] text-muted-foreground">{t('sahipSifresi')}</p>
          </div>
        ) : (
          <p className="text-[13.5px] text-muted-foreground">{t('mevcutHesap', { eposta: done.email })}</p>
        )}
        <Button onClick={() => router.push(`/platform/organizasyonlar/${done.id}`)}>{t('ofiseGit')}</Button>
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
      <Field label={t('ad')} htmlFor="co-name" required error={errors.name} className="sm:col-span-2">
        <Input id="co-name" name="name" maxLength={80} required placeholder={t('adIpucu')} />
      </Field>
      <Field label={t('kisaAd')} htmlFor="co-slug" required error={errors.slug} hint={t('kisaAdIpucu')}>
        <Input id="co-slug" name="slug" maxLength={40} required placeholder={t('kisaAdOrnek')} autoComplete="off" spellCheck={false} />
      </Field>
      <Field label={t('onek')} htmlFor="co-prefix" required error={errors.prefix} hint={t('onekIpucu')}>
        <Input id="co-prefix" name="prefix" maxLength={5} required placeholder="ABC" className="uppercase" autoComplete="off" />
      </Field>
      <Field label={t('plan')} htmlFor="co-plan" error={errors.plan} hint={t('planIpucu')}>
        <Select id="co-plan" name="plan" defaultValue={plans[0]?.id}>
          {plans.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      <div className="hidden sm:block" />
      <Field label={t('sahipAdi')} htmlFor="co-owner-name" required error={errors.owner_name}>
        <Input id="co-owner-name" name="owner_name" maxLength={100} required autoComplete="off" />
      </Field>
      <Field label={t('sahipEposta')} htmlFor="co-owner-email" required error={errors.owner_email} hint={t('sahipEpostaIpucu')}>
        <Input id="co-owner-email" name="owner_email" type="email" maxLength={160} required autoComplete="off" />
      </Field>
      {formError && (
        <p role="alert" className="rounded-xl bg-danger-soft px-3.5 py-2.5 text-sm font-medium text-danger sm:col-span-2">
          {formError}
        </p>
      )}
      <div className="sm:col-span-2">
        <Button type="submit" loading={pending}>
          {t('olustur')}
        </Button>
      </div>
    </form>
  );
}

/** PILOT · deneme (pilot) bitiş tarihi; yalnız abonelik "Deneme" durumundayken gösterilir */
export function TrialEndForm({ orgId, endsAt, termRule }: { orgId: string; endsAt: string | null; termRule: string }) {
  const t = useT(OFIS_FORMLARI);
  const router = useRouter();
  const [day, setDay] = useState(endsAt ? new Date(endsAt).toLocaleDateString('sv-SE', { timeZone: 'Europe/Istanbul' }) : '');
  const [pending, setPending] = useState(false);
  const [, startTransition] = useTransition();
  return (
    <form
      data-testid="trial-end-form"
      className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        const res = await setOrganizationTrialEnd(orgId, day);
        setPending(false);
        if (!res.ok) return void toast.error(res.error);
        toast.success(res.message ?? t('guncellendi'));
        startTransition(() => router.refresh());
      }}
    >
      <Field label={t('denemeBitisi')} htmlFor="org-trial-end" hint={t('denemeIpucu', { kural: termRule })}>
        <Input id="org-trial-end" type="date" value={day} onChange={(e) => setDay(e.target.value)} required />
      </Field>
      <Button type="submit" variant="outline" loading={pending} disabled={!day}>
        {t('bitisiKaydet')}
      </Button>
    </form>
  );
}
