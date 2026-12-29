/**
 * P2-F: CI'da E2E iki dengeli parçada koşar (elvankent-ci.yml, database işi, matris part 1/2; E2E_PART ortam değişkeni).
 * Parça 2 = aşağıdaki ağır dosyalar; parça 1 = geri kalan her şey + birim ve güvenlik testleri. 25.12.2026: parça 1 55 dk
 * sınırına dayandığı, parça 2 ise 17–25 dk sürdüğü için erken yazma ve ekran testleri (~10 dk) parça 2'ye alındı.
 * 29.12.2026: parça 1 yavaş makinede yine sınırda kesildiği için abonelik sayfaları (billing-pages, ~8,5 dk) da parça 2'ye alındı. Yeni bir spec dosyası listeye eklenmedikçe parça 1'e düşer: hiçbir dosya iki parçanın dışında kalmaz.
 * E2E_PART tanımsızsa (yerel çalıştırma) bütün testler koşar.
 */
export const PART2_FILES = [
  'karay-site',
  'site-factory-responsive',
  'acceptance',
  'site-factory',
  'site-builder',
  'design-families',
  'karay-branding',
  'pilot-onboarding',
  'pilot-journey',
  'early-input',
  'ekranlar',
  'billing-pages',
];

const alt = PART2_FILES.map((f) => f.replace(/[-.]/g, (c) => `\\${c}`)).join('|');
/** Parça 2 dosyalarıyla eşleşir */
export const PART2_RE = new RegExp(`[\\\\/](?:${alt})\\.spec\\.ts$`);
/** Parça 2 dışındaki her spec dosyasıyla eşleşir */
export const NOT_PART2_RE = new RegExp(`^(?!.*[\\\\/](?:${alt})\\.spec\\.ts$).*\\.spec\\.ts$`);

/** E2E_PART'a göre bir projenin testIgnore listesine eklenecek desen (parça yoksa hiçbiri) */
export function partIgnore(part = process.env.E2E_PART) {
  if (part === '1') return [PART2_RE];
  if (part === '2') return [NOT_PART2_RE];
  if (part === undefined || part === '') return [];
  throw new Error(`E2E_PART yalnız 1 ya da 2 olabilir (verilen: ${part})`);
}
