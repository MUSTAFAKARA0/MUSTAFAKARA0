'use client';

import { useT } from '#i18n';
import { ActionButton } from '@/components/panel/action-controls';
import { updateAppointment } from '@/app/actions/admin-crm';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { RANDEVU_FORMU } from '@/i18n/tr/panel/randevu-formu';
import { APPOINTMENT_TRANSITIONS, type AppointmentStatus } from '@/modules/crm/constants';

export function AppointmentActions({ id, status }: { id: string; status: AppointmentStatus }) {
  const t = useT(RANDEVU_FORMU);
  const islem: Partial<Record<AppointmentStatus, string>> = etiketHaritasi(RANDEVU_FORMU, 'islem', t);
  return (
    <div className="flex flex-wrap gap-1.5">
      {APPOINTMENT_TRANSITIONS[status].map((next) => (
        <ActionButton
          key={next}
          size="xs"
          variant={next === 'cancelled' ? 'danger-ghost' : next === 'confirmed' ? 'primary' : 'outline'}
          confirm={next === 'cancelled' ? { title: t('iptalSoru'), confirmLabel: t('islem.cancelled'), cancelLabel: t('iptalVazgec') } : undefined}
          action={() => updateAppointment(id, { status: next })}
        >
          {islem[next] ?? next}
        </ActionButton>
      ))}
    </div>
  );
}
