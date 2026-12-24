// '#i18n/…' (package.json › imports): bu dosya takma ad çözücüsü olmadan, düz Node ile de yüklenir (tests/security)
import { etiketHaritasi } from '#i18n/cekirdek';
import { ROLLER } from '#i18n/tr/panel/roller';
import { YETKILER } from '#i18n/tr/panel/yetkiler';
import type { Enums } from '@/types/supabase';

/**
 * Merkezi yetki listesi. Veritabanındaki role_permissions tablosunun birebir
 * aynısıdır.
 * Güvenlik kararı VERİTABANINDA (RLS) verilir; bu dosya arayüzde hangi
 * menü/butonların gösterileceğini belirlemek ve sunucu tarafında erken
 * reddetmek içindir.
 */
export const PERMISSIONS = [
  'properties.read',
  'properties.create',
  'properties.update',
  'properties.publish',
  'properties.delete',
  'media.manage',
  'leads.read',
  'leads.create',
  'leads.update',
  'leads.delete',
  'appointments.read',
  'appointments.manage',
  'collections.manage',
  'content.manage',
  'seo.manage',
  'settings.manage',
  'users.manage',
  'analytics.read',
  'audit.read',
  'data.export',
  'billing.manage',
] as const;

export type Permission = (typeof PERMISSIONS)[number];
export type OrgRole = Enums<'org_role'>;

const ALL: readonly Permission[] = PERMISSIONS;

export const ROLE_PERMISSIONS: Record<OrgRole, readonly Permission[]> = {
  owner: ALL,
  admin: ALL.filter((p) => p !== 'billing.manage'),
  agent: [
    'properties.read',
    'properties.create',
    'properties.update',
    'properties.publish',
    'media.manage',
    'leads.read',
    'leads.create',
    'leads.update',
    'appointments.read',
    'appointments.manage',
    'collections.manage',
    'analytics.read',
  ],
  editor: ['properties.read', 'properties.create', 'properties.update', 'media.manage', 'content.manage', 'seo.manage'],
  viewer: ['properties.read', 'leads.read', 'appointments.read', 'analytics.read'],
};

export const ROLES: readonly OrgRole[] = ['owner', 'admin', 'agent', 'editor', 'viewer'];

/* Etiketler sözlükten gelir (i18n/tr/panel/roller.ts, yetkiler.ts); buradakiler Türkçesidir. Başka dil: etiketHaritasi(ROLLER, 'rol', t). */
export const ROLE_LABELS: Record<OrgRole, string> = /* @__PURE__ */ etiketHaritasi(ROLLER, 'rol');

export const ROLE_DESCRIPTIONS: Record<OrgRole, string> = /* @__PURE__ */ etiketHaritasi(ROLLER, 'rolAciklama');

export const PERMISSION_LABELS: Record<Permission, string> = /* @__PURE__ */ etiketHaritasi(YETKILER, 'yetki');

export function roleHasPermission(role: OrgRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/** Bir kullanıcının atayabileceği roller (sahip rolünü yalnızca sahip atar). */
export function assignableRoles(actorRole: OrgRole): OrgRole[] {
  return actorRole === 'owner' ? [...ROLES] : ROLES.filter((r) => r !== 'owner');
}
