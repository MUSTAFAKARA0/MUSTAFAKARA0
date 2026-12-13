'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { RotateCcw, Send, ThumbsDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { markMatch } from '@/app/actions/admin-match';

type Status = 'new' | 'forwarded' | 'dismissed';

/**
 * P3-2 · Eşleşme işareti. "Müşteriye ilettim" yalnız danışmanın BEYANIDIR (sistem mesaj göndermez, teslim / görüldü
 * bilgisi yoktur). İşaret ofis geneli tektir; eski ekrandan gelen işlem "kayıt değişti" uyarısıyla yenilenir.
 */
export function MatchMarkButtons({
  criteriaId,
  propertyId,
  status,
  version,
  canWrite,
}: {
  criteriaId: string;
  propertyId: string;
  status: Status;
  version: number;
  canWrite: boolean;
}) {
  const router = useRouter();
  const [, start] = useTransition();
  const [busy, setBusy] = useState(false);

  if (!canWrite) return null;

  async function set(next: Status) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await markMatch({ criteriaId, propertyId, status: next, version });
      if (!res.ok) {
        toast.error(res.error);
        if (res.code === 'version_conflict') start(() => router.refresh());
        return;
      }
      toast.success(
        next === 'forwarded' ? 'İletildi olarak işaretlendi (sizin beyanınız).' : next === 'dismissed' ? 'İlgisiz olarak işaretlendi.' : 'İşaret kaldırıldı.',
      );
      start(() => router.refresh());
    } catch {
      toast.error('Sunucuya ulaşılamadı. Bağlantınızı kontrol edip tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2" aria-busy={busy}>
      {status === 'new' ? (
        <>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void set('forwarded')}>
            <Send aria-hidden /> Müşteriye ilettim
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void set('dismissed')}>
            <ThumbsDown aria-hidden /> İlgisiz
          </Button>
        </>
      ) : (
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void set('new')}>
          <RotateCcw aria-hidden /> İşareti kaldır
        </Button>
      )}
    </div>
  );
}
