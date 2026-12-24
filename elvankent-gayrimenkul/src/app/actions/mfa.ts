'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import type { T } from '@/i18n/cekirdek';
import { OTURUM } from '@/i18n/tr/panel/oturum';
import { getRequestFingerprint } from '@/lib/request';
import { ActionError, ForbiddenError, UnauthenticatedError, runAction, type ActionResult } from '@/platform/actions';
import { logSecurityEvent } from '@/platform/audit';
import { throttleMfa } from '@/platform/sign-in-throttle';
import { panelT } from '@/platform/auth/panel-dili';
import { getMemberships, getSessionUser, platformAdminMfaRequired, requirePermission } from '@/platform/auth/session';

const codeSchema = (t: T<typeof OTURUM.tr>) =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(/\s+/g, ''))
    .pipe(z.string().regex(/^\d{6}$/, { error: t('iki.kodBicimi') }));

async function session() {
  const s = await getSessionUser();
  if (!s) throw new UnauthenticatedError();
  return s;
}

async function primaryOrgId(): Promise<string | null> {
  const memberships = await getMemberships();
  return memberships[0]?.orgId ?? null;
}

export interface MfaEnrollment {
  factorId: string;
  /** SVG QR kodu (data: adresi) */
  qrCode: string;
  /** Uygulamaya elle girmek için gizli anahtar (yalnızca kullanıcının kendisine gösterilir) */
  secret: string;
}

/** Kurulumu başlatır: yarım kalmış kurulumlar temizlenir, yeni TOTP faktörü oluşturulur. */
export async function startMfaEnrollment(): Promise<ActionResult<MfaEnrollment>> {
  const t = await panelT(OTURUM);
  return runAction(async () => {
    const s = await session();
    if (s.mfa.factorId) throw new ActionError(t('iki.zatenAcik'));
    const { data: list } = await s.supabase.auth.mfa.listFactors();
    for (const f of list?.all ?? []) {
      if (f.factor_type === 'totp' && f.status !== 'verified') await s.supabase.auth.mfa.unenroll({ factorId: f.id });
    }
    const memberships = await getMemberships();
    const { data, error } = await s.supabase.auth.mfa.enroll({
      factorType: 'totp',
      // Doğrulama uygulamasında ve hesapta saklanan ad. i18n-disi: kayıtlı veri
      friendlyName: `Doğrulama uygulaması ${new Date().toISOString().slice(0, 10)}`,
      // i18n-disi: kayıtlı veri
      issuer: memberships[0]?.name ?? 'Emlak Paneli',
    });
    if (error || !data) throw new ActionError(t('iki.baslatilamadi'));
    return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
  });
}

/** Kurulumu, uygulamadaki ilk kodla tamamlar (oturum aal2 olur). */
export async function confirmMfaEnrollment(factorId: string, rawCode: string): Promise<ActionResult<null>> {
  const t = await panelT(OTURUM);
  return runAction(async () => {
    const s = await session();
    const code = codeSchema(t).parse(rawCode);
    const { error } = await s.supabase.auth.mfa.challengeAndVerify({ factorId: z.uuid().parse(factorId), code });
    if (error) throw new ActionError(t('iki.dogrulanamadi'));
    await logSecurityEvent({ orgId: await primaryOrgId(), action: 'user.mfa_enabled', actorId: s.user.id, targetType: 'user', targetId: s.user.id });
    revalidatePath('/admin', 'layout');
    return null;
  }, t('iki.acildi'));
}

/** Girişte istenen doğrulama kodu (aal1 → aal2). */
export async function verifyMfaCode(rawCode: string): Promise<ActionResult<null>> {
  const t = await panelT(OTURUM);
  return runAction(async () => {
    const s = await session();
    if (!s.mfa.factorId) throw new ActionError(t('iki.kuruluDegil'));
    const code = codeSchema(t).parse(rawCode);
    const factorId = s.mfa.factorId;
    const { ipHash } = await getRequestFingerprint();
    // Sınır Supabase Auth'tan ÖNCE denetlenir (kullanıcı + istemci başına)
    const attempt = await throttleMfa(s.user.id, ipHash, async () => {
      const result = await s.supabase.auth.mfa.challengeAndVerify({ factorId, code });
      if (result.error) {
        await logSecurityEvent({
          orgId: await primaryOrgId(),
          action: 'auth.mfa_failed',
          actorId: s.user.id,
          metadata: { reason: result.error.status === 429 ? 'rate_limited' : 'invalid_code' },
          ipHash,
        });
      }
      return result;
    });
    if (attempt.limited) throw new ActionError(t('kodSinir'));
    const { error } = attempt.value;
    if (error) {
      throw new ActionError(error.status === 429 ? t('iki.bekleyin') : t('iki.kodHatali'));
    }
    await logSecurityEvent({ orgId: await primaryOrgId(), action: 'auth.mfa_verified', actorId: s.user.id, ipHash });
    revalidatePath('/admin', 'layout');
    return null;
  });
}

/** Kendi faktörünü kaldırır. Ofis politikası gerektiriyorsa kaldırılamaz. */
export async function removeMyMfa(): Promise<ActionResult<null>> {
  const t = await panelT(OTURUM);
  return runAction(async () => {
    const s = await session();
    if (!s.mfa.factorId) throw new ActionError(t('iki.zatenKapali'));
    if (s.mfa.aal !== 'aal2') throw new ForbiddenError(t('iki.onceKod'));
    const memberships = await getMemberships();
    if (memberships.some((m) => m.requireAdminMfa && (m.role === 'owner' || m.role === 'admin'))) {
      throw new ActionError(t('iki.ofisKurali'));
    }
    if (s.profile.isSuperAdmin && (await platformAdminMfaRequired())) {
      throw new ActionError(t('iki.platformKurali'));
    }
    const { error } = await s.supabase.auth.mfa.unenroll({ factorId: s.mfa.factorId });
    if (error) throw new ActionError(t('iki.kapatilamadi'));
    await logSecurityEvent({ orgId: await primaryOrgId(), action: 'user.mfa_disabled', actorId: s.user.id, targetType: 'user', targetId: s.user.id });
    revalidatePath('/admin', 'layout');
    return null;
  }, t('iki.kapatildi'));
}

/** Ofis politikası: sahip ve yöneticiler için MFA zorunluluğu (yalnızca sahip). */
export async function setRequireAdminMfa(value: boolean): Promise<ActionResult<null>> {
  const t = await panelT(OTURUM);
  return runAction(
    async () => {
      const ctx = await requirePermission('users.manage');
      if (ctx.role !== 'owner') throw new ForbiddenError(t('iki.yalnizSahip'));
      const { error } = await ctx.supabase.rpc('set_require_admin_mfa', { p_org: ctx.org.id, p_value: z.boolean().parse(value) });
      if (error) {
        if (error.message === 'mfa_required') throw new ActionError(t('iki.onceKendiniz'));
        throw new ActionError(t('iki.ayarKaydedilemedi'));
      }
      revalidatePath('/admin', 'layout');
      return null;
    },
    value ? t('iki.zorunlu') : t('iki.zorunluDegil'),
  );
}
