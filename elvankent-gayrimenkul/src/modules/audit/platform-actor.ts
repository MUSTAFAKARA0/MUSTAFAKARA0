/**
 * Platformun ofis üzerinde yaptığı işlem, ofise yöneticinin adıyla değil "KARAYS" adıyla gösterilir. Asıl kural veritabanındadır
 * (bekleyen geçiş IK: supabase/pending/20270619000001_payment_refund.sql, audit_is_platform_action): satırda ad ve kimlik hiç durmaz.
 * Buradaki eşleme o geçiş uygulanana kadar ofis ekranı içindir; üye olmayan yöneticinin öteki işlemlerini yalnız veritabanı ayırabilir.
 */
export const PLATFORM_ACTOR = 'KARAYS';
const PLATFORM_ACTION = /^(subscription|organization|platform|design_family|plan)\./;

export const officeActorLabel = (action: string, label: string | null): string | null => (label && PLATFORM_ACTION.test(action) ? PLATFORM_ACTOR : label);
