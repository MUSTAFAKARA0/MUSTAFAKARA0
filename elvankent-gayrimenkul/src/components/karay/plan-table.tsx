import { ScrollFocus } from '@/components/karay/scroll-focus';
import { PLAN_NAMES, planComparison, type PlanRow } from '@/components/karay/plans';
import { Soon } from '@/components/karay/soon';
import { KARAY_LEADS_OPEN } from '@/modules/karay/availability';
import { PLAN_IDS, type PlanId } from '@/platform/features/catalog';

/**
 * Paketler: üç paket kartı (her paketin bir öncekine EKLEDİKLERİ) + tam karşılaştırma tablosu. Satırlar, hücreler ve paket adları
 * yalnız plans.ts → src/platform/features/catalog.ts (PLAN_FEATURE_MATRIX) üzerinden türer; burada elle yazılmış paket hücresi,
 * özellik etiketi ya da fiyat rakamı yoktur (tests/unit/karay-plans.test.mjs KP-06). Fiyat tanımlı değildir: teklifle verilir.
 * Hücrelerde renk tek başına anlam taşımaz: işaret + ekran okuyucu metni ("var" / "yok").
 */
const firstPlan = (r: PlanRow): PlanId | undefined => PLAN_IDS.find((p) => r.plans[p]);

function Mark({ on }: { on: boolean }) {
  return on ? (
    <span className="ky-pt__yes">
      <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <path d="M3.5 8.5l3 3 6-7" />
      </svg>
      <span className="sr-only">var</span>
    </span>
  ) : (
    <span className="ky-pt__no">
      <span aria-hidden="true">–</span>
      <span className="sr-only">yok</span>
    </span>
  );
}

export function PlanCards() {
  const rows = planComparison();
  return (
    <ul className="ky-plans" aria-label="Paketler">
      {PLAN_IDS.map((plan, i) => {
        const added = rows.filter((r) => firstPlan(r) === plan);
        const prev = i > 0 ? PLAN_NAMES[PLAN_IDS[i - 1]] : null;
        return (
          <li key={plan} className="ky-plan" data-plan={plan}>
            <div className="ky-plan__top">
              <h3>{PLAN_NAMES[plan]}</h3>
              {!KARAY_LEADS_OPEN && <Soon what={`${PLAN_NAMES[plan]} paketi`} />}
            </div>
            <p className="ky-plan__base">{prev ? `${prev} paketindeki her şey, ayrıca:` : 'Her pakette olanlar:'}</p>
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
  const rows = planComparison();
  return (
    <div className="ky-pt" role="region" aria-label="Paket karşılaştırma tablosu">
      <ScrollFocus />
      <table>
        <caption className="sr-only">Hangi özellik hangi pakette</caption>
        <thead>
          <tr>
            <th scope="col">Özellik</th>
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
