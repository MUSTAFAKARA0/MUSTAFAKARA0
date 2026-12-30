'use client';

import { useRouter } from 'next/navigation';
import { useId, useRef, useState, useTransition } from 'react';
import { Save } from 'lucide-react';
import { toast } from '@/components/ui/toast';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Field, Input, Select, Textarea } from '@/components/ui/form-controls';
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
import { loadDistrictNeighborhoods } from '@/components/admin/use-neighborhoods';
import { saveCriteria } from '@/app/actions/admin-criteria';
import '@/lib/zod-tr';
import { CRITERIA_FIELD_LABELS, criteriaSchema, newRequestId, type CriteriaInput } from '@/modules/crm/criteria-schema';

/**
 * P2-D · Panel kriter düzenleyicisi (oluşturma / düzenleme / talepten dönüştürme). Kaydet tek bir sunucu eylemidir; istek kimliği
 * pencere açılışında üretilir (çift tıklama ikinci kayıt üretmez), düzenlemede sürüm gönderilir (eşzamanlı değişiklik reddedilir).
 */
export function CriteriaEditor({
  open,
  onClose,
  customerId,
  leadId,
  criteriaId,
  version,
  initial,
  taxonomy,
  reference,
  neighborhoodNames,
}: {
  open: boolean;
  onClose: () => void;
  customerId: string;
  leadId: string | null;
  criteriaId: string | null;
  version: number | null;
  initial: CriteriaInput;
  taxonomy: CriteriaTaxonomy;
  /** Talepten dönüştürmede eski serbest metin (yalnız gösterilir, otomatik çevrilmez) */
  reference?: { label: string; value: string }[];
  /** Düzenlemede mevcut mahalle adları (konum etiketleri "Mahalle" diye görünmesin) */
  neighborhoodNames?: Record<number, string>;
}) {
  const router = useRouter();
  const [refreshing, start] = useTransition();
  const uid = useId();
  const [value, setValue] = useState<CriteriaInput>(initial);
  const [requestId] = useState(newRequestId);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pendingLoc, setPendingLoc] = useState<PendingLocation>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const summaryRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const busy = saving || refreshing;
  const set = <K extends keyof CriteriaInput>(key: K, v: CriteriaInput[K]) => setValue((prev) => ({ ...prev, [key]: v }));

  // Hata gösterildikten sonra odak ilk hatalı alana (yoksa hata özetine) gider
  function focusFirstError() {
    requestAnimationFrame(() => {
      const el = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
      (el ?? summaryRef.current)?.focus();
    });
  }

  async function submit() {
    if (busy) return;
    // Seçilip "Konumu ekle"ye basılmamış konum kaybolmaz
    const data = withPendingLocation(value, pendingLoc);
    const parsed = criteriaSchema.safeParse(data);
    if (!parsed.success) {
      const e: Record<string, string> = {};
      for (const i of parsed.error.issues) e[String(i.path[0] ?? '_')] ??= i.message;
      setErrors(e);
      toast.error('Lütfen işaretli alanları kontrol edin.');
      focusFirstError();
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      const res = await saveCriteria({ id: criteriaId, customerId, leadId, version, requestId }, data);
      if (!res.ok) {
        toast.error(res.error);
        if (res.fieldErrors) {
          setErrors(Object.fromEntries(Object.entries(res.fieldErrors).map(([k, v]) => [k, Array.isArray(v) ? String(v[0]) : String(v)])));
          focusFirstError();
        }
        // Eski sürüm: pencere kapanır, sayfa güncel kayıtla yenilenir (eski değerle tekrar denenmez)
        if (res.code === 'version_conflict') {
          onClose();
          start(() => router.refresh());
        }
        return;
      }
      toast.success(res.message ?? 'Kaydedildi.');
      onClose();
      start(() => router.refresh());
    } catch {
      toast.error('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
    } finally {
      setSaving(false);
    }
  }

  const numberError = (k: 'budget_min' | 'budget_max' | 'm2_min' | 'm2_max') =>
    Number.isNaN(value[k] as number) ? 'Tam sayı girin (ör. 4.500.000).' : undefined;

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent
        title={criteriaId ? 'Arama kriterini düzenle' : leadId ? 'Talepten arama kriteri oluştur' : 'Yeni arama kriteri'}
        description="Müşterinin aradığı gayrimenkulü yapılandırılmış olarak kaydedin. Boş bırakılan alan “belirtilmedi” olarak kalır."
        size="xl"
      >
        <form
          ref={formRef}
          className="mt-5 space-y-6"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
          noValidate
        >
          {Object.keys(errors).length > 0 && (
            <div ref={summaryRef} tabIndex={-1} role="alert" className="rounded-xl bg-danger-soft px-4 py-3 text-[13px] text-danger outline-none">
              <p className="font-semibold">Kaydedilemedi; şunları kontrol edin:</p>
              <ul className="mt-1 list-disc pl-5">
                {Object.entries(errors).map(([k, m]) => (
                  <li key={k}>
                    {CRITERIA_FIELD_LABELS[k] ? `${CRITERIA_FIELD_LABELS[k]}: ` : ''}
                    {m}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {reference && reference.length > 0 && (
            <div className="rounded-xl border border-dashed border-border bg-surface-muted/60 px-4 py-3 text-[13px]">
              <p className="font-semibold">Talepteki serbest bilgiler (otomatik aktarılmaz, kontrol edip doldurun)</p>
              <dl className="mt-1.5 space-y-0.5 text-muted-foreground">
                {reference.map((r) => (
                  <div key={r.label} className="flex gap-2">
                    <dt className="shrink-0 font-medium">{r.label}:</dt>
                    <dd className="min-w-0 break-words">{r.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          <Field label="Kısa başlık" htmlFor={`${uid}-title`} optional hint="ör. Yatırımlık daire, Okula yakın kiralık">
            <Input id={`${uid}-title`} value={value.title ?? ''} maxLength={60} onChange={(e) => set('title', e.target.value)} />
          </Field>
          <section className="space-y-4" aria-labelledby={`${uid}-s1`}>
            <h3 id={`${uid}-s1`} className="text-[15px] font-bold">
              Ne arıyor?
            </h3>
            <PurposeFields value={value} set={set} idPrefix={uid} taxonomy={taxonomy} />
            <RoomPicker value={value} set={set} idPrefix={uid} />
          </section>
          <section className="space-y-4" aria-labelledby={`${uid}-s2`}>
            <h3 id={`${uid}-s2`} className="text-[15px] font-bold">
              Nerede?
            </h3>
            <LocationPicker
              value={value}
              set={set}
              taxonomy={taxonomy}
              loadNeighborhoods={loadDistrictNeighborhoods}
              onPendingChange={setPendingLoc}
              initialNames={neighborhoodNames}
            />
            {errors.locations && <p className="text-[13px] font-medium text-danger">{errors.locations}</p>}
          </section>
          <section className="grid gap-5 sm:grid-cols-2" aria-label="Bütçe ve alan">
            <BudgetField
              value={value}
              set={set}
              idPrefix={uid}
              error={errors.budget_max ?? errors.budget_min ?? numberError('budget_min') ?? numberError('budget_max')}
            />
            <AreaField value={value} set={set} idPrefix={uid} error={errors.m2_max ?? errors.m2_min ?? numberError('m2_min') ?? numberError('m2_max')} />
          </section>
          <details className="group rounded-xl border border-border">
            <summary className="flex min-h-11 cursor-pointer items-center px-4 text-[14px] font-semibold">
              Özellikler (zorunlu / tercih)
              {(value.required_feature_ids.length > 0 || value.preferred_feature_ids.length > 0) && (
                <span className="ml-2 text-[12.5px] font-normal text-muted-foreground">
                  {value.required_feature_ids.length} zorunlu · {value.preferred_feature_ids.length} tercih
                </span>
              )}
            </summary>
            <div className="border-t border-border p-4">
              <FeaturePicker value={value} set={set} taxonomy={taxonomy} />
              {errors.preferred_feature_ids && <p className="mt-2 text-[13px] font-medium text-danger">{errors.preferred_feature_ids}</p>}
            </div>
          </details>
          <section className="grid gap-4 sm:grid-cols-2" aria-label="Öncelik ve geçerlilik">
            <Field label="Öncelik" htmlFor={`${uid}-priority`}>
              <Select id={`${uid}-priority`} value={value.priority} onChange={(e) => set('priority', e.target.value as CriteriaInput['priority'])}>
                <option value="high">Yüksek</option>
                <option value="normal">Normal</option>
                <option value="low">Düşük</option>
              </Select>
            </Field>
            <Field label="Geçerlilik tarihi" htmlFor={`${uid}-valid`} optional hint="Bu tarihten sonra kriter güncelliğini yitirmiş sayılır.">
              <Input
                id={`${uid}-valid`}
                type="date"
                value={value.valid_until ?? ''}
                aria-invalid={Boolean(errors.valid_until) || undefined}
                onChange={(e) => set('valid_until', e.target.value || null)}
              />
            </Field>
          </section>
          <Field label="Not" htmlFor={`${uid}-notes`} optional hint="Ekip içi not. Sağlık, din gibi özel nitelikli kişisel veri yazmayın.">
            <Textarea id={`${uid}-notes`} rows={3} maxLength={1000} value={value.notes ?? ''} onChange={(e) => set('notes', e.target.value)} />
          </Field>
          {/* Pencerenin iç boşluğu kadar aşağıda: kaydırılan yazı düğmelerin altından görünmez */}
          <div className="sticky -bottom-5 z-10 -mx-5 -mb-5 flex flex-col-reverse gap-2 border-t border-border bg-surface px-5 py-3 sm:-bottom-6 sm:-mx-6 sm:-mb-6 sm:flex-row sm:justify-end sm:px-6">
            <Button type="button" variant="outline" onClick={onClose}>
              Vazgeç
            </Button>
            <Button type="submit" loading={busy}>
              {!busy && <Save />} Kaydet
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
