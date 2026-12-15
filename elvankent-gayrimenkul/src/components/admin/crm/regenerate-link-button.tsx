'use client';

import { useState } from 'react';
import { Copy, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { toast } from '@/components/ui/toast';
import { regenerateCollectionLink } from '@/app/actions/admin-crm';

/**
 * Sunum bağlantısı veritabanında yalnız özet olarak tutulur; sonradan okunamaz. Bu düğme yeni bağlantı üretir (önceki hemen
 * geçersiz olur) ve yeni bağlantıyı BİR KEZ gösterir.
 */
export function RegenerateLinkButton({ id, linkBase }: { id: string; linkBase: string }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [link, setLink] = useState<string | null>(null);

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Bağlantı kopyalandı.');
    } catch {
      toast.error('Bağlantı kopyalanamadı; aşağıdaki adresi elle kopyalayın.');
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
      const url = `${linkBase}${res.data.token}`;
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
        {!pending && <RefreshCw />} Yeni bağlantı üret
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Yeni bağlantı üretilsin mi?"
        description="Önceki bağlantı hemen geçersiz olur; müşteriye yeni bağlantıyı göndermeniz gerekir. Yeni bağlantı yalnız bir kez gösterilir."
        confirmLabel="Üret"
        onConfirm={run}
      />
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
            <Copy className="size-3.5" aria-hidden /> Kopyala
          </button>
        </p>
      )}
    </>
  );
}
