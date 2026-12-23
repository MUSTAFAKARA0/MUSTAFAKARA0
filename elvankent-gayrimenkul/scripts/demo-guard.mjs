import { createHash } from 'node:crypto';

/** Supabase CLI'nin herkesçe bilinen yerel gizli anahtarının (yeni tür, sb_secret_…) SHA-256 özeti; her kurulumda aynıdır */
const LOCAL_CLI_SHA256 = 'c85debb55f2f204d868cc1552c42faa143b4c675f61363ab040dd50b5b5304cd';

/**
 * Demo ofisi betiğinin durdurma koruması (saf; tests/unit/demo-vitrin-guard.test.mjs). Hiçbir koşul veritabanındaki bir işarete
 * bakmaz: `elvankent_demo` işareti canlıda da bulunabilir. Kurulum yalnız HEPSİ sağlanırsa başlar:
 *   1) NEXT_PUBLIC_SUPABASE_URL yerel (127.0.0.1 / localhost, http)
 *   2) SUPABASE_SERVICE_ROLE_KEY, Supabase CLI'nin herkesçe bilinen YEREL anahtarı: eski türde JWT issuer "supabase-demo",
 *      yeni türde değerin kendisi (özeti sabit; "sb_secret_" öneki TEK BAŞINA yetmez). Barındırılan projeler bu
 *      anahtarları kabul etmez: yerel bir porta canlı veritabanı tünellenmiş olsa bile yazılamaz
 *   3) Üretim ortamı değil (VERCEL, SITE_ENV=production, NODE_ENV=production)
 * Sorun yoksa null, varsa nedeni döner. İkinci parametre yalnız birim testi içindir (gerçek anahtar değeri depoya yazılmaz).
 */
export function demoRefusal(env, localKeySha256 = LOCAL_CLI_SHA256) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const key = env.SUPABASE_SERVICE_ROLE_KEY ?? '';
  if (!url || !key) return 'NEXT_PUBLIC_SUPABASE_URL ve SUPABASE_SERVICE_ROLE_KEY gerekli (yerel .env.local)';
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?\/?$/.test(url)) return 'yalnız yerel Supabase ile çalışır (127.0.0.1 / localhost)';
  if (env.VERCEL || env.SITE_ENV === 'production' || env.NODE_ENV === 'production') return 'üretim ortamında çalışmaz';
  const notLocal = 'anahtar Supabase CLI yerel anahtarı değil (supabase status -o env çıktısındaki SERVICE_ROLE_KEY ya da SECRET_KEY)';
  if (key.startsWith('sb_')) return createHash('sha256').update(key).digest('hex') === localKeySha256 ? null : notLocal;
  let issuer = null;
  try {
    issuer = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString('utf8')).iss;
  } catch {
    // JWT değil: yerel anahtar sayılmaz
  }
  if (issuer !== 'supabase-demo') return notLocal;
  return null;
}
