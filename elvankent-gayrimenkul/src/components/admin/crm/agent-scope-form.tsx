"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Save } from "lucide-react";
import { toast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { setAgentScope } from "@/app/actions/admin-customers";
import {
  AGENT_SCOPE_HINTS,
  AGENT_SCOPE_LABELS,
  AGENT_SCOPES,
  type AgentScope,
} from "@/modules/crm/constants";

/** P2-A · Danışman görünürlük politikası (crm_settings.agent_scope). Karar veritabanında (RLS) uygulanır. */
export function AgentScopeForm({ initial }: { initial: AgentScope }) {
  const router = useRouter();
  const [value, setValue] = useState<AgentScope>(initial);
  const [pending, setPending] = useState(false);
  const [, start] = useTransition();
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        try {
          const res = await setAgentScope(value);
          if (!res.ok) return void toast.error(res.error);
          toast.success(res.message ?? "Kaydedildi.");
          start(() => router.refresh());
        } finally {
          setPending(false);
        }
      }}
    >
      <fieldset className="space-y-2.5">
        <legend className="sr-only">Danışman görünürlüğü</legend>
        {AGENT_SCOPES.map((s) => (
          <label
            key={s}
            className="flex cursor-pointer gap-3 rounded-xl border border-border p-3.5 transition has-[:checked]:border-primary has-[:checked]:bg-primary-soft/40 has-[:focus-visible]:ring-4 has-[:focus-visible]:ring-primary/15"
          >
            <input
              type="radio"
              name="agent_scope"
              value={s}
              checked={value === s}
              onChange={() => setValue(s)}
              className="mt-1 size-4 accent-primary"
            />
            <span>
              <span className="block text-[14px] font-semibold">
                {AGENT_SCOPE_LABELS[s]}
              </span>
              <span className="mt-0.5 block text-[13px] leading-relaxed text-muted-foreground">
                {AGENT_SCOPE_HINTS[s]}
              </span>
            </span>
          </label>
        ))}
      </fieldset>
      <Button
        type="submit"
        size="sm"
        loading={pending}
        disabled={value === initial}
      >
        <Save /> Kaydet
      </Button>
    </form>
  );
}
