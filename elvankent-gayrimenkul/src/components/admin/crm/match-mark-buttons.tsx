'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { RotateCcw, Send, ThumbsDown } from 'lucide-react';
import { useT } from '#i18n';
import { ESLESME_ISARETI } from '@/i18n/tr/panel/eslesme-isareti';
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
  label,
}: {
  criteriaId: string;
  propertyId: string;
  status: Status;
  version: number;
  canWrite: boolean;
  /** Ekran okuyucu için satırı ayırt eden ad (ilan no · müşteri) */
  label?: string;
}) {
  const t = useT(ESLESME_ISARETI);
  const router = useRouter();
  // Yenileme bitene kadar düğmeler kapalı kalır: eski sürümle ikinci tıklama kendi işlemiyle çakışmasın
  const [pending, start] = useTransition();
  const [sending, setSending] = useState(false);
  const busy = sending || pending;
  const aria = (action: string) => (label ? `${action}: ${label}` : undefined);

  if (!canWrite) return null;

  async function set(next: Status) {
    if (busy) return;
    setSending(true);
    try {
      const res = await markMatch({ criteriaId, propertyId, status: next, version });
      if (!res.ok) {
        toast.error(res.error);
        if (res.code === 'version_conflict') start(() => router.refresh());
        return;
      }
      toast.success(
        t(next === 'forwarded' ? 'iletildi' : next === 'dismissed' ? 'ilgisizOldu' : 'kaldirildi'),
      );
      start(() => router.refresh());
    } catch {
      toast.error(t('baglanti'));
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex flex-wrap gap-2" aria-busy={busy}>
      {status === 'new' ? (
        <>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => void set('forwarded')} aria-label={aria(t('ilettim'))}>
            <Send aria-hidden /> {t('ilettim')}
          </Button>
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void set('dismissed')} aria-label={aria(t('ilgisiz'))}>
            <ThumbsDown aria-hidden /> {t('ilgisiz')}
          </Button>
        </>
      ) : (
        <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => void set('new')} aria-label={aria(t('kaldir'))}>
          <RotateCcw aria-hidden /> {t('kaldir')}
        </Button>
      )}
    </div>
  );
}
