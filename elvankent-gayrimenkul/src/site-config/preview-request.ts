import 'server-only';
import { cache } from 'react';
import { cookies, draftMode } from 'next/headers';
import { PREVIEW_COOKIE, verifyPreviewToken } from '@/site-config/preview';

/** Bu istekte imzalı site önizlemesi hangi ofis için açık: Next draft mode AÇIK ve önizleme çerezi geçerliyse ofisin kimliği, yoksa null */
export const previewOrgId = cache(async (): Promise<string | null> => {
  try {
    if (!(await draftMode()).isEnabled) return null;
    return verifyPreviewToken((await cookies()).get(PREVIEW_COOKIE)?.value);
  } catch {
    return null; // istek bağlamı yok (derleme)
  }
});
