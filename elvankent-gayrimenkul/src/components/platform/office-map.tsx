import Image from 'next/image';
import Link from '@/components/common/intent-link';
import emblem from '@/platform/branding/assets/karays-amblem.webp';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';
import { formatNumber } from '@/lib/format';
import { CUSTOMER_STATUS_META, type CustomerStatusKey } from '@/modules/platform/customer-status';
import type { CustomerRow } from '@/modules/platform/customers';
import { SiteStateBadge, StatusBadge } from '@/components/platform/status-badge';

const MAX_PARCELS = 12;
const LEGEND: CustomerStatusKey[] = ['attention', 'invited', 'setup', 'ready', 'live', 'suspended'];

/**
 * Kadastro haritası: her gerçek müşteri ofisi bir parsel. Durum üst şeritle (renk) VE rozet şekliyle gösterilir (yalnız renk değil).
 * Yalnız gerçek alanlar: ad, kısa ad, müşteri durumu, site durumu ve sürümü, ilan, kurulum adımları, plan, alan adı.
 * Örnek / uydurma değer yok; ofis yoksa gerçek boş metin gösterilir.
 */
export function OfficeMap({ orgs, plans }: { orgs: CustomerRow[]; plans: Map<string, string> }) {
  const sorted = [...orgs].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const shown = sorted.slice(0, MAX_PARCELS);
  const firstId = sorted[0]?.id;
  return (
    <section aria-label="Platform yapısı" className="k-cad" data-count={shown.length}>
      <div className="k-cad__in">
        <div className="k-cad__h">
          <div className="k-cad__t">
            {/* KARAYS amblemi (01_LOGOLAR/karays-amblem.webp) */}
            <Image src={emblem} alt="" width={37} height={40} sizes="37px" className="k-cad__emb" />
            <div>
              <h2>Müşteri ofisleri ({formatNumber(orgs.length)})</h2>
              <p>
                Platform sahibi · {PLATFORM_BRAND.name} {PLATFORM_BRAND.product}. Her müşteri ofisi kendi sitesiyle ayrı bir parsel; üst şerit rengi ve rozet şekli durumu gösterir.
              </p>
            </div>
          </div>
          <ul className="k-legend" aria-label="Durum göstergesi">
            {LEGEND.map((k) => (
              <li key={k}>
                <StatusBadge status={k} label={CUSTOMER_STATUS_META[k].label} />
              </li>
            ))}
          </ul>
        </div>
        {orgs.length === 0 ? (
          <p className="k-cad__empty">Henüz kayıt yok.</p>
        ) : (
          <ul className="k-cad__map">
            {shown.map((o, i) => (
              <li key={o.id} className="k-parcel" data-k={o.customer.key} style={{ ['--i' as string]: i }}>
                <Link href={`/platform/siteler/${o.id}`} className="k-parcel__a">
                  <span className="k-parcel__in">
                    <span className="k-parcel__top">
                      <span className="k-mono">{o.slug}</span>
                      <StatusBadge status={o.customer.key} label={o.customer.label} />
                    </span>
                    <span className="k-parcel__name">
                      {o.name}
                      {o.id === firstId && <span className="k-parcel__first"> · ilk müşteri</span>}
                    </span>
                    {o.customer.issues[0] && <span className="k-parcel__issue">{o.customer.issues[0]}</span>}
                    <dl>
                      <div>
                        <dt>Site</dt>
                        <dd>
                          {/* Üstteki müşteri durumu zaten "Yayında" ise aynı rozet ikinci kez çizilmez */}
                          {o.customer.key === 'live' && o.siteStatus === 'active' ? <span data-site="active">Ziyaretçiye açık</span> : <SiteStateBadge state={o.siteStatus} />}
                          <span className="k-dim"> {o.publishedVersion > 0 ? `v${o.publishedVersion}` : 'yayınlanmadı'}</span>
                        </dd>
                      </div>
                      <div>
                        <dt>İlan (yayında)</dt>
                        <dd className="k-num">
                          {formatNumber(Number(o.property_count))} <span className="k-dim">({formatNumber(Number(o.published_count))})</span>
                        </dd>
                      </div>
                      <div>
                        <dt>Plan</dt>
                        <dd>{o.plan_id ? (plans.get(o.plan_id) ?? o.plan_id) : '—'}</dd>
                      </div>
                      <div>
                        <dt>Alan adı</dt>
                        <dd className="k-trunc">{o.primary_domain ?? (o.domainsWaiting > 0 ? `${o.domainsWaiting} alan adı bekliyor` : 'özel alan adı yok')}</dd>
                      </div>
                      <div>
                        <dt>Kurulum</dt>
                        <dd className="k-num">
                          {o.progress.done}/{o.progress.total}
                        </dd>
                      </div>
                    </dl>
                    <span className="k-bar" aria-hidden>
                      <i style={{ width: `${o.progress.percent}%` }} />
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {orgs.length > shown.length && (
          <p className="k-cad__more">
            <Link href="/platform/organizasyonlar" className="k-lnk">
              Tüm organizasyonlar ({formatNumber(orgs.length)}) →
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}
