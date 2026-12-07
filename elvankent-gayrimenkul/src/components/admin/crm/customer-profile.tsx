"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import {
  GitMerge,
  Mail,
  MessageCircle,
  Phone,
  Plus,
  Save,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Dialog, DialogContent, DialogTrigger } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/form-controls";
import {
  addCustomerContact,
  addCustomerTag,
  mergeCustomers,
  purgeCustomer,
  removeCustomerContact,
  removeCustomerTag,
  updateCustomerProfile,
} from "@/app/actions/admin-customers";
import {
  CONTACT_KINDS,
  CUSTOMER_TYPE_LABELS,
  CUSTOMER_TYPES,
  LIFECYCLE_LABELS,
  LIFECYCLE_STAGES,
  PREFERRED_CONTACT_LABELS,
  PURGE_CONFIRMATION,
  type ContactKind,
  type CustomerType,
  type LifecycleStage,
} from "@/modules/crm/constants";
import type { ActionResult } from "@/platform/actions";

function useRefresh() {
  const router = useRouter();
  const [, start] = useTransition();
  return () => start(() => router.refresh());
}

async function report(
  res: ActionResult<unknown>,
  refresh: () => void,
): Promise<boolean> {
  if (!res.ok) {
    toast.error(res.error);
    return false;
  }
  toast.success(res.message ?? "Kaydedildi.");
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
  initial: {
    stage: LifecycleStage | null;
    customerType: CustomerType | null;
    preferredContact: ContactKind | null;
    area: string | null;
  };
  disabled?: boolean;
}) {
  const refresh = useRefresh();
  const [pending, setPending] = useState(false);
  const uid = useId();
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const s = (k: string) => String(fd.get(k) ?? "");
        setPending(true);
        try {
          const res = await updateCustomerProfile(id, {
            lifecycle_stage: s("lifecycle_stage") as LifecycleStage,
            customer_type: (s("customer_type") || null) as CustomerType | null,
            preferred_contact: (s("preferred_contact") ||
              null) as ContactKind | null,
            area: s("area"),
          });
          await report(res, refresh);
        } finally {
          setPending(false);
        }
      }}
    >
      <Field label="Yaşam döngüsü" htmlFor={`${uid}-stage`}>
        <Select
          id={`${uid}-stage`}
          name="lifecycle_stage"
          defaultValue={initial.stage ?? "prospect"}
          disabled={disabled}
        >
          {LIFECYCLE_STAGES.map((s) => (
            <option key={s} value={s}>
              {LIFECYCLE_LABELS[s]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Müşteri tipi" htmlFor={`${uid}-type`} optional>
        <Select
          id={`${uid}-type`}
          name="customer_type"
          defaultValue={initial.customerType ?? ""}
          disabled={disabled}
        >
          <option value="">Belirtilmedi</option>
          {CUSTOMER_TYPES.map((t) => (
            <option key={t} value={t}>
              {CUSTOMER_TYPE_LABELS[t]}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Tercih ettiği iletişim" htmlFor={`${uid}-pref`} optional>
        <Select
          id={`${uid}-pref`}
          name="preferred_contact"
          defaultValue={initial.preferredContact ?? ""}
          disabled={disabled}
        >
          <option value="">Belirtilmedi</option>
          {CONTACT_KINDS.map((k) => (
            <option key={k} value={k}>
              {PREFERRED_CONTACT_LABELS[k]}
            </option>
          ))}
        </Select>
      </Field>
      <Field
        label="İlgilendiği bölge"
        htmlFor={`${uid}-area`}
        optional
        hint="Mahalle düzeyinde; açık adres yazmayın."
      >
        <Input
          id={`${uid}-area`}
          name="area"
          defaultValue={initial.area ?? ""}
          maxLength={120}
          disabled={disabled}
        />
      </Field>
      {!disabled && (
        <div className="sm:col-span-2">
          <Button type="submit" size="sm" loading={pending}>
            <Save /> Profili kaydet
          </Button>
        </div>
      )}
    </form>
  );
}

// -----------------------------------------------------------------------------
// Ek iletişim bilgileri
// -----------------------------------------------------------------------------
const CONTACT_ICON = {
  phone: Phone,
  whatsapp: MessageCircle,
  email: Mail,
} as const;

export function CustomerContacts({
  customerId,
  contacts,
  canEdit,
}: {
  customerId: string;
  contacts: {
    id: string;
    kind: ContactKind;
    value: string;
    label: string | null;
  }[];
  canEdit: boolean;
}) {
  const refresh = useRefresh();
  const [adding, setAdding] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const uid = useId();
  return (
    <div className="space-y-3">
      {contacts.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">
          Ek iletişim bilgisi yok.
        </p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {contacts.map((c) => {
            const Icon = CONTACT_ICON[c.kind];
            const href =
              c.kind === "email"
                ? `mailto:${c.value}`
                : c.kind === "whatsapp"
                  ? `https://wa.me/${c.value.replace(/\D/g, "").replace(/^0/, "90")}`
                  : `tel:${c.value.replace(/[^+0-9]/g, "")}`;
            return (
              <li
                key={c.id}
                className="flex min-h-12 items-center gap-3 px-3 py-2"
              >
                <Icon
                  className="size-4 shrink-0 text-muted-foreground"
                  aria-hidden
                />
                <a
                  href={href}
                  className="numeric min-w-0 flex-1 truncate text-[14px] font-medium hover:underline"
                  {...(c.kind === "whatsapp"
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                >
                  {c.value}
                  {c.label && (
                    <span className="ml-2 text-[12.5px] font-normal text-muted-foreground">
                      {c.label}
                    </span>
                  )}
                </a>
                {canEdit && (
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`${c.value} bilgisini kaldır`}
                    onClick={async () =>
                      void (await report(
                        await removeCustomerContact(customerId, c.id),
                        refresh,
                      ))
                    }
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
                kind: String(fd.get("kind")) as ContactKind,
                value: String(fd.get("value") ?? ""),
                label: String(fd.get("label") ?? ""),
              });
              setPending(false);
              if (!res.ok) {
                setError(res.fieldErrors?.value?.[0] ?? res.error);
                return;
              }
              setError(undefined);
              setAdding(false);
              await report(res, refresh);
            }}
          >
            <Field label="Tür" htmlFor={`${uid}-kind`}>
              <Select id={`${uid}-kind`} name="kind" defaultValue="phone">
                {CONTACT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {PREFERRED_CONTACT_LABELS[k]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Numara / adres"
              htmlFor={`${uid}-value`}
              error={error}
              required
            >
              <Input
                id={`${uid}-value`}
                name="value"
                maxLength={160}
                required
                autoComplete="off"
              />
            </Field>
            <Field
              label="Açıklama"
              htmlFor={`${uid}-label`}
              optional
              className="sm:col-span-2"
            >
              <Input
                id={`${uid}-label`}
                name="label"
                maxLength={40}
                placeholder="ör. İş telefonu, eşi"
              />
            </Field>
            <div className="flex gap-2 sm:col-span-2">
              <Button type="submit" size="sm" loading={pending}>
                Ekle
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setAdding(false)}
              >
                Vazgeç
              </Button>
            </div>
          </form>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setAdding(true)}>
            <Plus /> İletişim bilgisi ekle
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
  const refresh = useRefresh();
  const [value, setValue] = useState("");
  const [pending, setPending] = useState(false);
  const listId = useId();
  const suggestions = allTags.filter((t) => !tags.some((x) => x.id === t.id));
  return (
    <div className="space-y-3">
      <ul className="flex flex-wrap gap-2" aria-label="Etiketler">
        {tags.length === 0 && (
          <li className="text-[13px] text-muted-foreground">Etiket yok.</li>
        )}
        {tags.map((t) => (
          <li
            key={t.id}
            className="inline-flex min-h-8 items-center gap-1 rounded-full bg-primary-soft py-1 pr-1 pl-3 text-[13px] font-semibold text-primary"
          >
            <Tag className="size-3.5" aria-hidden />
            {t.name}
            {canEdit && (
              <button
                type="button"
                className="ml-0.5 inline-flex size-8 items-center justify-center rounded-full pointer-coarse:size-11 hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
                aria-label={`${t.name} etiketini kaldır`}
                onClick={async () =>
                  void (await report(
                    await removeCustomerTag(customerId, t.id),
                    refresh,
                  ))
                }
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
            const ok = await report(
              await addCustomerTag(customerId, value),
              refresh,
            );
            setPending(false);
            if (ok) setValue("");
          }}
        >
          <label htmlFor={`${listId}-in`} className="sr-only">
            Etiket ekle
          </label>
          <Input
            id={`${listId}-in`}
            list={listId}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="Etiket ekle (ör. Yatırımcı)"
            maxLength={40}
            className="flex-1"
          />
          <datalist id={listId}>
            {suggestions.map((t) => (
              <option key={t.id} value={t.name} />
            ))}
          </datalist>
          <Button
            type="submit"
            variant="outline"
            loading={pending}
            aria-label="Etiketi ekle"
          >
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
const REASON_LABELS: Record<string, string> = {
  phone: "aynı telefon",
  email: "aynı e-posta",
};

export function DuplicateMerge({
  keepId,
  keepName,
  candidate,
}: {
  keepId: string;
  keepName: string;
  candidate: { id: string; fullName: string; reason: string };
}) {
  const refresh = useRefresh();
  const [open, setOpen] = useState(false);
  const reasons = candidate.reason
    .split(",")
    .map((r) => REASON_LABELS[r] ?? r)
    .join(", ");
  return (
    <>
      <Button variant="outline" size="sm" onClick={() => setOpen(true)}>
        <GitMerge /> Birleştir
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Kayıtlar birleştirilsin mi?"
        description={`"${candidate.fullName}" (${reasons}) kaydının talepleri, randevuları, seçkileri, etiketleri ve iletişim bilgileri "${keepName}" kaydına taşınır. Kopya kayıt çöp kutusuna alınır.`}
        confirmLabel="Birleştir"
        onConfirm={async () =>
          report(await mergeCustomers(keepId, candidate.id), refresh)
        }
      />
    </>
  );
}

// -----------------------------------------------------------------------------
// Kalıcı silme (yalnız sahip; onay metni yazılır)
// -----------------------------------------------------------------------------
export function PurgeCustomerDialog({
  id,
  name,
}: {
  id: string;
  name: string;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [pending, setPending] = useState(false);
  const [open, setOpen] = useState(false);
  const uid = useId();
  return (
    <Dialog open={open} onOpenChange={(v) => !pending && setOpen(v)}>
      <DialogTrigger asChild>
        <Button variant="danger-ghost" size="sm" className="justify-start">
          <Trash2 /> Kalıcı olarak sil (yalnız sahip)
        </Button>
      </DialogTrigger>
      <DialogContent
        title="Müşteri kalıcı olarak silinsin mi?"
        description={`"${name}" ve bağlı tüm talepler, notlar, randevular ve seçkiler geri alınamaz şekilde silinir. Silme kaydı (yalnız kayıt kimliği) KVKK defterinde tutulur; yedekten geri yüklemede yeniden uygulanır.`}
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
            toast.success(res.message ?? "Silindi.");
            setOpen(false);
            router.push("/admin/musteriler");
          }}
        >
          <Field
            label={`Onaylamak için "${PURGE_CONFIRMATION}" yazın`}
            htmlFor={`${uid}-confirm`}
          >
            <Input
              id={`${uid}-confirm`}
              value={text}
              onChange={(e) => setText(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
            />
          </Field>
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button
              type="button"
              variant="outline"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              Vazgeç
            </Button>
            <Button
              type="submit"
              variant="danger"
              loading={pending}
              disabled={text.trim() !== PURGE_CONFIRMATION}
            >
              Kalıcı olarak sil
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
