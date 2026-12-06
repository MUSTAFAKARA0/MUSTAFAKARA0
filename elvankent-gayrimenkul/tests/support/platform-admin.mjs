/**
 * P1-A: platform yöneticisi (süper admin) yetkisi yalnız iki adımlı doğrulanmış (aal2) oturumda geçerlidir
 * (supabase/pending/20261206000001_platform_admin_mfa.sql). Testlerdeki süper admin istemcileri gerçek kullanıcı gibi
 * TOTP faktörü kurar ve kodla oturumu aal2'ye yükseltir; kural testlerde gevşetilmez.
 */
import { freshTotp } from '../security/totp.mjs';

/**
 * İstemcinin kullanıcısına TOTP faktörü kurar ve oturumu aal2 yapar. Hata yutulmaz.
 * @param {import('@supabase/supabase-js').SupabaseClient} client oturum açmış kullanıcı istemcisi
 * @param {string} label faktör adı (testler arası tekil)
 * @returns {Promise<{ factorId: string, secret: string, lastCounter: number }>}
 */
export async function elevateToAal2(client, label) {
  const enroll = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: `platform-${label}-${Date.now()}` });
  if (enroll.error) throw new Error(`MFA kurulumu başarısız (${label}): ${enroll.error.message}`);
  const { code, counter } = await freshTotp(enroll.data.totp.secret);
  const verify = await client.auth.mfa.challengeAndVerify({ factorId: enroll.data.id, code });
  if (verify.error) throw new Error(`MFA doğrulaması başarısız (${label}): ${verify.error.message}`);
  const aal = await client.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal.data?.currentLevel !== 'aal2') throw new Error(`oturum aal2 olmadı (${label})`);
  return { factorId: enroll.data.id, secret: enroll.data.totp.secret, lastCounter: counter };
}
