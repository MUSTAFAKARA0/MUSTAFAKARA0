import { PLAN_NAMES, planComparison } from '@/components/karay/plans';
import { PLAN_IDS } from '@/platform/features/catalog';

/**
 * Paket karşılaştırması (Başlangıç / Profesyonel / Kurumsal). Satırlar ve hücreler plans.ts › planComparison() ile
 * src/platform/features/catalog.ts'ten türer; burada hiçbir hak elle yazılmaz (tests/unit/karay-plans.test.mjs).
 * Fiyat ve kota gösterilmez: fiyat tanımlı değil, sınırlar teklifle belirlenir.
 */
export function PlanTable() {
  const rows = planComparison();
  return (
    <div className="ky-plans ky-pc">
      <div className="ky-pc__in">
        <table className="ky-plans__t">
          <caption className="sr-only">Paketlere göre özellikler</caption>
          <thead>
            <tr>
              <th scope="col">Özellik</th>
              {PLAN_IDS.map((p) => (
                <th scope="col" key={p}>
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
                  <td key={p} data-on={r.plans[p] ? '' : undefined}>
                    {r.plans[p] ? <span aria-hidden="true" className="ky-plans__yes" /> : <span aria-hidden="true">–</span>}
                    <span className="sr-only">{r.plans[p] ? 'Var' : 'Yok'}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
