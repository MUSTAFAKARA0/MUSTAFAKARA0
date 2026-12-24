'use client';

import { useState } from 'react';
import { useT } from '#i18n';
import { Copy, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/toast';
import { PresentationLanguageField } from '@/components/admin/crm/presentation-language';
import { regenerateCollectionLink } from '@/app/actions/admin-crm';
import type { Locale } from '@/i18n/cekirdek';
import { SECKI_FORMU } from '@/i18n/tr/panel/secki-formu';

/**
 * Sunum bağlantısı veritabanında yalnız özet olarak tutulur; sonradan okunamaz. Bu düğme yeni bağlantı üretir (önceki hemen
 * geçersiz olur) ve yeni bağlantıyı BİR KEZ gösterir. `linkBaseEn` yalnız ofisin İngilizcesi yayındayken verilir: dil seçimi açılır.
 */
export function RegenerateLinkButton({ id, linkBase, linkBaseEn = null }: { id: string; linkBase: string; linkBaseEn?: string | null }) {
  const t = useT(SECKI_FORMU);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [dil, setDil] = useState<Locale>('tr');
  const [link, setLink] = useState<string | null>(null);

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t('kopyalandi'));
    } catch {
      toast.error(t('kopyalanamadiAsagi'));
    }
  }

  async function run(): Promise<boolean> {
    setPending(true);
    try {
      const res = await regenerateCollectionLink(id);
      if (!res.ok) {
        toast.error(res.error);
        return false;
      }
      const url = `${dil === 'en' && linkBaseEn ? linkBaseEn : linkBase}${res.data.token}`;
      setLink(url);
      await copy(url);
      return true;
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button size="xs" variant="outline" loading={pending} onClick={() => setOpen(true)}>
        {!pending && <RefreshCw />} {t('yeniUret')}
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={t('yeniSoru')}
        description={t('yeniAciklama')}
        confirmLabel={t('uret')}
        onConfirm={run}
      >
        {linkBaseEn && (
          <div className="mt-4">
            <PresentationLanguageField id={`dil-${id}`} value={dil} onChange={setDil} />
          </div>
        )}
      </ConfirmDialog>
      {link && (
        <p className="flex w-full min-w-0 items-center gap-2 rounded-xl bg-success-soft px-3 py-2 text-[12.5px] text-success" role="status">
          <span className="min-w-0 flex-1 truncate font-mono" title={link}>
            {link}
          </span>
          <button
            type="button"
            className="inline-flex min-h-9 shrink-0 items-center gap-1 font-semibold underline underline-offset-2"
            onClick={() => copy(link)}
          >
            <Copy className="size-3.5" aria-hidden /> {t('kopyala')}
          </button>
        </p>
      )}
    </>
  );
}
