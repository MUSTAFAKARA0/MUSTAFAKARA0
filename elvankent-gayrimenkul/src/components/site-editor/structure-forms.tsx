"use client";

import { useT } from "#i18n";
import { trCevirici, type T } from "@/i18n/cekirdek";
import { SITE_FORMLARI } from "@/i18n/tr/panel/site-formlari";
import { useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  Eye,
  EyeOff,
  Plus,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Field,
  Input,
  Select,
  Switch,
  Textarea,
} from "@/components/ui/form-controls";
import { cn } from "@/lib/utils";
import {
  LivePreview,
  type Brand,
} from "@/components/site-editor/appearance-forms";
import {
  SaveBar,
  useSectionSave,
} from "@/components/site-editor/site-actions";
import {
  DEFAULT_HOME_SECTIONS,
  OPTIONAL_HOME_SECTIONS,
  PAGE_KEYS,
  type FooterConfig,
  type HeaderConfig,
  type HomeSectionConfig,
  type HomeSectionType,
  type NavItemConfig,
  type PageKey,
  type PageSettings,
  type SeoConfig,
  type SiteConfig,
} from "@/site-config/schema";
import { sameValue } from "@/lib/same-value";
import { draftFormState } from "@/components/site-editor/draft-form-state";

const newId = (prefix: string) =>
  `${prefix}-${Math.random().toString(36).slice(2, 8)}`;

