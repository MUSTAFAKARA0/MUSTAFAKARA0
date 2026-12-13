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

export function assignmentText(a: AssignmentMeta, nameOf: (id: string) => string | undefined): string {
  const name = (id: string | null) => (id ? (nameOf(id) ?? 'Eski üye') : 'Atanmamış');
  switch (a.action) {
    case 'initial':
      return `Talep atandı: ${name(a.to)}`;
    case 'transfer':
      return `Sorumluluk devredildi: ${name(a.from)} → ${name(a.to)}`;
    case 'unassign':
      return `Atama kaldırıldı: ${name(a.from)}`;
  }
}

export const actorText = (by: string | null, actor: 'user' | 'system', nameOf: (id: string) => string | undefined) =>
  actor === 'system' || !by ? 'İşlemi yapan: Sistem' : `İşlemi yapan: ${nameOf(by) ?? 'Eski üye'}`;
