import { GitCompareArrows } from 'lucide-react';
import { Panel } from '@/components/panel/ui';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Field, Select } from '@/components/ui/form-controls';
import { formatDate } from '@/lib/format';
import type { SessionUser } from '@/platform/auth/session';
import type { OrgSettings } from '@/platform/tenant/tenant';
import { compareSiteVersions, parseVersionRef, type VersionRef } from '@/site-editor/compare';
import type { Change, ChangeKind, SiteDiff } from '@/site-editor/revision-diff';

const PANEL_ID = 'surum-karsilastirma';

const KINDS: Record<ChangeKind, { label: string; tone: 'success' | 'danger' | 'info' | 'warning' }> = {
  added: { label: 'Eklendi', tone: 'success' },
  removed: { label: 'Silindi', tone: 'danger' },
  moved: { label: 'Taşındı', tone: 'info' },
  changed: { label: 'Değişti', tone: 'warning' },
};

/** Sürüm satırındaki "Farkı gör": bir önceki sürümle karşılaştırma */
export function previousCompareHref(base: string, version: number): string {
  return `${base}?onceki=${version - 1}&sonraki=${version}#${PANEL_ID}`;
}

/**
 * İki sürüm (ya da taslak ile yayındaki) arasındaki farklar (KARAYS Site Kontrol Merkezi ve ofis /admin/site ortak).
 * Sunucu bileşenidir; seçim adreste durur, fark yalnız seçim yapılınca okunur. Hiçbir şey yazmaz.
 */
export async function RevisionCompare({
  db,
  orgId,
  settings,
  rows,
  currentVersion,
  hasUnpublishedChanges,
  base,
  query,
}: {
  db: SessionUser['supabase'];
  orgId: string;
  settings: OrgSettings;
  rows: { version: number; note: string | null; created_at: string }[];
  currentVersion: number;
  hasUnpublishedChanges: boolean;
  base: string;
  query: Record<string, string | string[] | undefined>;
}) {
  const param = (key: string) => (typeof query[key] === 'string' ? query[key] : undefined);
  const asked = query.onceki !== undefined || query.sonraki !== undefined;
  const before = parseVersionRef(param('onceki'), currentVersion);
  const after = parseVersionRef(param('sonraki'), currentVersion);
  const diff = asked && before !== null && after !== null && before !== after ? await compareSiteVersions(db, orgId, settings, before, after) : null;

  const earlier = rows.filter((r) => r.version !== currentVersion);
  const liveLabel = currentVersion > 0 ? `Yayındaki site (Sürüm ${currentVersion})` : 'Yayındaki site';
  const name = (ref: VersionRef) => (ref === 'taslak' ? 'Taslak' : ref === 'yayin' ? liveLabel : `Sürüm ${ref}`);
  // Öneri: bekleyen değişiklik varsa yayındaki → taslak, yoksa bir önceki sürüm → yayındaki
  const suggested: [VersionRef, VersionRef] = hasUnpublishedChanges || earlier.length === 0 ? ['yayin', 'taslak'] : [earlier[0].version, 'yayin'];
  const selected: [VersionRef, VersionRef] = [before ?? suggested[0], after ?? suggested[1]];
  const options = (current: VersionRef) => (
    <>
      <option value="taslak">{hasUnpublishedChanges ? 'Taslak (yayınlanmamış değişiklikler)' : 'Taslak (yayındakiyle aynı)'}</option>
      <option value="yayin">{liveLabel}</option>
      {earlier.map((r) => (
        <option key={r.version} value={r.version}>
          {`Sürüm ${r.version} · ${formatDate(r.created_at)}${r.note ? ` · ${r.note.length > 40 ? `${Array.from(r.note).slice(0, 40).join('')}…` : r.note}` : ''}`}
        </option>
      ))}
      {typeof current === 'number' && !earlier.some((r) => r.version === current) && <option value={current}>{`Sürüm ${current}`}</option>}
    </>
  );

  return (
    <Panel id={PANEL_ID} title="Sürümleri karşılaştır" description="İki sürüm arasında hangi sayfada, hangi bölümde neyin değiştiğini gösterir. Yalnız bilgi verir; siteyi değiştirmez.">
      {/* key: adres değişince (Farkı gör) seçim kutuları da yeni seçimi gösterir */}
      <form key={selected.join('-')} method="get" action={`${base}#${PANEL_ID}`} aria-label="Sürüm karşılaştırma" className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
        <Field label="Eski" htmlFor="surum-onceki">
          <Select id="surum-onceki" name="onceki" defaultValue={String(selected[0])}>
            {options(selected[0])}
          </Select>
        </Field>
        <Field label="Yeni" htmlFor="surum-sonraki">
          <Select id="surum-sonraki" name="sonraki" defaultValue={String(selected[1])}>
            {options(selected[1])}
          </Select>
        </Field>
        <Button type="submit" variant="outline">
          <GitCompareArrows /> Farkı göster
        </Button>
      </form>
      {asked && (
        <div className="mt-6 border-t border-border pt-5" data-testid="surum-farki">
          {before !== null && before === after ? (
            <Message>Aynı sürümü seçtiniz. Karşılaştırmak için iki farklı sürüm seçin.</Message>
          ) : before === null || after === null || !diff ? (
            <Message>Seçilen sürüm bulunamadı. Listeden iki sürüm seçin.</Message>
          ) : (
            <Result diff={diff} title={`${name(before)} → ${name(after)}`} />
          )}
        </div>
      )}
    </Panel>
  );
}

