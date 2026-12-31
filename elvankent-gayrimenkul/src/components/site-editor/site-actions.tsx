'use client';

import { useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import { reachServer, TRY_AGAIN } from '@/components/common/reach-server';
import { toast } from '@/components/ui/toast';
import { Eye, Rocket, Save, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { Field, Input } from '@/components/ui/form-controls';
import { cn } from '@/lib/utils';
import { beginSaveRefresh, hasUnsavedChanges, useDirtyGuard, waitForSaveRefresh } from '@/components/common/dirty-guard';
import type { ActionResult } from '@/platform/actions';
import type { BrandInput } from '@/site-editor/brand-input';
import type { SavedDraft } from '@/site-editor/types';
import type { SiteSection } from '@/site-config/schema';

type Size = 'xs' | 'sm' | 'md';

/**
 * Site editörünün yazma işlemleri. Formlar (Header, Menü, Footer, Marka, Tasarım…) KARAY Site
 * Builder ve ofis paneli /admin/site için AYNI bileşenlerdir; hangi sunucu işleminin çağrılacağını
 * bu bağlam belirler:
 *   KARAY  → app/actions/site-builder (süper admin; site kimliği sunucuda bağlanır: .bind(null, orgId))
 *   ofis   → app/actions/admin-site   (settings.manage; organizasyon OTURUMDAN, istemciden alınmaz)
 * Her iki yol da aynı servise (@/site-editor/service) ve aynı veritabanı fonksiyonlarına gider.
 */
type Saved = ActionResult<SavedDraft>;

export interface SiteEditorActions {
  saveSection: (section: SiteSection, value: unknown, expected?: string | null) => Promise<Saved>;
  saveBrand: (input: BrandInput, expected?: string | null) => Promise<Saved>;
  applyFamily: (familyId: string, expected?: string | null) => Promise<Saved>;
}

/**
 * Taslak eşzamanlılık belirteci (P0.2): sayfanın yüklendiği andaki taslak zamanı. Her kayıtta
 * gönderilir; taslak bu arada başka biri (ör. KARAY ↔ ofis) tarafından değiştirildiyse sunucu
 * kaydı reddeder ve kullanıcıdan güncel taslağı incelemesini ister. Kayıt sonrası sayfa tazelenince
 * belirteç de yenilenir.
 */
interface SiteEditorContextValue extends SiteEditorActions {
  draftToken: string | null;
}

const SiteEditorContext = createContext<SiteEditorContextValue | null>(null);

export function SiteEditorProvider({ actions, draftToken = null, children }: { actions: SiteEditorActions; draftToken?: string | null; children: ReactNode }) {
  // Sunucudan gelen belirteç (sayfa tazelenince) ile bu sekmenin son kaydının belirteci: hangisi
  // daha yeniyse o kullanılır. Art arda kayıtlar (ör. tema + stil + renk) kendi yazımına takılmaz.
  const latest = useRef(draftToken);
  useEffect(() => {
    latest.current = draftToken;
  }, [draftToken]);
  const run = async (call: (token: string | null) => Promise<Saved>): Promise<Saved> => {
    const res = await reachServer(() => call(latest.current));
    if (res.ok && res.data?.draftToken) latest.current = res.data.draftToken;
    return res;
  };
  return (
    <SiteEditorContext.Provider
      value={{
        draftToken,
        saveSection: (section, value) => run((t) => actions.saveSection(section, value, t)),
        saveBrand: (input) => run((t) => actions.saveBrand(input, t)),
        applyFamily: (familyId) => run((t) => actions.applyFamily(familyId, t)),
      }}
    >
      {children}
    </SiteEditorContext.Provider>
  );
}

export function useSiteEditor(): SiteEditorContextValue {
  const ctx = useContext(SiteEditorContext);
  if (!ctx) throw new Error('SiteEditorProvider eksik');
  return ctx;
}

type PreviewAction = (path: string) => Promise<ActionResult<{ url: string }>>;
type PublishAction = (note: string) => Promise<ActionResult<{ version: number }>>;
type DiscardAction = () => Promise<ActionResult<null>>;

/** Taslak önizlemesini yeni sekmede açar (1 saat geçerli, yalnızca bu tarayıcıda) */
export function PreviewButton({ action, size = 'sm', path = '/', label = 'Önizle' }: { action: PreviewAction; size?: Size; path?: string; label?: string }) {
  const [pending, setPending] = useState(false);
  return (
    <Button
      variant="outline"
      size={size}
      loading={pending}
      onClick={async () => {
        // Sekme tıklama anında açılır (açılır pencere engelleyicisine takılmaz), adres sonra verilir
        const tab = window.open('about:blank', '_blank');
        setPending(true);
        const res = await reachServer(() => action(path), TRY_AGAIN);
        setPending(false);
        if (!res.ok) {
          tab?.close();
          return void toast.error(res.error);
        }
        if (tab) tab.location.href = res.data.url;
        else window.location.href = res.data.url;
      }}
    >
      {!pending && <Eye />} {label}
    </Button>
  );
}

export function PublishButton({ action, disabled, size = 'sm' }: { action: PublishAction; disabled?: boolean; size?: Size }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const [, startTransition] = useTransition();
  return (
    <>
      <Button
        size={size}
        disabled={disabled}
        onClick={async () => {
          await waitForSaveRefresh();
          if (hasUnsavedChanges() && !window.confirm('Bu sekmede kaydedilmemiş değişiklikler var; yayına dahil edilmezler. Yine de devam edilsin mi?')) return;
          setOpen(true);
        }}
        title={disabled ? 'Yayınlanmamış değişiklik yok' : undefined}
      >
        <Rocket /> Değişiklikleri yayınla
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Değişiklikler yayınlansın mı?"
        description="Taslaktaki görünüm canlı siteye alınır ve yeni bir sürüm oluşturulur. Gerekirse Geçmiş sekmesinden önceki sürüme dönebilirsiniz."
        confirmLabel="Yayınla"
        onConfirm={async () => {
          const res = await reachServer(() => action(note));
          if (!res.ok) {
            toast.error(res.error);
            return false;
          }
          toast.success(`Yayınlandı (sürüm ${res.data.version}).`);
          setNote('');
          startTransition(() => router.refresh());
          return true;
        }}
      >
        <Field label="Sürüm notu" htmlFor="publish-note" optional hint="Ör. Tema Marble olarak değiştirildi">
          <Input id="publish-note" value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </ConfirmDialog>
    </>
  );
}

export function DiscardDraftButton({ action, disabled }: { action: DiscardAction; disabled?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [, startTransition] = useTransition();
  return (
    <>
      <Button variant="outline" size="sm" disabled={disabled} onClick={() => setOpen(true)}>
        <Undo2 /> Taslağı geri al
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Yayınlanmamış değişiklikler silinsin mi?"
        description="Taslak, canlıdaki (son yayınlanan) sürüme döner. Bu işlem geri alınamaz."
        confirmLabel="Geri al"
        destructive
        onConfirm={async () => {
          const res = await reachServer(action);
          if (!res.ok) {
            toast.error(res.error);
            return false;
          }
          toast.success(res.message ?? 'Taslak geri alındı.');
          startTransition(() => router.refresh());
          return true;
        }}
      />
    </>
  );
}

/**
 * Kaydetme sonrası tazeleme: router.refresh bitene kadar yayın düğmesi bekler (form başlangıç değerleri yenilenmeden
 * "kaydedilmemiş değişiklik" uyarısı verilmez). Bütün taslak formları bunu kullanır.
 */
export function useSaveRefresh(): () => void {
  const router = useRouter();
  const [refreshPending, startTransition] = useTransition();
  const end = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!refreshPending && end.current) {
      end.current();
      end.current = null;
    }
  }, [refreshPending]);
  useEffect(() => () => end.current?.(), []);
  return () => {
    end.current?.();
    end.current = beginSaveRefresh();
    startTransition(() => router.refresh());
  };
}

