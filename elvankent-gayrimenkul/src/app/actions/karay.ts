'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { after } from 'next/server';
import { z } from 'zod';
import type { T } from '@/i18n/cekirdek';
import { ceviriciSunucu } from '@/i18n/sunucu';
import { KARAY_FORMU } from '@/i18n/tr/karay/form';
import { DOGRULAMA } from '@/i18n/tr/ortak/dogrulama';
import { makeKarayLeadFields } from '@/lib/karay-lead-fields';
import { createServiceClient } from '@/lib/supabase/server';
import { getRequestFingerprint } from '@/lib/request';
import { zodHatasi } from '@/lib/zod-tr';
import { notifyPlatformLead } from '@/modules/karay/notify';
import { SITE_LOCALE_HEADER } from '@/platform/tenant/dil-anahtari';

export interface KarayLeadState {
  status: 'idle' | 'success' | 'error';
  message?: string;
  errors?: Record<string, string>;
  values?: Record<string, string>;
}

const MIN_FILL_MS = 2500;

const optional = (max: number, t: T<typeof KARAY_FORMU.tr>) =>
  z
    .string()
    .trim()
    .max(max, { message: t('enFazla', { max }) })
    .transform((v) => (v === '' ? undefined : v));

const makeSchema = (t: T<typeof KARAY_FORMU.tr>) => z
  .object({
    kind: z.enum(['info', 'demo']).default('info'),
    ...makeKarayLeadFields(t),
    phone: z
      .string()
      .trim()
      .max(30)
      .refine((v) => v === '' || /^[+0-9 ()-]{7,30}$/.test(v), { message: t('telefonGecersiz') })
      .transform((v) => (v === '' ? undefined : v)),
    message: optional(3000, t),
    // Aydınlatma metninin okunduğunu bildirir; açık rıza DEĞİLDİR (hizmet açık rızaya bağlanmaz)
    kvkk: z.literal(true, { message: t('kvkkGerekli') }),
  })
  .refine((d) => d.email || d.phone, { message: t('iletisimGerekli'), path: ['email'] });

/**
 * KARAY "Bilgi al / Demo talep et" formu. KARAY'ın kendi talep tablosuna (platform_leads)
 * yazılır; hiçbir kiracının (emlak ofisinin) CRM'ine, talebine veya müşteri listesine
 * DÜŞMEZ. Alan adından kiracı çözülmez, istemciden kiracı kimliği alınmaz.
 * Spam koruması: gizli alan, en kısa doldurma süresi, doğrulama, veritabanında IP özetine
 * göre ve genel hız sınırı.
 */
export async function submitKarayLead(_prev: KarayLeadState, formData: FormData): Promise<KarayLeadState> {
  // Formun gönderildiği sayfanın dili: başlığı proxy yazar, istemcinin değeri ezilir
  const locale = (await headers()).get(SITE_LOCALE_HEADER) === 'en' ? 'en' : 'tr';
  const t = ceviriciSunucu(KARAY_FORMU, locale);
  const values: Record<string, string> = {};
  for (const [k, v] of formData.entries()) {
    if (typeof v === 'string' && !['website', 'elapsed', 'kind-choice'].includes(k) && !k.startsWith('$')) values[k] = v.slice(0, 3000);
  }
  // Gizli alanı dolduran bot: başarılı gibi yanıt verilir, kayıt yapılmaz
  if (String(formData.get('website') ?? '').length > 0) {
    return { status: 'success', message: t('alindi') };
  }
  const elapsed = Number(formData.get('elapsed') ?? 0);
  if (!Number.isFinite(elapsed) || elapsed < MIN_FILL_MS) {
    return { status: 'error', message: t('cokHizli'), values };
  }
  const parsed = makeSchema(t).safeParse({ ...values, kvkk: formData.get('kvkk') === 'on' }, { error: zodHatasi(ceviriciSunucu(DOGRULAMA, locale)) });
  if (!parsed.success) {
    const errors: Record<string, string> = {};
    for (const issue of parsed.error.issues) errors[String(issue.path[0] ?? '_')] ??= issue.message;
    return { status: 'error', message: t('isaretliAlanlar'), errors, values };
  }
  const service = createServiceClient();
  if (!service) return { status: 'error', message: t('kullanilamiyor'), values };

  const d = parsed.data;
  const { ipHash, userAgent } = await getRequestFingerprint();
  const { data: id, error } = await service.rpc('submit_platform_lead', {
    p_kind: d.kind,
    p_full_name: d.fullName,
    p_email: d.email ?? '',
    p_phone: d.phone ?? '',
    p_company: d.company ?? '',
    p_city: d.city ?? '',
    p_message: d.message ?? '',
    p_kvkk_consent: true,
    p_ip_hash: ipHash,
    p_user_agent: userAgent,
  });
  if (error) {
    if (error.message === 'rate_limited') {
      return { status: 'error', message: t('cokTalep'), values };
    }
    console.error('[submitKarayLead] rpc failed', error.code);
    return { status: 'error', message: t('gonderilemedi'), values };
  }
  revalidatePath('/platform', 'layout');
  if (id) after(() => notifyPlatformLead(id as string));
  return {
    status: 'success',
    message: d.kind === 'demo' ? t('demoAlindi') : t('alindi'),
  };
}
