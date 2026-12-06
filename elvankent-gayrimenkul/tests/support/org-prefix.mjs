/**
 * Test kurumları için tekil ilan no öneki (organizations.reference_prefix: ^[A-Z]{2,5}$, UNIQUE).
 *
 * Kök neden (CI #317): testler öneki rastgele 3-4 harften üretiyordu; aynı koşuda ya da yerelde önceki koşulardan kalan
 * bir kurumla çakışınca (23505 organizations_reference_prefix_key) güvenlik testi ürün hatası olmadan kırmızı oluyordu.
 *
 * Çözüm: (1) aday her zaman 5 harftir (ilk harf + 4 harf, harf başına 456.976 aday) ve aynı süreçte bir aday asla ikinci kez
 * üretilmez; (2) freePrefix() adayı kullanmadan önce veritabanında boş olduğunu doğrular, doluysa sıradaki adayı dener.
 * Testler seri çalışır (security: --test-concurrency=1, Playwright: workers 1), bu yüzden kontrol ile ekleme arasında yarış yoktur.
 * Kasıtlı çakışma testleri (ör. 'HCK') bu yardımcıyı kullanmaz.
 */
import { randomBytes } from 'node:crypto';

const A = 65;
const used = new Set();

/** Aynı süreçte tekrar etmeyen 5 harfli aday (ilk harf sabit) */
export function prefixCandidate(first = 'T') {
  if (!/^[A-Z]$/.test(first)) throw new Error(`önek ilk harfi tek büyük harf olmalı: ${first}`);
  for (let i = 0; i < 1000; i++) {
    // 256 % 26 eğikliği yok: 26'nın katı (234) altındaki baytlar kullanılır
    const out = [];
    while (out.length < 4) for (const b of randomBytes(8)) if (b < 234 && out.length < 4) out.push(String.fromCharCode(A + (b % 26)));
    const p = first + out.join('');
    if (!used.has(p)) {
      used.add(p);
      return p;
    }
  }
  throw new Error(`önek adayı üretilemedi: ${first}`);
}

/**
 * Veritabanında boş olduğu doğrulanmış önek. `service` yetkili Supabase istemcisidir (service role).
 * @param {{ from: (t: string) => any }} service
 * @param {string} [first]
 * @returns {Promise<string>}
 */
export async function freePrefix(service, first = 'T') {
  for (let i = 0; i < 50; i++) {
    const p = prefixCandidate(first);
    const { data, error } = await service.from('organizations').select('id').eq('reference_prefix', p).limit(1);
    if (error) throw new Error(`önek kontrolü başarısız: ${error.message}`);
    if (!data || data.length === 0) return p;
  }
  throw new Error(`boş önek bulunamadı (${first}): 50 aday dolu`);
}
