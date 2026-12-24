import { trCevirici, type T } from '@/i18n/cekirdek';
import { ATAMA } from '@/i18n/tr/panel/atama';

/* Metin üretenler `t` alır (varsayılan Türkçe); sunucu bileşeninde: getT(ATAMA) */
type AtamaT = T<typeof ATAMA.tr>;
const TR = /* @__PURE__ */ trCevirici(ATAMA);

/**
 * P2-E · Talep devri kaydı metni. Kayıt `lead_activities` içinde `kind = 'system'`, `metadata.event = 'assignment'` olarak
 * veritabanı tetikleyicisiyle yazılır (istemci oluşturamaz). Üyeliği kapanmış kişi "Eski üye", kullanıcısız işlem "Sistem".
 */
export type AssignmentAction = 'initial' | 'transfer' | 'unassign';

export interface AssignmentMeta {
  action: AssignmentAction;
  from: string | null;
  to: string | null;
  actor: 'user' | 'system';
}

export function readAssignment(kind: string, metadata: unknown): AssignmentMeta | null {
  if (kind !== 'system' || !metadata || typeof metadata !== 'object') return null;
  const m = metadata as Record<string, unknown>;
  if (m.event !== 'assignment') return null;
  const action = m.action;
  if (action !== 'initial' && action !== 'transfer' && action !== 'unassign') return null;
  const id = (v: unknown) => (typeof v === 'string' && v ? v : null);
  return { action, from: id(m.from), to: id(m.to), actor: m.actor === 'system' ? 'system' : 'user' };
}

export function assignmentText(a: AssignmentMeta, nameOf: (id: string) => string | undefined, t: AtamaT = TR): string {
  const name = (id: string | null) => (id ? (nameOf(id) ?? t('eskiUye')) : t('atanmamis'));
  switch (a.action) {
    case 'initial':
      return t('atandi', { kime: name(a.to) });
    case 'transfer':
      return t('devredildi', { kimden: name(a.from), kime: name(a.to) });
    case 'unassign':
      return t('kaldirildi', { kimden: name(a.from) });
  }
}

export const actorText = (by: string | null, actor: 'user' | 'system', nameOf: (id: string) => string | undefined, t: AtamaT = TR) =>
  actor === 'system' || !by ? t('yapanSistem') : t('yapan', { ad: nameOf(by) ?? t('eskiUye') });
