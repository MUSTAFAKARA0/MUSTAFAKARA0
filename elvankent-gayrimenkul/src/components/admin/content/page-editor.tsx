'use client';

import { useT } from '#i18n';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { toast } from '@/components/ui/toast';
import { RotateCcw, Save, Scale } from 'lucide-react';
import { StepSection, TextAreaField, TextField } from '@/components/admin/editor/fields';
import { MarkdownEditor } from '@/components/admin/content/markdown-editor';
import { SerpPreview } from '@/components/admin/content/serp-preview';
import { SiteLinkButton } from '@/components/panel/site-link-button';
import { officeSiteHref } from '@/modules/properties/site-links';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/form-controls';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { resetPage, savePage } from '@/app/actions/admin-content';
import { useFormat } from '@/hooks/use-format';
import { ICERIK_DUZENLEYICI } from '@/i18n/tr/panel/icerik-duzenleyici';
import { fillPlaceholders, markdownToPlainText } from '@/modules/content/markdown';

const PLACEHOLDER_KEYS = {
  sirket: 'alan.sirket',
  unvan: 'alan.unvan',
  adres: 'alan.adres',
  eposta: 'alan.eposta',
  telefon: 'alan.telefon',
  hizmet_bolgesi: 'alan.hizmetBolgesi',
} as const;

