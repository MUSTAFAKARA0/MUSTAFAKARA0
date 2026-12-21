import { randomBytes } from 'node:crypto';
import { isProductionDeployment } from '@/platform/tenant/host';

/**
 * IP / oturum özetlerinin tuzu (N-01).
 *
 *  - `IP_HASH_SALT` tanımlıysa her ortamda o kullanılır.
 *  - Geliştirme, test, önizleme ve demo ortamında tanımlı değilse eski sabit yedek sürer (yerel kurulum ayarsız çalışır).
 *  - ÜRETİMDE (`isProductionDeployment`: VERCEL_ENV/SITE_ENV=production ya da etiketsiz NODE_ENV=production) tanımlı
 *    değilse sabit dizeye ASLA düşülmez: süreç (sunucusuz örnek) başına bir kez kriptografik rastgele tuz üretilir,
 *    hiçbir yere yazılmaz, ve bir kez hata loglanır.
 *
 * Neden süreç başına rastgele tuz (ne sabit tuz, ne özelliği kapatmak, ne istek başına tuz):
 *  - Sabit, kaynak kodda açık tuzla IPv4 özetleri (2^32 aday) dakikalar içinde geri çözülür; KVKK takma adı anlamsızlaşır.
 *  - Özelliği kapatmak, IP özetini kullanan girişi, MFA'yı, davet kabulünü ve talep formlarını üretimde tümden durdururdu.
 *  - İstek başına tuz her istekte başka özet üretir; IP başına hız sınırları (giriş, sıfırlama, formlar) hiç tetiklenmez.
 *  - Süreç başına tuz bilinmediği ve saklanmadığı için özetler geri çözülemez; aynı örnekteki istekler aynı özeti alır,
 *    hız sınırı örnek içinde çalışmaya devam eder (örnekler arasında zayıflar: hata logu bunu görünür kılar).
 */
export const DEV_FALLBACK_IP_HASH_SALT = 'eg-default-salt';

type Env = Record<string, string | undefined>;
type Logger = (message: string) => void;

let instanceSalt: string | null = null;
let warned = false;

export function resolveIpHashSalt(env: Env = process.env, log: Logger = (m) => console.error(m)): string {
  const configured = (env.IP_HASH_SALT ?? '').trim();
  if (configured) return configured;
  if (!isProductionDeployment(env)) return DEV_FALLBACK_IP_HASH_SALT;
  instanceSalt ??= randomBytes(32).toString('hex');
  if (!warned) {
    warned = true;
    log('[guvenlik] IP_HASH_SALT üretimde tanımlı değil: IP özetleri için örnek başına rastgele tuz kullanılıyor; hız sınırları örnekler arasında zayıflar. Ortam değişkenini tanımlayın.');
  }
  return instanceSalt;
}

/** Yalnız birim testleri için: örnek tuzunu ve uyarı durumunu sıfırlar */
export function __resetIpHashSaltForTests(): void {
  instanceSalt = null;
  warned = false;
}
