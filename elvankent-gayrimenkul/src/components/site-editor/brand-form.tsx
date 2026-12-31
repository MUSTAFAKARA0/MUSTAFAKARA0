"use client";

import { useRef, useState } from "react";
import { useSavedValue } from "@/components/common/dirty-guard";
import { flushSync } from "react-dom";
import { toast } from "@/components/ui/toast";
import { Panel } from "@/components/panel/ui";
import { Field, Input, Textarea } from "@/components/ui/form-controls";
import { ColorInput } from "@/components/site-editor/appearance-forms";
import { SaveBar, useSaveRefresh, useSiteEditor } from "@/components/site-editor/site-actions";
import type { BrandInput } from "@/site-editor/brand-input";
import { firstFieldErrors, focusFirstInvalid } from "@/lib/field-errors";
import { sameValue } from "@/lib/same-value";

type Values = { [K in keyof BrandInput]-?: string };

type BrandGroup = "colors" | "identity" | "contact" | "social";
const ALL_GROUPS: readonly BrandGroup[] = [
  "colors",
  "identity",
  "contact",
  "social",
];

const GROUPS: {
  id: BrandGroup;
  title: string;
  description?: string;
  fields: {
    key: keyof Values;
    label: string;
    type?: string;
    textarea?: boolean;
    hint?: string;
    required?: boolean;
    max: number;
  }[];
}[] = [
  {
    id: "identity",
    title: "Kimlik",
    fields: [
      { key: "display_name", label: "Firma adı", required: true, max: 80 },
      {
        key: "short_name",
        label: "Kısa ad",
        hint: "Dar ekranlarda ve sekme başlıklarında kullanılabilir.",
        max: 40,
      },
      {
        key: "legal_name",
        label: "Ticari unvan",
        hint: "Alt bölümdeki telif satırında ve yasal sayfalarda gösterilir.",
        max: 160,
      },
      { key: "tagline", label: "Slogan", max: 160 },
      { key: "description", label: "Kısa açıklama", textarea: true, max: 2000 },
    ],
  },
  {
    id: "contact",
    title: "İletişim",
    fields: [
      { key: "phone", label: "Telefon", type: "tel", max: 30 },
      {
        key: "whatsapp",
        label: "WhatsApp",
        type: "tel",
        hint: "Boşsa telefon numarası kullanılır.",
        max: 30,
      },
      { key: "email", label: "E-posta", type: "email", max: 160 },
      { key: "address_line", label: "Adres", max: 240 },
      { key: "address_district", label: "İlçe", max: 80 },
      { key: "address_city", label: "İl", max: 80 },
      {
        key: "maps_url",
        label: "Harita bağlantısı",
        type: "url",
        hint: "https:// ile başlayan Google Haritalar vb. bağlantısı.",
        max: 300,
      },
    ],
  },
  {
    id: "social",
    title: "Sosyal medya",
    description:
      "Yalnızca https:// bağlantıları kabul edilir; boş bırakılan hesap sitede gösterilmez.",
    fields: [
      { key: "instagram_url", label: "Instagram", type: "url", max: 300 },
      { key: "facebook_url", label: "Facebook", type: "url", max: 300 },
      { key: "x_url", label: "X", type: "url", max: 300 },
      { key: "youtube_url", label: "YouTube", type: "url", max: 300 },
      { key: "linkedin_url", label: "LinkedIn", type: "url", max: 300 },
      { key: "tiktok_url", label: "TikTok", type: "url", max: 300 },
    ],
  },
];

function PendingMark({ on }: { on: boolean }) {
  if (!on) return null;
  return (
    <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 align-middle text-[10.5px] font-bold tracking-wide text-amber-900 uppercase">
      Taslakta
    </span>
  );
}

/**
 * Marka ve iletişim bilgileri. Taslak → önizleme → yayın akışındadır: kayıt yalnızca
 * taslağı değiştirir ("Taslakta" işaretli alanlar yayınlanmamıştır); yayınlanınca ofisin
 * ayar kaydına uygulanır ve sürüm geçmişine girer (geri alınabilir).
 */