function move<T>(list: T[], index: number, delta: number): T[] {
  const next = [...list];
  const target = index + delta;
  if (target < 0 || target >= next.length) return list;
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

function RowControls({
  index,
  count,
  onMove,
  onRemove,
  visible,
  onToggle,
  label,
}: {
  index: number;
  count: number;
  onMove: (d: number) => void;
  onRemove?: () => void;
  visible?: boolean;
  onToggle?: () => void;
  label: string;
}) {
  const t = useT(SITE_FORMLARI);
  return (
    <div className="flex shrink-0 items-center gap-0.5">
      {onToggle && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={onToggle}
          aria-label={visible ? t('satir.gizle', { ad: label }) : t('satir.goster', { ad: label })}
          title={visible ? t('gizle') : t('goster')}
        >
          {visible ? <Eye /> : <EyeOff />}
        </Button>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        disabled={index === 0}
        onClick={() => onMove(-1)}
        aria-label={t('satir.yukari', { ad: label })}
      >
        <ArrowUp />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        disabled={index === count - 1}
        onClick={() => onMove(1)}
        aria-label={t('satir.asagi', { ad: label })}
      >
        <ArrowDown />
      </Button>
      {onRemove && (
        <Button
          type="button"
          variant="danger-ghost"
          size="icon-xs"
          onClick={onRemove}
          aria-label={t('satir.sil', { ad: label })}
        >
          <Trash2 />
        </Button>
      )}
    </div>
  );
}

// --------------------------------------------------------------------------- Header
export function HeaderForm({
  initial,
  preview,
}: {
  initial: HeaderConfig;
  preview: {
    draft: SiteConfig;
    brand: Brand;
    darkAllowed: boolean;
    name: string;
  };
}) {
  const t = useT(SITE_FORMLARI);
  const [h, setH] = useState<HeaderConfig>(initial);
  const [ctaOn, setCtaOn] = useState(Boolean(initial.cta));
  const startCta = initial.cta ?? {
    label: "Değerleme talebi", // i18n-disi: site içeriği (düğme yazısı)
    href: "/degerleme",
  };
  const [cta, setCta] = useState(startCta);
  const { save, pending } = useSectionSave("header");
  const value = { ...h, cta: ctaOn ? cta : undefined };
  const dirty =
    !sameValue(value, { ...initial, cta: initial.cta });
  const set = <K extends keyof HeaderConfig>(k: K, v: HeaderConfig[K]) =>
    setH((x) => ({ ...x, [k]: v }));
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
      <div className="min-w-0 space-y-6">
        <section className="rounded-2xl border border-border bg-surface p-5">
          <h2 className="text-[15px] font-bold">{t('markaAlani')}</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">
            {t('markaAlaniAciklama')}
          </p>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('gosterim')} htmlFor="h-brand">
              <Select
                id="h-brand"
                value={h.brand}
                onChange={(e) =>
                  set("brand", e.target.value as HeaderConfig["brand"])
                }
              >
                <option value="auto">
                  {t('gosterim.auto')}
                </option>
                <option value="logo">{t('gosterim.logo')}</option>
                <option value="logo-name">{t('gosterim.logoAd')}</option>
                <option value="name">{t('gosterim.ad')}</option>
              </Select>
            </Field>
            <div className="sm:pt-7">
              <Switch
                checked={h.showTagline}
                onCheckedChange={(v) => set("showTagline", v)}
                label={t('slogan')}
                description={t('sloganAciklama')}
              />
            </div>
          </div>
        </section>
        <section className="rounded-2xl border border-border bg-surface p-5">
          <h2 className="text-[15px] font-bold">{t('masaustu')}</h2>
          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label={t('gorunum')} htmlFor="h-style">
              <Select
                id="h-style"
                value={h.style ?? ""}
                onChange={(e) =>
                  set("style", (e.target.value || undefined) as HeaderConfig["style"])
                }
              >
                <option value="">{t('temadan')}</option>
                <option value="light">{t('acikZemin')}</option>
                <option value="dark">{t('koyuZemin')}</option>
              </Select>
            </Field>
            <Field label={t('yukseklik')} htmlFor="h-height">
              <Select
                id="h-height"
                value={h.height}
                onChange={(e) =>
                  set("height", e.target.value as HeaderConfig["height"])
                }
              >
                <option value="regular">{t('normal')}</option>
                <option value="compact">{t('kompakt')}</option>
              </Select>
            </Field>
          </div>
          <div className="mt-5 space-y-4">
            <Switch
              checked={h.sticky}
              onCheckedChange={(v) => set("sticky", v)}
              label={t('yapiskan')}
              description={t('yapiskanAciklama')}
            />
            <Switch
              checked={h.showPhone}
              onCheckedChange={(v) => set("showPhone", v)}
              label={t('telefonDugmesi')}
            />
            <Switch
              checked={h.showWhatsapp}
              onCheckedChange={(v) => set("showWhatsapp", v)}
              label={t('whatsappDugmesi')}
            />
            <Switch
              checked={h.showFavorites}
              onCheckedChange={(v) => set("showFavorites", v)}
              label={t('favoriler')}
            />
            <Switch
              checked={ctaOn}
              onCheckedChange={setCtaOn}
              label={t('cagri')}
              description={t('cagriAciklama')}
            />
            {ctaOn && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <Field label={t('dugmeYazisi')} htmlFor="h-cta-label">
                  <Input
                    id="h-cta-label"
                    maxLength={40}
                    value={cta.label}
                    onChange={(e) =>
                      setCta((c) => ({ ...c, label: e.target.value }))
                    }
                  />
                </Field>
                <Field
                  label={t('baglanti')}
                  htmlFor="h-cta-href"
                  hint={t('baglantiIpucu')}
                >
                  <Input
                    id="h-cta-href"
                    maxLength={300}
                    value={cta.href}
                    onChange={(e) =>
                      setCta((c) => ({ ...c, href: e.target.value }))
                    }
                  />
                </Field>
                {h.languages.includes("en") && (
                  <Field label={t('dugmeYazisiEn')} htmlFor="h-cta-en" optional>
                    <Input
                      id="h-cta-en"
                      lang="en"
                      maxLength={40}
                      value={cta.en ?? ""}
                      onChange={(e) =>
                        setCta((c) => ({ ...c, en: e.target.value || undefined }))
                      }
                    />
                  </Field>
                )}
              </div>
            )}
          </div>
        </section>
        <section className="rounded-2xl border border-border bg-surface p-5">
          <h2 className="text-[15px] font-bold">{t('telefonMobil')}</h2>
          <div className="mt-4 space-y-4">
            <Switch
              checked={h.mobile.showPhone}
              onCheckedChange={(v) =>
                set("mobile", { ...h.mobile, showPhone: v })
              }
              label={t('aramaSimgesi')}
            />
            <Switch
              checked={h.mobile.showWhatsapp}
              onCheckedChange={(v) =>
                set("mobile", { ...h.mobile, showWhatsapp: v })
              }
              label={t('menudeWhatsapp')}
            />
          </div>
        </section>
        <section className="rounded-2xl border border-border bg-surface p-5">
          <h2 className="text-[15px] font-bold">{t('diller')}</h2>
          <div className="mt-4 space-y-3">
            <Switch
              checked={h.languages.includes("en")}
              onCheckedChange={(v) => set("languages", v ? ["en"] : [])}
              label={t('ingilizceAc')}
              description={t('ingilizceAcAciklama')}
            />
            {h.languages.includes("en") && (
              <p className="text-[12.5px] text-muted-foreground">
                {t('ingilizceNot')}
              </p>
            )}
          </div>
        </section>
        <p className="text-[13px] text-muted-foreground">
          {t('headerNot')}
        </p>
        <SaveBar
          pending={pending}
          dirty={dirty}
          onSave={() => void save(value)}
          onReset={() => {
            setH(initial);
            setCtaOn(Boolean(initial.cta));
            setCta(startCta);
          }}
        />
      </div>
      <div className="min-w-0 lg:sticky lg:top-4 lg:self-start">
        <p className="mb-2 text-[12.5px] font-semibold tracking-wide text-muted-foreground uppercase">
          {t('onizleme')}
        </p>
        <LivePreview
          config={{ ...preview.draft, header: value }}
          brand={preview.brand}
          darkAllowed={preview.darkAllowed}
          name={preview.name}
          label={t("canliOnizleme")}
        />
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------- Menü
const INTERNAL_PAGES = (t: T<typeof SITE_FORMLARI.tr>): { href: string; label: string }[] => [
  { href: "/", label: t('sayfa.anaSayfa') },
  { href: "/ilanlar", label: t('sayfa.tumIlanlar') },
  { href: "/satilik", label: t('sayfa.satilik') },
  { href: "/kiralik", label: t('sayfa.kiralik') },
  { href: "/konut", label: t('sayfa.konut') },
  { href: "/ticari", label: t('sayfa.ticari') },
  { href: "/arsa", label: t('sayfa.arsa') },
  { href: "/bolgeler", label: t('sayfa.bolgeler') },
  { href: "/hizmetlerimiz", label: t('sayfa.hizmetlerimiz') },
  { href: "/degerleme", label: t('sayfa.degerleme') },
  { href: "/blog", label: t('sayfa.blog') },
  { href: "/hakkimizda", label: t('sayfa.hakkimizda') },
  { href: "/iletisim", label: t('sayfa.iletisim') },
];

/** Menüye yazılan ad SİTE İÇERİĞİDİR: panel dili ne olursa olsun Türkçesi eklenir (İngilizcesi ayrı alandadır) */
const SAYFA_ADLARI = INTERNAL_PAGES(trCevirici(SITE_FORMLARI));

/** İngilizcesi açık sitede bağlantı ve sütun adının isteğe bağlı İngilizcesi */
function EnglishLabel({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | undefined;
  onChange: (v: string | undefined) => void;
}) {
  const t = useT(SITE_FORMLARI);
  return (
    <Input
      aria-label={t('ingilizceYazi', { ad: label })}
      lang="en"
      value={value ?? ""}
      maxLength={40}
      onChange={(e) => onChange(e.target.value || undefined)}
      placeholder={t('ingilizceIpucu')}
      className="sm:max-w-52"
    />
  );
}

function LinkEditor({
  label,
  href,
  onChange,
}: {
  label: string;
  href: string;
  onChange: (v: { label: string; href: string }) => void;
}) {
  const t = useT(SITE_FORMLARI);
  const pages = INTERNAL_PAGES(t);
  const known = pages.some((p) => p.href === href);
  const [custom, setCustom] = useState(!known);
  return (
    <div className="grid min-w-0 flex-1 grid-cols-1 gap-2 sm:grid-cols-2">
      <Input
        aria-label={t('menuYazisi')}
        value={label}
        maxLength={40}
        onChange={(e) => onChange({ label: e.target.value, href })}
        placeholder={t('yazi')}
      />
      {custom ? (
        <div className="flex gap-2">
          <Input
            aria-label={t('baglantiAdresi')}
            value={href}
            maxLength={300}
            onChange={(e) => onChange({ label, href: e.target.value })}
            placeholder={t('adresIpucu')}
          />
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setCustom(false)}
          >
            {t('sayfaSec')}
          </Button>
        </div>
      ) : (
        <Select
          aria-label={t('baglanti')}
          value={href}
          onChange={(e) => {
            if (e.target.value === "__custom") setCustom(true);
            else
              onChange({
                label:
                  label ||
                  (SAYFA_ADLARI.find((p) => p.href === e.target.value)
                    ?.label ??
                    ""),
                href: e.target.value,
              });
          }}
        >
          {pages.map((p) => (
            <option key={p.href} value={p.href}>
              {p.label} ({p.href})
            </option>
          ))}
          <option value="__custom">{t('ozelAdres')}</option>
        </Select>
      )}
    </div>
  );
}

