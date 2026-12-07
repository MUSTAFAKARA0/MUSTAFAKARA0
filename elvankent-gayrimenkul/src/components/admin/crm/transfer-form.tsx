"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { ArrowRightLeft } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Checkbox, Field, Select } from "@/components/ui/form-controls";
import { transferOwnership } from "@/app/actions/admin-customers";

/**
 * P2-A · Toplu danışman devri. Kaynak eski (pasif) üye de olabilir — ayrılan danışmanın kayıtları; hedef etkin üye ya da ortak havuz.
 * Devir yalnız atamayı değiştirir: yeni kayıt açmaz, kısıtlı abonelikte de açıktır. Eski danışmanın erişimi hemen kalkar.
 */
export function TransferForm({
  members,
}: {
  members: { id: string; name: string; active: boolean }[];
}) {
  const router = useRouter();
  const uid = useId();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [includeClosed, setIncludeClosed] = useState(true);
  const [open, setOpen] = useState(false);
  const [, start] = useTransition();
  const name = (id: string) => members.find((m) => m.id === id)?.name ?? "";
  const valid = Boolean(from) && from !== to;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Kimden" htmlFor={`${uid}-from`}>
          <Select
            id={`${uid}-from`}
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
              if (e.target.value === to) setTo("");
            }}
          >
            <option value="">Danışman seçin</option>
            {members.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
                {m.active ? "" : " (pasif)"}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Kime" htmlFor={`${uid}-to`}>
          <Select
            id={`${uid}-to`}
            value={to}
            onChange={(e) => setTo(e.target.value)}
          >
            <option value="">Ortak havuz (atanmamış)</option>
            {members
              .filter((m) => m.active && m.id !== from)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
          </Select>
        </Field>
      </div>
      <Checkbox
        checked={includeClosed}
        onChange={(e) => setIncludeClosed(e.target.checked)}
        label="Kapanmış talepleri ve geçmiş randevuları da devret"
        description="Önerilir: eski danışman bu müşterilerin geçmiş kayıtlarını da göremez."
      />
      <Button variant="outline" disabled={!valid} onClick={() => setOpen(true)}>
        <ArrowRightLeft /> Kayıtları devret
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Kayıtlar devredilsin mi?"
        description={`${name(from)} kişisine atanmış müşteriler, ${includeClosed ? "bütün talepler" : "açık talepler"} ve bekleyen randevular ${to ? name(to) : "ortak havuza"} geçer. ${name(from)} bu kayıtlara erişimini hemen kaybeder (görünürlük "herkes görür" değilse).`}
        confirmLabel="Devret"
        onConfirm={async () => {
          const res = await transferOwnership({
            from,
            to: to || null,
            includeClosed,
          });
          if (!res.ok) {
            toast.error(res.error);
            return false;
          }
          toast.success(
            `${res.data.customers} müşteri, ${res.data.leads} talep ve ${res.data.appointments} randevu devredildi.`,
          );
          setFrom("");
          start(() => router.refresh());
          return true;
        }}
      />
    </div>
  );
}