export function BrandForm({
  initial: server,
  pendingFields,
  groups = ALL_GROUPS,
  colorsLocked = false,
}: {
  initial: Values;
  pendingFields: string[];
  groups?: readonly BrandGroup[];
  /** Kurulumda seçilen renkler kilitli (ofis paneli, kurulum sonrası): ana / vurgu rengi salt okunur */
  colorsLocked?: boolean;
}) {
  const { saveBrand } = useSiteEditor();
  const [initial, markSaved] = useSavedValue(server);
  const [values, setValues] = useState<Values>(initial);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const rootRef = useRef<HTMLDivElement>(null);
  const refreshAfterSave = useSaveRefresh();
  const dirty = !sameValue(values, initial);
  return (
    <div ref={rootRef} className="max-w-none space-y-6">
      {groups.includes("colors") && (
        <Panel
          id="marka-renkleri"
          variant="form-section"
          title="Marka renkleri"
          description={'Renkler sekmesinde kaynak "Ofisin marka renkleri" seçiliyse site bu iki renkten türetilir (düğmeler, bağlantılar, vurgular). Okunabilirlik için kontrast otomatik düzeltilir.'}
        >
          {colorsLocked && (
            <p data-testid="colors-locked" className="mb-4 rounded-xl bg-surface-muted px-3.5 py-2.5 text-[13px] font-medium text-foreground">
              Tasarım ve renkler kurulumda seçildi; değişiklik için KARAYS ile iletişime geçin.
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2">
            {(
              [
                ["primary_color", "Ana renk"],
                ["accent_color", "Vurgu rengi"],
              ] as const
            ).map(([key, label]) => (
              <div key={key}>
                <ColorInput
                  label={label}
                  value={values[key]}
                  locked={colorsLocked}
                  onChange={(v) => setValues((x) => ({ ...x, [key]: v }))}
                />
                {pendingFields.includes(key) && <PendingMark on />}
              </div>
            ))}
          </div>
        </Panel>
      )}
      {GROUPS.filter((g) => groups.includes(g.id)).map((g) => (
        <Panel key={g.title} id={`marka-${g.id}`} variant="form-section" title={g.title} description={g.description}>
          <div className="grid gap-4 sm:grid-cols-2">
            {g.fields.map((f) => (
              <Field
                key={f.key}
                label={
                  <>
                    {f.label}
                    <PendingMark on={pendingFields.includes(f.key)} />
                  </>
                }
                htmlFor={`brand-${f.key}`}
                hint={f.hint}
                error={errors[f.key]}
                required={f.required}
                optional={!f.required}
                className={f.textarea ? "sm:col-span-2" : undefined}
              >
                {f.textarea ? (
                  <Textarea
                    id={`brand-${f.key}`}
                    rows={4}
                    maxLength={f.max}
                    value={values[f.key]}
                    aria-invalid={Boolean(errors[f.key]) || undefined}
                    aria-describedby={errors[f.key] ? `brand-${f.key}-error` : undefined}
                    onChange={(e) =>
                      setValues((v) => ({ ...v, [f.key]: e.target.value }))
                    }
                  />
                ) : (
                  <Input
                    id={`brand-${f.key}`}
                    type={f.type ?? "text"}
                    maxLength={f.max}
                    value={values[f.key]}
                    aria-invalid={Boolean(errors[f.key]) || undefined}
                    aria-describedby={errors[f.key] ? `brand-${f.key}-error` : undefined}
                    spellCheck={
                      f.type === "url" || f.type === "email" ? false : undefined
                    }
                    onChange={(e) =>
                      setValues((v) => ({ ...v, [f.key]: e.target.value }))
                    }
                  />
                )}
              </Field>
            ))}
          </div>
        </Panel>
      ))}
      <SaveBar
        pending={pending}
        dirty={dirty}
        note="Marka bilgileri taslağa kaydedilir; canlı site yayınlayana kadar değişmez."
        onReset={() => {
          setValues(initial);
          setErrors({});
        }}
        onSave={async () => {
          setPending(true);
          const res = await saveBrand(values);
          setPending(false);
          setErrors({});
          if (!res.ok) {
            flushSync(() => setErrors(firstFieldErrors(res.fieldErrors)));
            focusFirstInvalid(rootRef.current);
            return void toast.error(res.error);
          }
          toast.success(res.message ?? "Kaydedildi.");
          markSaved(values);
          refreshAfterSave();
        }}
      />
    </div>
  );
}