export function NavigationForm({
  initial,
  defaults,
  english = false,
}: {
  initial: NavItemConfig[] | null;
  defaults: NavItemConfig[];
  /** Taslakta İngilizce site açık: isteğe bağlı İngilizce alanlar görünür */
  english?: boolean;
}) {
  const t = useT(SITE_FORMLARI);
  const start = initial ?? defaults;
  const [items, setItems] = useState<NavItemConfig[]>(start);
  const { save, pending } = useSectionSave("navigation");
  const { dirty, canSave } = draftFormState(items, initial, defaults);
  const update = (i: number, patch: Partial<NavItemConfig>) =>
    setItems((list) =>
      list.map((it, j) => (j === i ? { ...it, ...patch } : it)),
    );
  return (
    <div className="max-w-none">
      {initial === null && (
        <p className="mb-4 rounded-xl bg-info-soft px-4 py-3 text-[13.5px] text-info">
          {t('varsayilanMenu')}
        </p>
      )}
      <ol className="space-y-2">
        {items.map((it, i) => (
          <li
            key={it.id}
            className={cn(
              "rounded-2xl border border-border bg-surface p-3",
              !it.visible && "opacity-60",
            )}
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <LinkEditor
                label={it.label}
                href={it.href}
                onChange={(v) => update(i, v)}
              />
              {english && (
                <EnglishLabel
                  label={it.label}
                  value={it.en}
                  onChange={(en) => update(i, { en })}
                />
              )}
              <RowControls
                label={it.label || t('oge')}
                index={i}
                count={items.length}
                visible={it.visible}
                onToggle={() => update(i, { visible: !it.visible })}
                onMove={(d) => setItems((l) => move(l, i, d))}
                onRemove={() => setItems((l) => l.filter((_, j) => j !== i))}
              />
            </div>
            {it.children.length > 0 && (
              <ul className="mt-2 space-y-2 border-l-2 border-border pl-3">
                {it.children.map((c, k) => (
                  <li
                    key={c.id}
                    className="flex flex-col gap-2 sm:flex-row sm:items-center"
                  >
                    <LinkEditor
                      label={c.label}
                      href={c.href}
                      onChange={(v) =>
                        update(i, {
                          children: it.children.map((x, m) =>
                            m === k ? { ...x, ...v } : x,
                          ),
                        })
                      }
                    />
                    {english && (
                      <EnglishLabel
                        label={c.label}
                        value={c.en}
                        onChange={(en) =>
                          update(i, {
                            children: it.children.map((x, m) =>
                              m === k ? { ...x, en } : x,
                            ),
                          })
                        }
                      />
                    )}
                    <RowControls
                      label={c.label || t('altOge')}
                      index={k}
                      count={it.children.length}
                      visible={c.visible}
                      onToggle={() =>
                        update(i, {
                          children: it.children.map((x, m) =>
                            m === k ? { ...x, visible: !x.visible } : x,
                          ),
                        })
                      }
                      onMove={(d) =>
                        update(i, { children: move(it.children, k, d) })
                      }
                      onRemove={() =>
                        update(i, {
                          children: it.children.filter((_, m) => m !== k),
                        })
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
            <Button
              type="button"
              variant="ghost"
              size="xs"
              className="mt-2"
              disabled={it.children.length >= 12}
              onClick={() =>
                update(i, {
                  children: [
                    ...it.children,
                    {
                      id: newId("alt"),
                      label: "Satılık", // i18n-disi: site içeriği (menü yazısı)
                      href: "/satilik",
                      visible: true,
                    },
                  ],
                })
              }
            >
              <ChevronDown /> {t('altOgeEkle')}
            </Button>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={items.length >= 12}
          onClick={() =>
            setItems((l) => [
              ...l,
              {
                id: newId("menu"),
                label: "İletişim", // i18n-disi: site içeriği (menü yazısı)
                href: "/iletisim",
                visible: true,
                children: [],
              },
            ])
          }
        >
          <Plus /> {t('menuOgesiEkle')}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setItems(defaults)}
        >
          {t('varsayilanMenuyeDon')}
        </Button>
      </div>
      <p className="mt-3 text-[13px] text-muted-foreground">
        {t('menuNot')}
      </p>
      <SaveBar
        pending={pending}
        dirty={dirty}
        canSave={canSave}
        onSave={() => void save(items)}
        onReset={() => setItems(start)}
      />
    </div>
  );
}

// --------------------------------------------------------------------------- Ana sayfa
const SECTION_NAMES = (t: T<typeof SITE_FORMLARI.tr>): Record<HomeSectionType, string> => ({
  hero: t('bolum.hero'),
  showcase: t('bolum.showcase'),
  categories: t('bolum.categories'),
  latest: t('bolum.latest'),
  regions: t('bolum.regions'),
  process: t('bolum.process'),
  owner_cta: t('bolum.ownerCta'),
  text: t('bolum.text'),
  blog: t('bolum.blog'),
  contact: t('bolum.contact'),
  stats: t('bolum.stats'),
  spotlight: t('bolum.spotlight'),
});

type HomeEnglish = NonNullable<HomeSectionConfig["en"]>;

/** Ana sayfa bölümünün isteğe bağlı İngilizce metni; Türkçesi yazılmış alanlar için görünür */
function HomeEnglishFields({
  s,
  onChange,
}: {
  s: HomeSectionConfig;
  onChange: (en: HomeEnglish | undefined) => void;
}) {
  const t = useT(SITE_FORMLARI);
  const fields: { key: keyof HomeEnglish; label: string; max: number; rows?: number }[] = [
    { key: "eyebrow", label: t('ustEtiket'), max: 40 },
    { key: "title", label: t('baslik'), max: 120 },
    { key: "description", label: t('aciklama'), max: 400, rows: 2 },
    { key: "body", label: t('metin'), max: 4000, rows: 6 },
    { key: "ctaLabel", label: t('dugmeYazisi'), max: 40 },
  ];
  const shown = fields.filter((f) => s[f.key] || s.en?.[f.key]);
  if (shown.length === 0) return null;
  const set = (key: keyof HomeEnglish, v: string) => {
    const rest = Object.entries({ ...s.en, [key]: v }).filter(([, x]) => x);
    onChange(rest.length > 0 ? Object.fromEntries(rest) : undefined);
  };
  return (
    <fieldset className="space-y-3 rounded-xl border border-border p-3 sm:col-span-2">
      <legend className="px-1 text-[13px] font-semibold">
        {t('ingilizceIpucu')}
      </legend>
      {shown.map((f) => {
        const props = {
          id: `${s.id}-en-${f.key}`,
          lang: "en",
          maxLength: f.max,
          value: s.en?.[f.key] ?? "",
          onChange: (
            e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
          ) => set(f.key, e.target.value),
        };
        return (
          <Field key={f.key} label={f.label} htmlFor={props.id}>
            {f.rows ? <Textarea rows={f.rows} {...props} /> : <Input {...props} />}
          </Field>
        );
      })}
      <p className="text-[12.5px] text-muted-foreground">
        {s.type === "text"
          ? t('bosTurkce')
          : t('bosVarsayilan')}
      </p>
    </fieldset>
  );
}

export function HomeForm({
  initial,
  english = false,
}: {
  initial: HomeSectionConfig[] | null;
  english?: boolean;
}) {
  const t = useT(SITE_FORMLARI);
  const start = initial ?? DEFAULT_HOME_SECTIONS;
  const [sections, setSections] = useState<HomeSectionConfig[]>(start);
  const [open, setOpen] = useState<string | null>(null);
  const { save, pending } = useSectionSave("home");
  const { dirty, canSave } = draftFormState(
    sections,
    initial,
    DEFAULT_HOME_SECTIONS,
  );
  const update = (i: number, patch: Partial<HomeSectionConfig>) =>
    setSections((l) => l.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  const missing = [...DEFAULT_HOME_SECTIONS, ...OPTIONAL_HOME_SECTIONS].filter(
    (d) => !sections.some((s) => s.type === d.type),
  );
  return (
    <div className="max-w-none">
      <ol className="space-y-2">
        {sections.map((s, i) => (
          <li
            key={s.id}
            className={cn(
              "rounded-2xl border border-border bg-surface",
              !s.enabled && "opacity-70",
            )}
          >
            <div className="flex items-center gap-2 p-3">
              <span className="numeric flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface-muted text-[12px] font-bold">
                {i + 1}
              </span>
              <button
                type="button"
                className="min-w-0 flex-1 text-left"
                onClick={() => setOpen(open === s.id ? null : s.id)}
                aria-expanded={open === s.id}
              >
                <span className="block truncate text-[14px] font-semibold">
                  {s.title ?? SECTION_NAMES(t)[s.type]}
                </span>
                <span className="block text-[12px] text-muted-foreground">
                  {SECTION_NAMES(t)[s.type]}
                  {!s.enabled ? ` · ${t('gizli')}` : ""}
                </span>
              </button>
              <RowControls
                label={SECTION_NAMES(t)[s.type]}
                index={i}
                count={sections.length}
                visible={s.enabled}
                onToggle={() => update(i, { enabled: !s.enabled })}
                onMove={(d) => setSections((l) => move(l, i, d))}
                onRemove={
                  s.type === "text"
                    ? () => setSections((l) => l.filter((_, j) => j !== i))
                    : undefined
                }
              />
            </div>
            {open === s.id && (
              <div className="grid grid-cols-1 gap-3 border-t border-border p-4 sm:grid-cols-2">
                <Field label={t('ustEtiket')} htmlFor={`${s.id}-eyebrow`} optional>
                  <Input
                    id={`${s.id}-eyebrow`}
                    maxLength={40}
                    value={s.eyebrow ?? ""}
                    onChange={(e) =>
                      update(i, { eyebrow: e.target.value || undefined })
                    }
                  />
                </Field>
                <Field
                  label={t('baslik')}
                  htmlFor={`${s.id}-title`}
                  optional
                  hint={t('baslikIpucu')}
                >
                  <Input
                    id={`${s.id}-title`}
                    maxLength={120}
                    value={s.title ?? ""}
                    onChange={(e) =>
                      update(i, { title: e.target.value || undefined })
                    }
                  />
                </Field>
                <Field
                  label={t('aciklama')}
                  htmlFor={`${s.id}-desc`}
                  optional
                  className="sm:col-span-2"
                >
                  <Textarea
                    id={`${s.id}-desc`}
                    rows={2}
                    maxLength={400}
                    value={s.description ?? ""}
                    onChange={(e) =>
                      update(i, { description: e.target.value || undefined })
                    }
                  />
                </Field>
                {s.type === "text" && (
                  <Field
                    label={t('metin')}
                    htmlFor={`${s.id}-body`}
                    hint={t('metinIpucu')}
                    className="sm:col-span-2"
                  >
                    <Textarea
                      id={`${s.id}-body`}
                      rows={6}
                      maxLength={4000}
                      value={s.body ?? ""}
                      onChange={(e) =>
                        update(i, { body: e.target.value || undefined })
                      }
                    />
                  </Field>
                )}
                {s.type !== "hero" &&
                  s.type !== "categories" &&
                  s.type !== "process" &&
                  s.type !== "contact" && (
                    <>
                      <Field
                        label={t('dugmeYazisi')}
                        htmlFor={`${s.id}-cta`}
                        optional
                      >
                        <Input
                          id={`${s.id}-cta`}
                          maxLength={40}
                          value={s.ctaLabel ?? ""}
                          onChange={(e) =>
                            update(i, { ctaLabel: e.target.value || undefined })
                          }
                        />
                      </Field>
                      <Field
                        label={t('dugmeBaglantisi')}
                        htmlFor={`${s.id}-href`}
                        optional
                        hint={t('dugmeBaglantisiIpucu')}
                      >
                        <Input
                          id={`${s.id}-href`}
                          maxLength={300}
                          value={s.ctaHref ?? ""}
                          onChange={(e) =>
                            update(i, { ctaHref: e.target.value || undefined })
                          }
                        />
                      </Field>
                    </>
                  )}
                {english && (
                  <HomeEnglishFields s={s} onChange={(en) => update(i, { en })} />
                )}
                {s.type === "hero" && (
                  <p className="text-[12.5px] text-muted-foreground sm:col-span-2">
                    {t('heroNot')}
                  </p>
                )}
              </div>
            )}
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={sections.length >= 20}
          onClick={() => {
            const id = newId("metin");
            setSections((l) => [
              ...l,
              {
                id,
                type: "text",
                enabled: true,
                title: "Hakkımızda", // i18n-disi: site içeriği (bölüm başlığı)
                body: "",
                eyebrow: undefined,
                description: undefined,
                ctaLabel: undefined,
                ctaHref: undefined,
              },
            ]);
            setOpen(id);
          }}
        >
          <Plus /> {t('metinBolumuEkle')}
        </Button>
        {missing.map((m) => (
          <Button
            key={m.type}
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setSections((l) => [...l, m])}
          >
            <Plus /> {SECTION_NAMES(t)[m.type]}
          </Button>
        ))}
      </div>
      <p className="mt-3 text-[13px] text-muted-foreground">
        {t('anaSayfaNot')}
      </p>
      <SaveBar
        pending={pending}
        dirty={dirty}
        canSave={canSave}
        onSave={() => void save({ sections })}
        onReset={() => setSections(start)}
      />
    </div>
  );
}

// --------------------------------------------------------------------------- Footer
export function FooterForm({
  initial,
  defaults,
  english = false,
}: {
  initial: FooterConfig;
  defaults: NonNullable<FooterConfig["columns"]>;
  english?: boolean;
}) {
  const t = useT(SITE_FORMLARI);
  const [f, setF] = useState<FooterConfig>(initial);
  const { save, pending } = useSectionSave("footer");
  const columns = f.columns ?? [];
  const dirty = !sameValue(f, initial);
  const setColumns = (cols: NonNullable<FooterConfig["columns"]>) =>
    setF((x) => ({ ...x, columns: cols }));
  return (
    <div className="max-w-none space-y-6">
      <section className="rounded-2xl border border-border bg-surface p-5">
        <h2 className="text-[15px] font-bold">{t('icerik')}</h2>
        <div className="mt-4 space-y-4">
          <Field
            label={t('kisaAciklama')}
            htmlFor="f-about"
            optional
            hint={t('kisaAciklamaIpucu')}
          >
            <Textarea
              id="f-about"
              rows={2}
              maxLength={300}
              value={f.about ?? ""}
              onChange={(e) =>
                setF((x) => ({ ...x, about: e.target.value || undefined }))
              }
            />
          </Field>
          <Field
            label={t('telif')}
            htmlFor="f-copy"
            optional
            hint={t('telifIpucu')}
          >
            <Input
              id="f-copy"
              maxLength={160}
              value={f.copyright ?? ""}
              onChange={(e) =>
                setF((x) => ({ ...x, copyright: e.target.value || undefined }))
              }
            />
          </Field>
          {english &&
            (
              [
                ["about", t('kisaAciklamaEn'), 300],
                ["copyright", t('telifEn'), 160],
              ] as const
            ).map(([key, label, max]) => (
              <Field key={key} label={label} htmlFor={`f-en-${key}`} optional>
                <Input
                  id={`f-en-${key}`}
                  lang="en"
                  maxLength={max}
                  value={f.en?.[key] ?? ""}
                  onChange={(e) =>
                    setF((x) => {
                      const en = Object.fromEntries(
                        Object.entries({ ...x.en, [key]: e.target.value }).filter(
                          ([, v]) => v,
                        ),
                      );
                      return {
                        ...x,
                        en: Object.keys(en).length > 0 ? en : undefined,
                      };
                    })
                  }
                />
              </Field>
            ))}
          <Switch
            checked={f.showContact}
            onCheckedChange={(v) => setF((x) => ({ ...x, showContact: v }))}
            label={t('iletisimBilgileri')}
          />
          <Switch
            checked={f.showHours}
            onCheckedChange={(v) => setF((x) => ({ ...x, showHours: v }))}
            label={t('calismaSaatleri')}
          />
          <Switch
            checked={f.showSocial}
            onCheckedChange={(v) => setF((x) => ({ ...x, showSocial: v }))}
            label={t('sosyalMedya')}
          />
          <p className="text-[12.5px] text-muted-foreground">
            {t('yasalNot')}
          </p>
        </div>
      </section>
      <section className="rounded-2xl border border-border bg-surface p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[15px] font-bold">{t('baglantiSutunlari')}</h2>
          {!f.columns && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setColumns(defaults)}
            >
              {t('varsayilanSutunlariDuzenle')}
            </Button>
          )}
        </div>
        {!f.columns ? (
          <p className="mt-3 text-[13.5px] text-muted-foreground">
            {t('varsayilanSutunlar')}
          </p>
        ) : (
          <div className="mt-4 space-y-4">
            {columns.map((c, ci) => (
              <div key={c.id} className="rounded-xl border border-border p-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <Input
                    aria-label={t('sutunBasligi')}
                    value={c.title}
                    maxLength={40}
                    onChange={(e) =>
                      setColumns(
                        columns.map((x, j) =>
                          j === ci ? { ...x, title: e.target.value } : x,
                        ),
                      )
                    }
                  />
                  {english && (
                    <EnglishLabel
                      label={c.title}
                      value={c.en}
                      onChange={(en) =>
                        setColumns(
                          columns.map((x, j) => (j === ci ? { ...x, en } : x)),
                        )
                      }
                    />
                  )}
                  <RowControls
                    label={c.title}
                    index={ci}
                    count={columns.length}
                    onMove={(d) => setColumns(move(columns, ci, d))}
                    onRemove={() =>
                      setColumns(columns.filter((_, j) => j !== ci))
                    }
                  />
                </div>
                <ul className="mt-2 space-y-2">
                  {c.links.map((l, li) => (
                    <li
                      key={l.id}
                      className="flex flex-col gap-2 sm:flex-row sm:items-center"
                    >
                      <LinkEditor
                        label={l.label}
                        href={l.href}
                        onChange={(v) =>
                          setColumns(
                            columns.map((x, j) =>
                              j === ci
                                ? {
                                    ...x,
                                    links: x.links.map((y, k) =>
                                      k === li ? { ...y, ...v } : y,
                                    ),
                                  }
                                : x,
                            ),
                          )
                        }
                      />
                      {english && (
                        <EnglishLabel
                          label={l.label}
                          value={l.en}
                          onChange={(en) =>
                            setColumns(
                              columns.map((x, j) =>
                                j === ci
                                  ? {
                                      ...x,
                                      links: x.links.map((y, k) =>
                                        k === li ? { ...y, en } : y,
                                      ),
                                    }
                                  : x,
                              ),
                            )
                          }
                        />
                      )}
                      <RowControls
                        label={l.label}
                        index={li}
                        count={c.links.length}
                        visible={l.visible}
                        onToggle={() =>
                          setColumns(
                            columns.map((x, j) =>
                              j === ci
                                ? {
                                    ...x,
                                    links: x.links.map((y, k) =>
                                      k === li
                                        ? { ...y, visible: !y.visible }
                                        : y,
                                    ),
                                  }
                                : x,
                            ),
                          )
                        }
                        onMove={(d) =>
                          setColumns(
                            columns.map((x, j) =>
                              j === ci
                                ? { ...x, links: move(x.links, li, d) }
                                : x,
                            ),
                          )
                        }
                        onRemove={() =>
                          setColumns(
                            columns.map((x, j) =>
                              j === ci
                                ? {
                                    ...x,
                                    links: x.links.filter((_, k) => k !== li),
                                  }
                                : x,
                            ),
                          )
                        }
                      />
                    </li>
                  ))}
                </ul>
                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  className="mt-2"
                  disabled={c.links.length >= 12}
                  onClick={() =>
                    setColumns(
                      columns.map((x, j) =>
                        j === ci
                          ? {
                              ...x,
                              links: [
                                ...x.links,
                                {
                                  id: newId("link"),
                                  label: "İletişim", // i18n-disi: site içeriği (bağlantı yazısı)
                                  href: "/iletisim",
                                  visible: true,
                                },
                              ],
                            }
                          : x,
                      ),
                    )
                  }
                >
                  <Plus /> {t('baglantiEkle')}
                </Button>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={columns.length >= 4}
                onClick={() =>
                  setColumns([
                    ...columns,
                    { id: newId("sutun"), title: "Bağlantılar", links: [] }, // i18n-disi: site içeriği (sütun başlığı)
                  ])
                }
              >
                <Plus /> {t('sutunEkle')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setF((x) => ({ ...x, columns: undefined }))}
              >
                {t('varsayilanSutunlaraDon')}
              </Button>
            </div>
          </div>
        )}
      </section>
      <SaveBar
        pending={pending}
        dirty={dirty}
        onSave={() => void save(f)}
        onReset={() => setF(initial)}
      />
    </div>
  );
}

// --------------------------------------------------------------------------- Sayfalar
const PAGE_META = (t: T<typeof SITE_FORMLARI.tr>): Record<PageKey, { name: string; path: string }> => ({
  hakkimizda: { name: t('sayfa.hakkimizda'), path: "/hakkimizda" },
  hizmetlerimiz: { name: t('sayfa.hizmetlerimiz'), path: "/hizmetlerimiz" },
  iletisim: { name: t('sayfa.iletisim'), path: "/iletisim" },
  degerleme: { name: t('sayfa.degerlemeTalebi'), path: "/degerleme" },
  blog: { name: t('sayfa.blog'), path: "/blog" },
  bolgeler: { name: t('sayfa.bolgeler'), path: "/bolgeler" },
});

export function PagesForm({
  initial,
}: {
  initial: Partial<Record<PageKey, PageSettings>>;
}) {
  const t = useT(SITE_FORMLARI);
  const [pages, setPages] = useState(initial);
  const [open, setOpen] = useState<PageKey | null>(null);
  const { save, pending } = useSectionSave("pages");
  const dirty = !sameValue(pages, initial);
  const get = (k: PageKey): PageSettings =>
    pages[k] ?? {
      visible: true,
      title: undefined,
      seoTitle: undefined,
      seoDescription: undefined,
      ogTitle: undefined,
      ogDescription: undefined,
    };
  const set = (k: PageKey, patch: Partial<PageSettings>) =>
    setPages((p) => ({ ...p, [k]: { ...get(k), ...patch } }));
  return (
    <div className="max-w-none">
      <p className="mb-3 text-[13px] text-muted-foreground" data-testid="pages-draft-scope">
        {t('sayfalarAciklama')}
      </p>
      <ul className="space-y-2">
        {PAGE_KEYS.map((k) => {
          const p = get(k);
          return (
            <li key={k} className="rounded-2xl border border-border bg-surface">
              <div className="flex flex-wrap items-center gap-3 p-3">
                <button
                  type="button"
                  className="min-w-0 flex-1 text-left"
                  onClick={() => setOpen(open === k ? null : k)}
                  aria-expanded={open === k}
                >
                  <span className="block text-[14px] font-semibold">
                    {p.title ?? PAGE_META(t)[k].name}
                  </span>
                  <span className="block text-[12px] text-muted-foreground">
                    {PAGE_META(t)[k].path}
                    {p.seoTitle ? ` · ${t('seoOzel')}` : ""}
                  </span>
                </button>
                <label className="flex items-center gap-2 text-[13px] font-semibold">
                  <input
                    type="checkbox"
                    className="size-4 accent-[var(--primary)]"
                    checked={p.visible}
                    onChange={(e) => set(k, { visible: e.target.checked })}
                  />
                  {t('yayinda')}
                </label>
              </div>
              {open === k && (
                <div className="grid grid-cols-1 gap-3 border-t border-border p-4 sm:grid-cols-2">
                  <Field label={t('sayfaBasligi')} htmlFor={`${k}-title`} optional>
                    <Input
                      id={`${k}-title`}
                      maxLength={80}
                      value={p.title ?? ""}
                      onChange={(e) =>
                        set(k, { title: e.target.value || undefined })
                      }
                    />
                  </Field>
                  <Field
                    label={t('seoBasligi')}
                    htmlFor={`${k}-seot`}
                    optional
                    hint={`${(p.seoTitle ?? "").length}/70`}
                  >
                    <Input
                      id={`${k}-seot`}
                      maxLength={70}
                      value={p.seoTitle ?? ""}
                      onChange={(e) =>
                        set(k, { seoTitle: e.target.value || undefined })
                      }
                    />
                  </Field>
                  <Field
                    label={t('seoAciklamasi')}
                    htmlFor={`${k}-seod`}
                    optional
                    className="sm:col-span-2"
                    hint={`${(p.seoDescription ?? "").length}/200`}
                  >
                    <Textarea
                      id={`${k}-seod`}
                      rows={2}
                      maxLength={200}
                      value={p.seoDescription ?? ""}
                      onChange={(e) =>
                        set(k, { seoDescription: e.target.value || undefined })
                      }
                    />
                  </Field>
                  <Field
                    label={t('ogBaslik')}
                    htmlFor={`${k}-ogt`}
                    optional
                  >
                    <Input
                      id={`${k}-ogt`}
                      maxLength={90}
                      value={p.ogTitle ?? ""}
                      onChange={(e) =>
                        set(k, { ogTitle: e.target.value || undefined })
                      }
                    />
                  </Field>
                  <Field
                    label={t('ogAciklama')}
                    htmlFor={`${k}-ogd`}
                    optional
                  >
                    <Input
                      id={`${k}-ogd`}
                      maxLength={200}
                      value={p.ogDescription ?? ""}
                      onChange={(e) =>
                        set(k, { ogDescription: e.target.value || undefined })
                      }
                    />
                  </Field>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-[13px] text-muted-foreground">
        {t('sayfalarNot')}
      </p>
      <SaveBar
        pending={pending}
        dirty={dirty}
        onSave={() => void save(pages)}
        onReset={() => setPages(initial)}
      />
    </div>
  );
}

// --------------------------------------------------------------------------- SEO
export function SeoForm({
  initial,
  fallback,
}: {
  initial: SeoConfig;
  fallback: { title: string; description: string };
}) {
  const t = useT(SITE_FORMLARI);
  const [s, setS] = useState<SeoConfig>(initial);
  const { save, pending } = useSectionSave("seo");
  const dirty = !sameValue(s, initial);
  const title = s.title ?? fallback.title;
  const description = s.description ?? fallback.description;
  return (
    <div className="grid max-w-none grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-4">
        <Field
          label={t('siteBasligi')}
          htmlFor="seo-title"
          optional
          hint={t('siteBasligiIpucu', { n: (s.title ?? "").length, baslik: fallback.title })}
        >
          <Input
            id="seo-title"
            maxLength={70}
            value={s.title ?? ""}
            onChange={(e) =>
              setS((x) => ({ ...x, title: e.target.value || undefined }))
            }
          />
        </Field>
        <Field
          label={t('metaAciklama')}
          htmlFor="seo-desc"
          optional
          hint={`${(s.description ?? "").length}/200`}
        >
          <Textarea
            id="seo-desc"
            rows={3}
            maxLength={200}
            value={s.description ?? ""}
            onChange={(e) =>
              setS((x) => ({ ...x, description: e.target.value || undefined }))
            }
          />
        </Field>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field
            label={t('aramaMotorlari')}
            htmlFor="seo-robots"
            hint={t('aramaMotorlariIpucu')}
          >
            <Select
              id="seo-robots"
              value={s.robots}
              onChange={(e) =>
                setS((x) => ({
                  ...x,
                  robots: e.target.value as SeoConfig["robots"],
                }))
              }
            >
              <option value="index">{t('index')}</option>
              <option value="noindex">{t('noindex')}</option>
            </Select>
          </Field>
          <Field
            label={t('schemaTuru')}
            htmlFor="seo-schema"
            hint={t('schemaTuruIpucu')}
          >
            <Select
              id="seo-schema"
              value={s.schemaType}
              onChange={(e) =>
                setS((x) => ({
                  ...x,
                  schemaType: e.target.value as SeoConfig["schemaType"],
                }))
              }
            >
              <option value="RealEstateAgent">
                {t('schemaEmlak')}
              </option>
              <option value="LocalBusiness">LocalBusiness</option>{/* i18n-disi: schema.org türü */}
              <option value="Organization">Organization</option>{/* i18n-disi: schema.org türü */}
            </Select>
          </Field>
          <Field
            label={t('fiyatAraligi')}
            htmlFor="seo-price"
            optional
            hint={t('fiyatIpucu')}
          >
            <Input
              id="seo-price"
              maxLength={20}
              value={s.priceRange ?? ""}
              onChange={(e) =>
                setS((x) => ({ ...x, priceRange: e.target.value || undefined }))
              }
            />
          </Field>
        </div>
        <p className="text-[13px] text-muted-foreground">
          {t('seoNot')}
        </p>
      </div>
      <div className="min-w-0">
        <p className="mb-2 text-[12.5px] font-semibold tracking-wide text-muted-foreground uppercase">
          {t('aramaOnizleme')}
        </p>
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="truncate text-[17px] text-[#1a0dab]">{title}</p>
          <p className="mt-1 line-clamp-3 text-[13px] text-[#4d5156]">
            {description}
          </p>
        </div>
      </div>
      <div className="lg:col-span-2">
        <SaveBar
          pending={pending}
          dirty={dirty}
          onSave={() => void save(s)}
          onReset={() => setS(initial)}
        />
      </div>
    </div>
  );
}