export function PageEditor({
  pageKey,
  path,
  legal,
  initial,
  previewValues,
  siteBase,
  siteHost,
}: {
  pageKey: string;
  path: string;
  legal: boolean;
  initial: { title: string; body: string; seoTitle: string | null; seoDescription: string | null; legalReviewed: boolean; updatedAt: string | null; saved: boolean };
  previewValues: Record<string, string | null>;
  siteBase: string | null;
  siteHost: string;
}) {
  const t = useT(ICERIK_DUZENLEYICI);
  const { formatDateTime } = useFormat();
  const router = useRouter();
  const [title, setTitle] = useState(initial.title);
  const [body, setBody] = useState(initial.body);
  const [seoTitle, setSeoTitle] = useState(initial.seoTitle ?? '');
  const [seoDescription, setSeoDescription] = useState(initial.seoDescription ?? '');
  const [reviewed, setReviewed] = useState(initial.legalReviewed);
  const [savedAt, setSavedAt] = useState(initial.updatedAt);
  const [snapshot, setSnapshot] = useState(() => JSON.stringify([initial.title, initial.body, initial.seoTitle ?? '', initial.seoDescription ?? '', initial.legalReviewed]));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, setPending] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const dirty = useMemo(() => JSON.stringify([title, body, seoTitle, seoDescription, reviewed]) !== snapshot, [title, body, seoTitle, seoDescription, reviewed, snapshot]);

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  // Hukuki metin değiştiğinde önceki inceleme onayı geçerliliğini yitirir
  function changeBody(value: string) {
    setBody(value);
    if (legal && reviewed) setReviewed(false);
  }

  async function save() {
    setPending(true);
    setErrors({});
    const res = await savePage(pageKey, { title, body, seo_title: seoTitle, seo_description: seoDescription, legal_reviewed: reviewed });
    setPending(false);
    if (!res.ok) {
      const next: Record<string, string> = {};
      for (const [k, v] of Object.entries(res.fieldErrors ?? {})) next[k] = v[0];
      setErrors(next);
      toast.error(res.error);
      return;
    }
    setSavedAt(res.data.updatedAt);
    setSnapshot(JSON.stringify([title, body, seoTitle, seoDescription, reviewed]));
    toast.success(t('sayfa.kaydedildi'));
    router.refresh();
  }

  const description = seoDescription || markdownToPlainText(fillPlaceholders(body, previewValues), 160);

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
      <div className="min-w-0 space-y-6">
        {legal && (
          <div className="flex gap-3 rounded-2xl border border-warning/30 bg-warning-soft p-4 text-[13.5px] leading-relaxed text-warning sm:p-5">
            <Scale className="mt-0.5 size-5 shrink-0" aria-hidden />
            <div>
              <p className="font-semibold">{t('sayfa.hukukiBaslik')}</p>
              <p className="mt-1 text-foreground/80">
                {t('sayfa.hukukiAciklama')}
              </p>
            </div>
          </div>
        )}
        <section className="space-y-5 rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-6">
          <TextField label={t('sayfa.baslik')} name="title" required value={title} onChange={setTitle} maxLength={120} errors={errors} />
          <MarkdownEditor
            label={t('icerik')}
            required
            value={body}
            onChange={changeBody}
            maxLength={60000}
            rows={24}
            error={errors.body}
            previewValues={previewValues}
            hint={t('sayfa.onizlemeIpucu', { alan: '{{sirket}}' })}
          />
        </section>
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs sm:p-6">
          <StepSection title={t('seo')} description={t('sayfa.seoIpucu')}>
            <div className="space-y-5">
              <SerpPreview host={siteHost} path={path} title={seoTitle || title} description={description} />
              <TextField label={t('seoBaslik')} name="seo_title" value={seoTitle} onChange={setSeoTitle} maxLength={70} counter errors={errors} placeholder={title} />
              <TextAreaField label={t('metaAciklama')} name="seo_description" value={seoDescription} onChange={setSeoDescription} maxLength={200} rows={3} errors={errors} />
            </div>
          </StepSection>
        </section>
      </div>

      <aside className="space-y-6">
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
          <h2 className="text-[15.5px] font-bold">{t('sayfa.kaydetYayinla')}</h2>
          <p className="mt-2 rounded-lg bg-warning-soft px-3 py-2 text-[12.5px] font-medium text-warning" data-testid="page-live-notice">
            {t('sayfa.yayinNotu')}
          </p>
          <p className="mt-2 text-[13px] text-muted-foreground">
            {initial.saved || savedAt ? t('sayfa.sonKayit', { zaman: savedAt ? formatDateTime(savedAt) : '—' }) : t('sayfa.ozellestirilmedi')}
          </p>
          {legal && (
            <div className="mt-4 rounded-xl border border-border p-3.5">
              <Checkbox
                checked={reviewed}
                onChange={(e) => setReviewed(e.target.checked)}
                label={t('sayfa.incelendi')}
                description={t('sayfa.incelendiIpucu')}
              />
            </div>
          )}
          {dirty && (
            <p className="mt-4 rounded-lg bg-warning-soft px-3 py-2 text-[12.5px] font-medium text-warning" role="status">
              {t('kaydedilmemis')}
            </p>
          )}
          <div className="mt-4 grid gap-2">
            <Button onClick={() => void save()} loading={pending}>
              {!pending && <Save />} {t('sayfa.kaydetYayinla')}
            </Button>
            <SiteLinkButton variant="ghost" href={officeSiteHref(siteBase, path)}>
              {t('sitedeGoruntule')}
            </SiteLinkButton>
            {(initial.saved || savedAt) && (
              <Button variant="danger-ghost" onClick={() => setConfirmReset(true)}>
                <RotateCcw /> {t('sayfa.sablonaDon')}
              </Button>
            )}
          </div>
        </section>

        <section className="rounded-2xl border border-border bg-surface p-5 shadow-xs">
          <h2 className="text-[15.5px] font-bold">{t('sayfa.otomatikAlanlar')}</h2>
          <p className="mt-1 text-[13px] text-muted-foreground">{t('sayfa.otomatikAciklama')}</p>
          <ul className="mt-3 space-y-2 text-[13px]">
            {Object.entries(PLACEHOLDER_KEYS).map(([key, label]) => (
              <li key={key} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <code className="rounded bg-surface-muted px-1.5 py-0.5 text-[12px]">{`{{${key}}}`}</code>
                <span className={previewValues[key] ? 'text-foreground/80' : 'text-warning'}>{previewValues[key] || t('sayfa.girilmemis', { alan: t(label) })}</span>
              </li>
            ))}
          </ul>
        </section>
      </aside>

      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title={t('sayfa.sablonSoru')}
        description={t('sayfa.sablonAciklama')}
        confirmLabel={t('sayfa.sablonOnay')}
        destructive
        onConfirm={async () => {
          const res = await resetPage(pageKey);
          if (!res.ok) {
            toast.error(res.error);
            return false;
          }
          toast.success(res.message ?? t('sayfa.sifirlandi'));
          setSnapshot(JSON.stringify([title, body, seoTitle, seoDescription, reviewed]));
          window.location.reload();
        }}
      />
    </div>
  );
}
