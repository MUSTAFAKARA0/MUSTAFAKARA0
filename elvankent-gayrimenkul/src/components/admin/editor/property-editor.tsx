'use client';

import Link from '@/components/common/intent-link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { toast } from '@/components/ui/toast';
import { AlertTriangle, ArrowLeft, ArrowRight, Check, CheckCircle2, CloudOff, ExternalLink, Eye, Loader2, PencilLine, RefreshCw } from 'lucide-react';
import { addPendingSave } from '@/components/common/dirty-guard';
import { Breadcrumbs } from '@/components/panel/breadcrumbs';
import { ListingStatusBadge } from '@/components/panel/ui';
import { StickyActionBar } from '@/components/ui/form-section';
import { MediaManager } from '@/components/admin/media/media-manager';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { saveProperty, setPropertyStatus } from '@/app/actions/admin-properties';
import { formatTime } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { AdminMedia } from '@/modules/media/server';
import '@/lib/zod-tr';
import { propertyPatchSchema, publishChecklist, type PropertyPatch } from '@/modules/properties/admin';
import type { EditorData, EditorProperty } from '@/modules/properties/admin-queries';
import { istanbulDay } from '@/modules/billing/istanbul-day';
import { isClosedStatus, isOffSite } from '@/modules/properties/closed-day';
import { LISTING_TYPE_LABELS, type ListingStatus } from '@/modules/properties/constants';
import { editorMissingInfo } from './area-warning';
import { EditorContext, type EditableKey, type EditorCtx, type EditorPerms, type EditorTaxonomy } from './editor-context';
import { ListingLinks, ListingLinksWarning } from './listing-links';
import { StepBasics, StepDescription, StepDetails, StepLocation } from './steps-main';
import { StepPublish, StepSeo } from './steps-publish';
import { listingSiteLink, SITE_ADDRESS_MISSING_NOTE } from '@/modules/properties/site-links';
import { EDITOR_STEPS, type EditorStepId } from './editor-steps';

type SaveState = { kind: 'idle' } | { kind: 'dirty' } | { kind: 'saving' } | { kind: 'saved'; at: Date } | { kind: 'error'; message: string } | { kind: 'invalid' };

const AUTOSAVE_MS = 1500;

interface Props {
  data: EditorData;
  taxonomy: EditorTaxonomy;
  perms: EditorPerms;
  map: { attribution: string; maxZoom: number };
  initialStep: EditorStepId;
  siteHost: string;
  /** KT-01 · ofisin kendi site adresi (Tenant.siteAddress); site kendi adresinde açılmıyorsa null */
  siteBase: string | null;
}

/** İlan başına: kapanan formun süren kaydı ve bu sekmede kaydedilen son sürüm (updated_at) */
const closingSaves = new Map<string, Promise<boolean>>();
const lastSaved = new Map<string, string>();

/** Form, önceki kapanış kaydı bitmeden ya da eski veriyle kurulmaz: yoksa kendi kaydıyla çakışır ve az önce yazılanı göstermez */
export function PropertyEditor(props: Props) {
  const { id, updated_at } = props.data.property;
  const router = useRouter();
  const [, startTransition] = useTransition();
  const [ready, setReady] = useState(() => !closingSaves.has(id) && (lastSaved.get(id) ?? '') <= updated_at);
  useEffect(() => {
    if (ready) return;
    let open = true;
    void (async () => {
      await closingSaves.get(id);
      if (!open) return;
      startTransition(() => {
        router.refresh();
        setReady(true); // aynı geçişte: form ancak taze veri gelince kurulur
      });
    })();
    return () => {
      open = false;
    };
  }, [ready, id, router]);
  if (!ready) {
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden /> Önceki değişiklik kaydediliyor…
      </p>
    );
  }
  return <EditorForm {...props} />;
}

