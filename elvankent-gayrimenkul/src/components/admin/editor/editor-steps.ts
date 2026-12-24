/** İlan sihirbazı adımları (sunucu ve istemci ortak kullanır; 'use client' dosyasında tutulmaz). Adı: ILAN_DUZENLEYICI › adim.kod */
export const EDITOR_STEPS = [
  { id: 'temel' },
  { id: 'konum' },
  { id: 'ozellikler' },
  { id: 'fotograflar' },
  { id: 'aciklama' },
  { id: 'seo' },
  { id: 'yayin' },
] as const;

export type EditorStepId = (typeof EDITOR_STEPS)[number]['id'];

export function parseEditorStep(value: string | undefined): EditorStepId {
  return (EDITOR_STEPS.some((s) => s.id === value) ? value : 'temel') as EditorStepId;
}
