/**
 * CI'da E2E üç dengeli parçada koşar (elvankent-ci.yml, database işi, matris part 1/2/3; E2E_PART ortam değişkeni).
 * Parça 1 = birim ve güvenlik testleri + aşağıda adı geçmeyen her spec; parça 2 = geri yükleme / denetim provaları + 2. liste;
 * parça 3 = 3. liste. Dağılım 28.12.2026 CI koşusunun dosya süreleriyle yapıldı (parça başına yaklaşık 30 dk).
 * Yeni bir spec dosyası listelere eklenmedikçe parça 1'e düşer: hiçbir dosya parçaların dışında kalmaz.
 * E2E_PART tanımsızsa (yerel çalıştırma) bütün testler koşar.
 */
export const PART2_FILES = ['early-input', 'ekranlar', 'design-families', 'karay-site', 'site-factory-responsive', 'ekran-okuyucu'];

export const PART3_FILES = [
  'billing-pages',
  'member-reset',
  'turkiye-konum',
  'listing-details',
  'acceptance',
  'design-catalog-new',
  'hareket',
  'site-only',
  'site-factory',
  'admin',
  'owner-separation',
  'pilot-onboarding',
  'pilot-journey',
  'site-builder',
  'karay-branding',
  'responsive',
  'pattern-bundle',
];

const alt = (files) => files.map((f) => f.replace(/[-.]/g, (c) => `\\${c}`)).join('|');
/** Listedeki dosyalarla eşleşir */
const only = (files) => new RegExp(`[\\\\/](?:${alt(files)})\\.spec\\.ts$`);
/** Liste dışındaki her spec dosyasıyla eşleşir */
const except = (files) => new RegExp(`^(?!.*[\\\\/](?:${alt(files)})\\.spec\\.ts$).*\\.spec\\.ts$`);

/** E2E_PART'a göre bir projenin testIgnore listesine eklenecek desen (parça yoksa hiçbiri) */
export function partIgnore(part = process.env.E2E_PART) {
  if (part === '1') return [only([...PART2_FILES, ...PART3_FILES])];
  if (part === '2') return [except(PART2_FILES)];
  if (part === '3') return [except(PART3_FILES)];
  if (part === undefined || part === '') return [];
  throw new Error(`E2E_PART yalnız 1, 2 ya da 3 olabilir (verilen: ${part})`);
}
