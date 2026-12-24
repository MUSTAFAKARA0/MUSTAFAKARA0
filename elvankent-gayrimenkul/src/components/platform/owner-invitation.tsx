'use client';

import { useT } from '#i18n';
import { SAHIP_DAVETI } from '@/i18n/tr/konsol/sahip-daveti';
import { useState } from 'react';
import { MailPlus, Send, XCircle } from 'lucide-react';
import { ActionButton } from '@/components/panel/action-controls';
import { Badge } from '@/components/ui/badge';
import { revokeOwnerInvitationAction, sendOwnerInvitationAction } from '@/app/actions/platform';
import { useFormat } from '@/hooks/use-format';
import type { InitialInvitation } from '@/modules/platform/invitations/service';

export type OwnerInvitationView = {
  status: 'pending' | 'expired' | 'accepted' | 'revoked';
  expiresAt: string | null;
  lastSentAt: string | null;
  acceptedAt: string | null;
  accountPending: boolean;
} | null;

const TONE = { pending: 'warning', expired: 'danger', accepted: 'success', revoked: 'neutral' } as const;

/**
 * Sahip hesabı ve davet durumu (P0.4). Geçici şifre veya davet bağlantısı GÖSTERİLMEZ; davet
 * yalnızca sahibin e-postasına gider. İşlemler sunucuda süper admin olarak doğrulanır.
 */
export function OwnerInvitationCard({ orgId, email, invitation: initial }: { orgId: string; email: string | null; invitation: OwnerInvitationView }) {
  const t = useT(SAHIP_DAVETI);
  const { formatDateTime } = useFormat();
  // İşlem sonucu hemen yansır (oluşturma ekranında sayfa verisi yenilenmez)
  const [override, setOverride] = useState<OwnerInvitationView | undefined>(undefined);
  const invitation = override === undefined ? initial : override;
  const status = invitation?.status ?? null;
  const send = async () => {
    const res = await sendOwnerInvitationAction(orgId);
    if (res.ok) setOverride({ status: 'pending', expiresAt: res.data.expiresAt, lastSentAt: new Date().toISOString(), acceptedAt: null, accountPending: true });
    // Bağlantı yenilendi ama e-posta gitmedi: önceki gönderimin zamanı bu bağlantıyı anlatmaz
    else if (res.code === 'email_failed') setOverride({ status: 'pending', expiresAt: null, lastSentAt: null, acceptedAt: null, accountPending: true });
    return res;
  };
  const revoke = async () => {
    const res = await revokeOwnerInvitationAction(orgId);
    if (res.ok) setOverride({ status: 'revoked', expiresAt: null, lastSentAt: invitation?.lastSentAt ?? null, acceptedAt: null, accountPending: true });
    return res;
  };

  return (
    <div className="space-y-3" data-testid="owner-invitation" data-status={status ?? 'none'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[12.5px] text-muted-foreground">{t('sahip')}</p>
          <p className="truncate text-[14px] font-semibold">{email ?? '—'}</p>
        </div>
        {status && <Badge variant={TONE[status]}>{t(`durum.${status}`)}</Badge>}
      </div>

      {status === 'pending' && (
        <p className="text-[12.5px] text-muted-foreground">
          {invitation!.lastSentAt ? t('kabul', { tarih: formatDateTime(invitation!.lastSentAt) }) : t('hazir')}
          {invitation!.expiresAt && invitation!.lastSentAt ? ` ${t('gecerli', { tarih: formatDateTime(invitation!.expiresAt) })}` : ''}
        </p>
      )}
      {(status === 'pending' || status === 'expired') && !invitation!.accountPending && (
        <p className="text-[12.5px] text-muted-foreground">{t('baskaYol')}</p>
      )}
      {status === 'accepted' && invitation?.acceptedAt && <p className="text-[12.5px] text-muted-foreground">{t('etkinlestirildi', { tarih: formatDateTime(invitation.acceptedAt) })}</p>}
      {status === 'expired' && <p className="text-[12.5px] text-muted-foreground">{t('doldu')}</p>}
      {status === 'revoked' && <p className="text-[12.5px] text-muted-foreground">{t('iptalEdildi')}</p>}
      {!invitation && <p className="text-[12.5px] text-muted-foreground">{t('kayitYok')}</p>}

      {status !== 'accepted' && (
        <div className="flex flex-wrap gap-2">
          {status === 'pending' && (
            <ActionButton size="sm" variant={invitation!.lastSentAt ? 'outline' : 'primary'} action={send}>
              <Send /> {invitation!.lastSentAt ? t('tekrarGonder') : t('gonder')}
            </ActionButton>
          )}
          {!invitation && (
            <ActionButton size="sm" variant="outline" action={send}>
              <Send /> {t('gonder')}
            </ActionButton>
          )}
          {(status === 'expired' || status === 'revoked') && (
            <ActionButton size="sm" variant="primary" action={send}>
              <MailPlus /> {status === 'expired' ? t('yeniGonder') : t('yeni')}
            </ActionButton>
          )}
          {(status === 'pending' || status === 'expired') && (
            <ActionButton
              size="sm"
              variant="danger-ghost"
              action={revoke}
              confirm={{ title: t('iptalBaslik'), description: t('iptalAciklama'), confirmLabel: t('iptalEt'), cancelLabel: t('iptalVazgec'), destructive: true }}
            >
              <XCircle /> {t('iptalEt')}
            </ActionButton>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * PILOT · Açılış ekranı: davet açılışla birlikte kendiliğinden gönderildi. "Kabul edildi" e-posta sağlayıcısının kabulüdür
 * (alıcının gelen kutusuna teslim garantisi değildir). Gönderilemediyse organizasyon açılmıştır; buradan yeniden gönderilir.
 */
export function InitialInvitationResult({ orgId, email, invitation }: { orgId: string; email: string; invitation: InitialInvitation }) {
  const t = useT(SAHIP_DAVETI);
  const sent = invitation.status === 'sent';
  return (
    <div className="space-y-3">
      {sent ? (
        <p className="rounded-xl bg-success-soft px-3.5 py-2.5 text-[13.5px] text-success" data-testid="initial-invitation" data-status="sent">
          {t('ilkGonderildi', { eposta: invitation.email })}
        </p>
      ) : (
        <p role="alert" className="rounded-xl bg-warning-soft px-3.5 py-2.5 text-[13.5px] text-warning" data-testid="initial-invitation" data-status="failed">
          {t('ilkGonderilemedi', { hata: invitation.status === 'failed' ? invitation.error : '' })}
        </p>
      )}
      <OwnerInvitationCard
        orgId={orgId}
        email={email}
        invitation={{ status: 'pending', expiresAt: sent ? invitation.expiresAt : null, lastSentAt: sent ? invitation.sentAt : null, acceptedAt: null, accountPending: true }}
      />
    </div>
  );
}
