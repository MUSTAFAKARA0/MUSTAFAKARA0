import { getT } from '#i18n';
import { ScrollFocus } from '@/components/karay/scroll-focus';
import { planComparison, planNames, type PlanRow } from '@/components/karay/plans';
import { etiketHaritasi } from '@/i18n/cekirdek';
import { KARAY_PAKET } from '@/i18n/tr/karay/paket';
import { OZELLIKLER } from '@/i18n/tr/panel/ozellikler';
import { PLAN_IDS, type PlanId } from '@/platform/features/catalog';

/**
 * Paketler: üç paket kartı (her paketin bir öncekine EKLEDİKLERİ) + tam karşılaştırma tablosu. Satırlar, hücreler ve paket adları
 * yalnız plans.ts → src/platform/features/catalog.ts (PLAN_FEATURE_MATRIX) üzerinden türer; burada elle yazılmış paket hücresi,
 * özellik etiketi ya da fiyat rakamı yoktur (tests/unit/karay-plans.test.mjs KP-06). Fiyat tanımlı değildir: teklifle verilir.
 * Hücrelerde renk tek başına anlam taşımaz: işaret + ekran okuyucu metni ("var" / "yok").
 */
const firstPlan = (r: PlanRow): PlanId | undefined => PLAN_IDS.find((p) => r.plans[p]);

/** Karşılaştırma satırları, özellik adları sayfanın dilinde */
const satirlar = () => planComparison(undefined, etiketHaritasi(OZELLIKLER, 'ozellik', getT(OZELLIKLER)));

function Mark({ on }: { on: boolean }) {
  const t = getT(KARAY_PAKET);
  return on ? (
    <span className="ky-pt__yes">
      <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d="M3.5 8.5l3 3 6-7" />
      </svg>
      <span className="sr-only">{t('var')}</span>
    </span>
  ) : (
    <span className="ky-pt__no">
      <span aria-hidden="true">–</span>
      <span className="sr-only">{t('yok')}</span>
    </span>
  );
}

export function PlanCards() {
  const t = getT(KARAY_PAKET);
  const PLAN_NAMES = planNames(t);
  const rows = satirlar();
  return (
    <ul className="ky-plans" aria-label={t('paketler')}>
      {PLAN_IDS.map((plan, i) => {
        const added = rows.filter((r) => firstPlan(r) === plan);
        const prev = i > 0 ? PLAN_NAMES[PLAN_IDS[i - 1]] : null;
        return (
          <li key={plan} className="ky-plan" data-plan={plan}>
            <h3>{PLAN_NAMES[plan]}</h3>
            <p className="ky-plan__base">{prev ? t('oncekininUstune', { paket: prev }) : t('herPakette')}</p>
            <ul className="ky-plan__list">
              {added.map((r) => (
                <li key={r.key}>{r.label}</li>
              ))}
            </ul>
          </li>
        );
      })}
    </ul>
  );
}

export function PlanTable() {
  const t = getT(KARAY_PAKET);
  const PLAN_NAMES = planNames(t);
  const rows = satirlar();
  return (
    <div className="ky-pt" role="region" aria-label={t('tabloAdi')}>
      <ScrollFocus />
      <table>
        <caption className="sr-only">{t('tabloAciklamasi')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('ozellik')}</th>
            {PLAN_IDS.map((p) => (
              <th key={p} scope="col">
                {PLAN_NAMES[p]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">{r.label}</th>
              {PLAN_IDS.map((p) => (
                <td key={p}>
                  <Mark on={r.plans[p]} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