function Message({ children }: { children: React.ReactNode }) {
  return <p className="text-[14px] text-muted-foreground">{children}</p>;
}

function Result({ diff, title }: { diff: SiteDiff; title: string }) {
  return (
    <>
      <h3 className="text-[15px] font-bold break-words">{title}</h3>
      <p className="mt-0.5 text-[13px] text-muted-foreground">
        {diff.total === 0 ? 'Bu iki sürüm arasında fark yok.' : `${diff.total} değişiklik`}
      </p>
      {!diff.brandCompared && (
        <p className="mt-2 text-[13px] text-muted-foreground">Seçilen sürümlerden birinde firma ve iletişim bilgileri saklanmamış; bu bilgiler karşılaştırılmadı.</p>
      )}
      <div className="mt-5 space-y-7">
        {diff.pages.map((page) => (
          <section key={page.name} aria-label={page.name}>
            <h4 className="text-[14.5px] font-bold">{page.name}</h4>
            <div className="mt-3 space-y-5">
              {page.sections.map((section) => (
                <div key={section.name}>
                  <h5 className="text-[13px] font-semibold break-words text-muted-foreground">{section.name}</h5>
                  <ul className="mt-1.5 divide-y divide-border rounded-xl border border-border">
                    {section.changes.map((change, i) => (
                      <ChangeRow key={i} change={change} />
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
      <p className="mt-6 text-[12.5px] text-muted-foreground">Uzun metinlerde değişen her yer gösterilir; değişmeyen kısım “…” ile kısaltılır. Eklenen ya da silinen uzun metnin yalnız başı yazılır. İlanlar, blog yazıları ve sayfa metinleri site sürümüne dahil değildir.</p>
    </>
  );
}

function ChangeRow({ change }: { change: Change }) {
  const kind = KINDS[change.kind];
  return (
    <li className="px-3.5 py-3 text-[13.5px]">
      <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <Badge variant={kind.tone}>{kind.label}</Badge>
        <span className="min-w-0 font-semibold break-words">{change.what}</span>
      </p>
      {(change.before !== undefined || change.after !== undefined) && (
        <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
          {change.before !== undefined && <Value name="Eski" value={change.before} />}
          {change.after !== undefined && <Value name="Yeni" value={change.after} />}
        </dl>
      )}
      {change.note && <p className="mt-1.5 text-[13px] text-muted-foreground">{change.note}</p>}
    </li>
  );
}

/** Değer her zaman düz metindir; renk kodunun yanında rengin kendisi de görünür */
function Value({ name, value }: { name: string; value: string }) {
  return (
    <>
      <dt className="text-muted-foreground">{name}</dt>
      <dd className="min-w-0 [overflow-wrap:anywhere] whitespace-pre-line">
        {/^#[0-9a-f]{6}$/i.test(value) && <span aria-hidden className="mr-1.5 inline-block size-3.5 rounded border border-border align-[-2px]" style={{ backgroundColor: value }} />}
        {value}
      </dd>
    </>
  );
}