function EditorForm({ data, taxonomy, perms, map, initialStep, siteHost, siteBase }: Props) {
  const [values, setValues] = useState<EditorProperty>(data.property);
  const [location, setLocationState] = useState(data.location);
  const [featureIds, setFeatureIdsState] = useState<number[]>(data.featureIds);
  const [media, setMedia] = useState<AdminMedia[]>(data.media);
  const [loadedPrice] = useState({ price: data.property.price, currency: data.property.currency, listingType: data.property.listing_type });
  const [step, setStep] = useState<EditorStepId>(initialStep);
  // Fotoğraflar adımı açıldıktan sonra bağlı kalır (gizlenir): adım değişince yükleme kuyruğu kaybolmaz
  const [photosOpened, setPhotosOpened] = useState(initialStep === 'fotograflar');
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [save, setSave] = useState<SaveState>({ kind: 'idle' });
  const [conflict, setConflict] = useState(false);
  const [missingConfirm, setMissingConfirm] = useState<ListingStatus | null>(null);
  const [statusPending, setStatusPending] = useState<ListingStatus | null>(null);

  const readOnly = !perms.update || Boolean(values.deleted_at);
  const valuesRef = useRef(values);
  const locationRef = useRef(location);
  const featuresRef = useRef(featureIds);
  const updatedAtRef = useRef(data.property.updated_at);
  const dirty = useRef(new Set<EditableKey>());
  const locationDirty = useRef(false);
  const featuresDirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlight = useRef(false);
  // Kayıt sırasında yeniden kirlenen alanlar için bir sonraki kaydı planlamak üzere güncel flush
  const flushRef = useRef<() => Promise<boolean>>(async () => true);
  // Süren otomatik kayıt isteği (durum değişikliği önce bunun bitmesini bekler)
  const savePromise = useRef<Promise<unknown> | null>(null);
  // Süren durum değişikliği (kapanış kaydı önce bunun bitmesini bekler)
  const statusPromise = useRef<Promise<unknown> | null>(null);
  const conflictRef = useRef(false);
  // Kullanıcı kaydetmeden çıkmayı onayladı (yeniden yazarsa geçersiz olur)
  const discarded = useRef(false);

  useEffect(() => {
    valuesRef.current = values;
    locationRef.current = location;
    featuresRef.current = featureIds;
  }, [values, location, featureIds]);

  const isDirty = useCallback(() => dirty.current.size > 0 || locationDirty.current || featuresDirty.current, []);
  const setVersion = useCallback(
    (updatedAt: string) => {
      updatedAtRef.current = updatedAt;
      lastSaved.set(values.id, updatedAt);
    },
    [values.id],
  );

  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    if (inFlight.current) return false;
    const keys = [...dirty.current];
    const sendLocation = locationDirty.current;
    const sendFeatures = featuresDirty.current;
    if (keys.length === 0 && !sendLocation && !sendFeatures) return true;

    const patch: Record<string, unknown> = {};
    for (const key of keys) patch[key] = valuesRef.current[key];
    const parsed = propertyPatchSchema.safeParse(patch);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[String(issue.path[0])] ??= issue.message;
      setErrors(next);
      setSave({ kind: 'invalid' });
      return false;
    }
    setErrors({});

    const sent = { values: { ...valuesRef.current }, location: locationRef.current, features: featuresRef.current };
    inFlight.current = true;
    setSave({ kind: 'saving' });
    // Kaydın tamamı (istek + sonuç işleme) tek bir söz olarak izlenir; durum değişikliği bunu bekler
    const run = (async (): Promise<boolean> => {
      const res = await saveProperty(values.id, {
        patch: parsed.data as PropertyPatch,
        location: sendLocation ? sent.location : undefined,
        featureIds: sendFeatures ? sent.features : undefined,
        expectedUpdatedAt: updatedAtRef.current,
      }).finally(() => {
        inFlight.current = false;
      });

      if (!res.ok) {
        if (res.code === 'conflict') {
          conflictRef.current = true;
          setConflict(true);
          setSave({ kind: 'error', message: 'Çakışma' });
          return false;
        }
        if (res.fieldErrors) {
          const next: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.fieldErrors)) next[k] = v[0];
          setErrors(next);
        }
        setSave({ kind: 'error', message: res.error });
        return false;
      }

      setVersion(res.data.updatedAt);
      // Kayıt sırasında yeniden değişen alanlar kirli kalır
      for (const key of keys) if (Object.is(valuesRef.current[key], sent.values[key])) dirty.current.delete(key);
      if (res.warning) {
        // İlan yazıldı, konum ya da özellik yazılamadı: kirli kalır, "tekrar dene" yeniden gönderir
        setValues((v) => ({ ...v, updated_at: res.data.updatedAt, slug: res.data.slug }));
        setSave({ kind: 'error', message: res.warning });
        return false;
      }
      if (sendLocation && locationRef.current === sent.location) locationDirty.current = false;
      if (sendFeatures && featuresRef.current === sent.features) featuresDirty.current = false;
      setValues((v) => ({ ...v, updated_at: res.data.updatedAt, slug: res.data.slug }));

      const stillDirty = isDirty();
      setSave(stillDirty ? { kind: 'dirty' } : { kind: 'saved', at: new Date() });
      if (stillDirty) timer.current = setTimeout(() => void flushRef.current(), AUTOSAVE_MS);
      return !stillDirty;
    })();
    savePromise.current = run;
    try {
      return await run;
    } finally {
      if (savePromise.current === run) savePromise.current = null;
    }
  }, [values.id, isDirty, setVersion]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  const schedule = useCallback(() => {
    discarded.current = false;
    setSave({ kind: 'dirty' });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), AUTOSAVE_MS);
  }, [flush]);

  const set = useCallback<EditorCtx['set']>(
    (key, value) => {
      if (readOnly) return;
      setValues((v) => ({ ...v, [key]: value }));
      dirty.current.add(key);
      setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
      schedule();
    },
    [readOnly, schedule],
  );

  const setLocation = useCallback<EditorCtx['setLocation']>(
    (next) => {
      if (readOnly) return;
      setLocationState((l) => ({ ...l, ...next }));
      locationDirty.current = true;
      schedule();
    },
    [readOnly, schedule],
  );

  const setFeatureIds = useCallback(
    (ids: number[]) => {
      if (readOnly) return;
      setFeatureIdsState(ids);
      featuresDirty.current = true;
      schedule();
    },
    [readOnly, schedule],
  );

  // Kaydedilmemiş değişiklik varken sayfadan ayrılma uyarısı
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (isDirty() || inFlight.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isDirty]);

  // Panel menüsüyle çıkışta tarayıcı uyarısı çalışmaz: otomatik kaydı bekleyen değişiklik kapanırken gönderilir.
  // Çakışmada gönderilmez (başkasının kaydını ezmemek için seçim kullanıcınındır).
  useEffect(() => {
    /** Süren istekler bitince kalan değişikliği gönderir; kaydedilemeyen kalırsa false */
    const settle = async () => {
      await statusPromise.current?.catch(() => undefined);
      await savePromise.current?.catch(() => undefined);
      return !isDirty() || (!conflictRef.current && flushRef.current());
    };
    const drop = addPendingSave(settle, () => {
      discarded.current = true;
    });
    return () => {
      drop();
      if (timer.current) clearTimeout(timer.current);
      if (discarded.current || conflictRef.current || (!isDirty() && !savePromise.current && !statusPromise.current)) return;
      const job = settle()
        .catch(() => false)
        .then((saved) => {
          if (!saved) toast.error('İlandaki son değişiklik kaydedilemedi. İlanı açıp yeniden yazın.');
          return saved;
        });
      closingSaves.set(data.property.id, job);
      const dropJob = addPendingSave(() => job);
      void job.then(() => {
        dropJob();
        closingSaves.delete(data.property.id);
      });
    };
  }, [data.property.id, isDirty]);

  function goTo(next: EditorStepId) {
    setStep(next);
    if (next === 'fotograflar') setPhotosOpened(true);
    // Adres çubuğu değiştirilmez: ?adim= değişince Next.js sayfayı başka bir sayfa sayıyor, süren
    // otomatik kayıttan sonraki yenilemede düzenleyici sıfırdan kurulup henüz kaydedilmemiş
    // yazılar (ör. açıklama) kayboluyordu. ?adim= yalnızca bağlantıyla ilk açılışta okunur.
    window.scrollTo({ top: 0, behavior: 'smooth' });
    void flush();
  }

  /** Boş kalan bilgiler yayına ya da onaya giderken tek pencerede bir kez gösterilir; kullanıcı bu hâliyle devam edebilir */
  function changeStatus(status: ListingStatus) {
    if ((status === 'published' || status === 'pending') && missing.length) {
      setMissingConfirm(status);
      return;
    }
    void applyStatus(status);
  }

  async function applyStatus(status: ListingStatus) {
    const run = sendStatus(status);
    statusPromise.current = run;
    try {
      await run;
    } finally {
      if (statusPromise.current === run) statusPromise.current = null;
    }
  }

  async function sendStatus(status: ListingStatus) {
    // Yazdıktan hemen sonra basılırsa süren otomatik kaydın bitmesi beklenir; aksi halde
    // kayıt "kaydedilmemiş değişiklik" sayılıp işlem yapılmıyordu
    setStatusPending(status);
    for (let i = 0; i < 10 && savePromise.current; i++) await savePromise.current.catch(() => false);
    setStatusPending(null);
    const saved = await flush();
    if (!saved && isDirty()) {
      toast.error('Önce kaydedilmemiş değişiklikleri düzeltin.');
      return;
    }
    setStatusPending(status);
    inFlight.current = true; // istek sürerken otomatik kayıt gitmez: eski sürümle gidip kendi değişikliğiyle çakışırdı
    const res = await setPropertyStatus(values.id, status, updatedAtRef.current).finally(() => {
      inFlight.current = false;
      setStatusPending(null);
      // İstek sürerken yazılan, yeni sürümle gönderilir
      if (isDirty() && !timer.current) timer.current = setTimeout(() => !conflictRef.current && void flushRef.current(), AUTOSAVE_MS);
    });
    if (!res.ok) {
      if (res.code === 'conflict') {
        conflictRef.current = true;
        setConflict(true);
      }
      toast.error(res.error);
      return;
    }
    setVersion(res.data.updatedAt);
    setValues((v) => ({
      ...v,
      status,
      slug: res.data.slug,
      updated_at: res.data.updatedAt,
      status_changed_at: new Date().toISOString(),
      // Geçiş uygulanmışsa veritabanı bugünün tarihini yazar, satıştan çıkınca siler
      ...(v.closed_on === undefined ? {} : { closed_on: isClosedStatus(status) ? istanbulDay(new Date()) : null }),
      published_at: v.published_at ?? (status === 'published' ? new Date().toISOString() : null),
    }));
    toast.success(status === 'published' ? 'İlan yayınlandı.' : status === 'pending' ? 'İlan onaya gönderildi.' : 'İlan durumu güncellendi.');
  }

  function closedDateSaved(day: string, updatedAt: string) {
    setVersion(updatedAt);
    setValues((v) => ({ ...v, closed_on: day, updated_at: updatedAt }));
  }

  const missing = editorMissingInfo({ values, taxonomy, perms });
  const readyCount = media.filter((m) => m.status === 'ready').length;
  const publishChecks = publishChecklist({ ...values, readyPhotos: readyCount });
  const complete: Record<EditorStepId, boolean> = {
    temel: publishChecks.title && publishChecks.price,
    konum: publishChecks.location,
    ozellikler: values.gross_m2 !== null,
    fotograflar: readyCount > 0,
    aciklama: publishChecks.description,
    seo: Boolean(values.seo_description || (values.description ?? '').length >= 110),
    yayin: values.status === 'published',
  };
  const doneCount = EDITOR_STEPS.filter((s) => complete[s.id]).length;
  const stepIndex = EDITOR_STEPS.findIndex((s) => s.id === step);
  const siteLink = listingSiteLink(siteBase, { ...values, offSite: isOffSite(values) });
  const isPublic = siteLink.kind === 'public';

  const ctx = useMemo<EditorCtx>(
    () => ({ values, loadedPrice, set, errors, location, setLocation, featureIds, setFeatureIds, media, setMedia, taxonomy, perms, map, readOnly }),
    [values, loadedPrice, set, errors, location, setLocation, featureIds, setFeatureIds, media, taxonomy, perms, map, readOnly],
  );

  return (
    <EditorContext.Provider value={ctx}>
      <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <Breadcrumbs items={[{ label: 'İlanlar', href: '/admin/ilanlar' }, { label: values.reference_no || 'İlan düzenle' }]} />
          <h1 className="line-clamp-2 font-display text-[1.7rem] leading-tight tracking-tight sm:text-[2rem]">{values.title || 'Yeni ilan'}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-muted-foreground">
            <span className="numeric font-semibold text-foreground">{values.reference_no}</span>
            <span>
              · {LISTING_TYPE_LABELS[values.listing_type]} · {taxonomy.propertyTypes.find((t) => t.id === values.property_type_id)?.name}
            </span>
            <ListingStatusBadge status={values.status} deleted={Boolean(values.deleted_at)} />
            {values.is_demo && <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11.5px] font-semibold">Demo</span>}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SaveIndicator state={save} onRetry={() => void flush()} readOnly={readOnly} />
          {siteLink.href ? (
            <Button asChild variant="outline" size="sm">
              <a href={siteLink.href} target="_blank" rel="noopener noreferrer">
                {isPublic ? <ExternalLink /> : <Eye />} {isPublic ? 'Sitede gör' : 'Önizle'}
              </a>
            </Button>
          ) : (
            <span className="inline-flex flex-col items-center gap-0.5">
              <Button variant="outline" size="sm" disabled>
                {isPublic ? <ExternalLink /> : <Eye />} {isPublic ? 'Sitede gör' : 'Önizle'}
              </Button>
              <span className="text-[12px] leading-tight text-muted-foreground">{SITE_ADDRESS_MISSING_NOTE}</span>
            </span>
          )}
        </div>
      </div>

      {values.deleted_at && (
        <p role="alert" className="mb-6 rounded-2xl bg-danger-soft px-5 py-3.5 text-sm font-medium text-danger">
          Bu ilan çöp kutusunda ve düzenlenemez. İlanlar › Çöp kutusu bölümünden geri yükleyebilirsiniz.
        </p>
      )}
      {!perms.update && !values.deleted_at && (
        <p className="mb-6 rounded-2xl bg-surface-muted px-5 py-3.5 text-sm text-muted-foreground">Bu ilanı görüntüleme yetkiniz var; düzenleme yetkiniz yok.</p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] xl:grid-cols-[15rem_minmax(0,1fr)]">
        <nav aria-label="İlan adımları" className="min-w-0 lg:sticky lg:top-24 lg:self-start">
          <div className="mb-3 hidden lg:block" aria-hidden>
            <div className="flex items-baseline justify-between text-[12.5px] font-semibold text-muted-foreground">
              <span>İlerleme</span>
              <span className="numeric">
                {doneCount}/{EDITOR_STEPS.length}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-sunken">
              <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${(doneCount / EDITOR_STEPS.length) * 100}%` }} />
            </div>
          </div>
          <ol className="tab-strip scrollbar-none relative -mx-4 flex gap-1.5 overflow-x-auto px-4 pb-1 lg:mx-0 lg:flex-col lg:overflow-visible lg:px-0">
            {EDITOR_STEPS.map((s, i) => {
              const active = s.id === step;
              return (
                <li key={s.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => goTo(s.id)}
                    aria-current={active ? 'step' : undefined}
                    className={cn(
                      'flex min-h-11 w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium transition',
                      active ? 'bg-surface text-foreground shadow-[var(--shadow-1)] ring-1 ring-border' : 'text-foreground/70 hover:bg-surface/70',
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-6 shrink-0 items-center justify-center rounded-full text-[12px] font-bold',
                        complete[s.id] ? 'bg-success text-white' : active ? 'bg-primary text-primary-fg' : 'bg-surface-muted text-muted-foreground',
                      )}
                    >
                      {complete[s.id] ? <Check className="size-3.5" aria-hidden /> : i + 1}
                    </span>
                    <span className="whitespace-nowrap">{s.label}</span>
                    <span className="sr-only">{complete[s.id] ? '(tamamlandı)' : ''}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        </nav>

        <div className="min-w-0">
          <div className="rounded-2xl border border-border bg-surface p-5 shadow-[var(--shadow-1)] sm:p-7">
            <h2 className="mb-6 text-[1.15rem] font-bold">
              <span className="text-muted-foreground">{stepIndex + 1}/7 · </span>
              {EDITOR_STEPS[stepIndex].label}
            </h2>
            {step !== 'fotograflar' && <ListingLinksWarning />}
            {step === 'temel' && <StepBasics />}
            {step === 'konum' && <StepLocation />}
            {step === 'ozellikler' && <StepDetails />}
            {photosOpened && (
              <MediaManager
                propertyId={values.id}
                propertyTitle={values.title}
                initialMedia={media}
                canManage={perms.media && !values.deleted_at}
                hidden={step !== 'fotograflar'}
                onMediaChange={setMedia}
              />
            )}
            {photosOpened && <ListingLinks hidden={step !== 'fotograflar'} />}
            {step === 'aciklama' && <StepDescription />}
            {step === 'seo' && <StepSeo siteHost={siteHost} />}
            {step === 'yayin' && (
              <StepPublish siteBase={siteBase} onStatus={changeStatus} statusPending={statusPending} stats={data.stats} priceHistory={data.priceHistory} history={data.history} onClosedDate={closedDateSaved} />
            )}
          </div>

          <StickyActionBar className="mt-5 justify-between">
            <Button variant="outline" disabled={stepIndex === 0} onClick={() => goTo(EDITOR_STEPS[stepIndex - 1].id)}>
              <ArrowLeft /> Önceki
            </Button>
            {stepIndex < EDITOR_STEPS.length - 1 ? (
              <Button onClick={() => goTo(EDITOR_STEPS[stepIndex + 1].id)}>
                Sonraki: {EDITOR_STEPS[stepIndex + 1].label} <ArrowRight />
              </Button>
            ) : (
              <Button asChild variant="soft">
                <Link href="/admin/ilanlar">İlanlara dön</Link>
              </Button>
            )}
          </StickyActionBar>
        </div>
      </div>

      <ConfirmDialog
        open={missingConfirm !== null}
        onOpenChange={(open) => !open && setMissingConfirm(null)}
        title="Boş kalan bilgiler"
        description="Bu bilgileri yazmadınız; ilanda satırları çıkmaz. Bu bir hatırlatmadır, bu hâliyle devam edebilirsiniz."
        confirmLabel={missingConfirm === 'pending' ? 'Yine de onaya gönder' : 'Yine de yayınla'}
        onConfirm={() => {
          if (missingConfirm) void applyStatus(missingConfirm);
        }}
      >
        <ul className="mt-4 max-h-64 list-disc space-y-1 overflow-y-auto rounded-xl bg-surface-muted py-3 pr-3 pl-8 text-[13.5px]">
          {missing.map((m) => (
            <li key={m.key} className="first-letter:uppercase">
              {m.label}
            </li>
          ))}
        </ul>
        <Button
          variant="soft"
          className="mt-4"
          onClick={() => {
            setMissingConfirm(null);
            goTo('ozellikler');
          }}
        >
          <PencilLine /> Eksikleri şimdi yaz
        </Button>
      </ConfirmDialog>

      <Dialog open={conflict} onOpenChange={() => undefined}>
        <DialogContent
          title="İlan başka bir oturumda değiştirildi"
          description="Siz düzenlerken bu ilan başka bir kullanıcı veya sekme tarafından kaydedildi. Veri kaybını önlemek için son hali yüklenecek; kaydedilmemiş son değişikliklerinizi yeniden girmeniz gerekebilir."
          onEscapeKeyDown={(e) => e.preventDefault()}
          onPointerDownOutside={(e) => e.preventDefault()}
        >
          <div className="mt-6 flex justify-end">
            <Button onClick={() => window.location.reload()}>
              <RefreshCw /> Son hali yükle
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </EditorContext.Provider>
  );
}

function SaveIndicator({ state, onRetry, readOnly }: { state: SaveState; onRetry: () => void; readOnly: boolean }) {
  if (readOnly) return null;
  const base = 'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold';
  switch (state.kind) {
    case 'saving':
      return (
        <span className={cn(base, 'bg-surface-muted text-muted-foreground')} role="status">
          <Loader2 className="size-3.5 animate-spin" aria-hidden /> Kaydediliyor…
        </span>
      );
    case 'dirty':
      return (
        <span className={cn(base, 'bg-surface-muted text-muted-foreground')} role="status">
          <span className="size-2 rounded-full bg-warning" aria-hidden /> Değişiklikler kaydedilecek
        </span>
      );
    case 'saved':
      return (
        <span className={cn(base, 'bg-success-soft text-success')} role="status">
          <CheckCircle2 className="size-3.5" aria-hidden /> Kaydedildi · {formatTime(state.at)}
        </span>
      );
    case 'invalid':
      return (
        <span className={cn(base, 'bg-warning-soft text-warning')} role="alert">
          <AlertTriangle className="size-3.5" aria-hidden /> Hatalı alanlar düzeltilince kaydedilecek
        </span>
      );
    case 'error':
      return (
        <button type="button" onClick={onRetry} className={cn(base, 'bg-danger-soft text-danger hover:bg-danger-soft/80')} role="alert" title={state.message}>
          <CloudOff className="size-3.5" aria-hidden /> Kaydedilemedi — tekrar dene
        </button>
      );
    default:
      return (
        <span className={cn(base, 'text-muted-foreground')}>
          <CheckCircle2 className="size-3.5" aria-hidden /> Otomatik kaydediliyor
        </span>
      );
  }
}