/** Bölüm formlarının ortak kaydetme işlevi: taslağa yazar, sayfayı tazeler */
export function useSectionSave(section: SiteSection) {
  const { saveSection } = useSiteEditor();
  const [pending, setPending] = useState(false);
  const refreshAfterSave = useSaveRefresh();
  async function save(value: unknown): Promise<boolean> {
    setPending(true);
    try {
      const res = await saveSection(section, value);
      if (!res.ok) {
        toast.error(res.error);
        return false;
      }
      toast.success(res.message ?? 'Taslağa kaydedildi.');
      refreshAfterSave();
      return true;
    } finally {
      setPending(false);
    }
  }
  return { save, pending };
}

/**
 * Formların altındaki yapışkan kaydetme çubuğu (telefonda da erişilebilir).
 * `direct`: ekranda taslak yok, kayıt hemen geçerli olur (KARAYS ayarları, ofis özellikleri); metinler taslaktan söz etmez.
 * `dirty` uyarıyı, çıkış sorusunu ve "Vazgeç"i yönetir; `canSave` yalnız kaydet düğmesini (verilmezse `dirty` ile aynı).
 */
export function SaveBar({ pending, dirty, canSave = dirty, onSave, onReset, note, direct = false, saveLabel = direct ? 'Kaydet' : 'Taslağa kaydet' }: { pending: boolean; dirty: boolean; canSave?: boolean; onSave: () => void; onReset?: () => void; note?: string; direct?: boolean; saveLabel?: string }) {
  useDirtyGuard(dirty);
  const text = direct
    ? { dirty: 'Kaydedilmemiş değişiklikler var.', short: 'Değişiklik yok', clean: 'Değişiklikler kaydedilince hemen geçerli olur.' }
    : { dirty: 'Kaydedilmemiş değişiklikler var — taslağa kaydedin.', short: 'Taslağa kaydedilir', clean: 'Değişiklikler taslağa kaydedilir; canlı site yayınlayana kadar değişmez.' };
  return (
    <div
      className={cn(
        'sticky bottom-0 z-10 -mx-4 mt-6 border-t bg-surface px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] transition-colors before:pointer-events-none before:absolute before:inset-x-0 before:-top-7 before:h-7 before:bg-gradient-to-t before:from-background before:to-transparent sm:mx-0 sm:rounded-2xl sm:border sm:px-5 sm:pb-3',
        dirty ? 'border-amber-400 bg-amber-50' : 'border-border',
      )}
    >
      {/* Telefonda tek satır: kısa durum metni + düğmeler; tam metin ekran okuyucuya ve geniş ekrana kalır */}
      <div className="flex items-center justify-between gap-3">
        <p role="status" className={cn('flex min-w-0 items-start gap-2 text-[13px]', dirty ? 'font-semibold text-amber-900' : 'text-muted-foreground')}>
          {dirty && <span className="mt-[0.4em] size-2 shrink-0 rounded-full bg-amber-500" aria-hidden />}
          <span aria-hidden className="truncate sm:hidden">
            {dirty ? 'Kaydedilmemiş değişiklik var' : text.short}
          </span>
          <span className="sr-only sm:not-sr-only">
            {dirty ? text.dirty : (note ?? text.clean)}
          </span>
        </p>
        <div className="flex shrink-0 gap-2">
          {onReset && (
            <Button type="button" variant="ghost" size="sm" className="pn-quiet" disabled={!dirty || pending} onClick={onReset}>
              Vazgeç
            </Button>
          )}
          <Button type="button" size="sm" loading={pending} disabled={!canSave} onClick={onSave}>
            {!pending && <Save />} {saveLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}
