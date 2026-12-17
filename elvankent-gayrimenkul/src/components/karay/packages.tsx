import { FEATURE_ENFORCEMENT, FEATURE_LABELS, PLAN_FEATURE_MATRIX, PLAN_IDS, type FeatureKey, type PlanId } from '@/platform/features/catalog';

/*
 * Paketler (APEX, 2027): Başlangıç, Profesyonel, Kurumsal — haklar YALNIZCA paket kataloğundan (src/platform/features/catalog.ts,
 * veritabanı tohumuyla aynı) türetilir. Henüz modülü olmayan (module_pending) ve işaret (marker) anahtarlar gösterilmez: pakette
 * olmayan ya da üründe henüz olmayan bir özellik varmış gibi görünmez. Fiyat katalogda tanımlı olmadığından fiyat yazılmaz;
 * her kart demo talebine götürür.
 */

const PLAN_META: Record<PlanId, { name: string; text: string; featured?: boolean }> = {
  baslangic: { name: 'Başlangıç', text: 'Web sitesi, ilan, müşteri ve talep yönetimiyle dijital ofisinizi kurun.' },
  profesyonel: { name: 'Profesyonel', text: 'Satış sürecini yönetin: kanban, görevler, eşleştirme ve dönüşüm analizi.', featured: true },
  kurumsal: { name: 'Kurumsal', text: 'Ekipli ofisler için danışman performansı ve ofis raporlaması.' },
};

/** Gösterilen özellikler: üründe çalışan anahtarlar, katalog sırasıyla */
const SHOWN = (Object.keys(FEATURE_ENFORCEMENT) as FeatureKey[]).filter((k) => FEATURE_ENFORCEMENT[k] !== 'module_pending' && FEATURE_ENFORCEMENT[k] !== 'marker');
const has = (plan: PlanId, key: FeatureKey) => PLAN_FEATURE_MATRIX[plan].includes(key);

/** Bir paketin bir öncekine göre eklediği özellikler (ilk pakette hepsi) */
function added(plan: PlanId): FeatureKey[] {
  const i = PLAN_IDS.indexOf(plan);
  return SHOWN.filter((k) => has(plan, k) && (i === 0 || !has(PLAN_IDS[i - 1], k)));
}

function Check({ on }: { on: boolean }) {
  return on ? (
    <svg className="ky-chk" viewBox="0 0 20 20" role="img" aria-label="Var" focusable="false">
      <path d="M5 10.5l3.2 3L15 6.5" />
    </svg>
  ) : (
    <span className="ky-chk ky-chk--no" role="img" aria-label="Yok">
      —
    </span>
  );
}

export function Packages() {
  return (
    <>
      <ol className="ky-plans">
        {PLAN_IDS.map((id, i) => {
          const meta = PLAN_META[id];
          return (
            <li key={id} className="ky-plan" data-featured={meta.featured ? '' : undefined}>
              {meta.featured && <span className="ky-plan__tag">Satış süreci için</span>}
              <h3>{meta.name}</h3>
              <p className="ky-plan__txt">{meta.text}</p>
              <p className="ky-plan__price">Fiyat için demo talep edin</p>
              <a className={`ky-btn ${meta.featured ? 'ky-btn--pri' : 'ky-btn--sec'} ky-plan__cta`} href="/karay#demo">
                Demo talep et
              </a>
              <p className="ky-plan__inc">{i === 0 ? 'Pakette neler var' : `${PLAN_META[PLAN_IDS[i - 1]].name} paketindeki her şey, artı`}</p>
              <ul className="ky-plan__list">
                {added(id).map((k) => (
                  <li key={k}>{FEATURE_LABELS[k]}</li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
      <details className="ky-compare">
        <summary>Bütün özellikleri karşılaştırın</summary>
        <div className="ky-compare__scroll">
          <table>
            <caption className="sr-only">Paket karşılaştırması</caption>
            <thead>
              <tr>
                <th scope="col">Özellik</th>
                {PLAN_IDS.map((id) => (
                  <th key={id} scope="col">
                    {PLAN_META[id].name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SHOWN.map((k) => (
                <tr key={k}>
                  <th scope="row">{FEATURE_LABELS[k]}</th>
                  {PLAN_IDS.map((id) => (
                    <td key={id}>
                      <Check on={has(id, k)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}
