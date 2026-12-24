'use client';

import { useT } from '#i18n';
import { PANEL_ORTAK } from '@/i18n/tr/panel/ortak';
import { PanelError } from '@/components/common/panel-error';

export default function AdminError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT(PANEL_ORTAK);
  return <PanelError error={error} reset={reset} homeHref="/admin" homeLabel={t('paneleDon')} />;
}
