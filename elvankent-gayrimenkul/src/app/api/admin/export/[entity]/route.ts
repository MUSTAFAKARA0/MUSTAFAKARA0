import { afterRow, exportFile, loadExportRows, type ExportRow } from '@/modules/export/rows';
import { etiketHaritasi, type T } from '@/i18n/cekirdek';
import { DISA_AKTARMA } from '@/i18n/tr/panel/disa-aktarma';
import { CRM } from '@/i18n/tr/taksonomi/crm';
import { ILAN } from '@/i18n/tr/taksonomi/ilan';
import { KATALOG } from '@/i18n/tr/taksonomi/katalog';
import { propertyTypeName } from '@/modules/properties/taxonomy-labels';
import { logSecurityEvent } from '@/platform/audit';
import { panelCevirici } from '@/platform/auth/panel-dili';
import { getOrgContext, type OrgContext } from '@/platform/auth/session';
import type { Permission } from '@/platform/auth/permissions';
import { getRequestFingerprint } from '@/lib/request';
import { one } from '@/lib/utils';

export const runtime = 'nodejs';
export const maxDuration = 60;

type Entity = 'ilanlar' | 'musteriler' | 'talepler';
type Cevir = Awaited<ReturnType<typeof panelCevirici>>;
type Column = { key: string; label: string };
type Named = { name: string } | { name: string }[] | null;

const ENTITY_PERMISSION: Record<Entity, Permission> = {
  ilanlar: 'properties.read',
  musteriler: 'leads.read',
  talepler: 'leads.read',
};

const columns = (t: T<typeof DISA_AKTARMA.tr>): Record<Entity, Column[]> => ({
  ilanlar: [
    { key: 'reference_no', label: t('ilanNo') },
    { key: 'title', label: t('baslik') },
    { key: 'status', label: t('durum') },
    { key: 'listing_type', label: t('ilanTuru') },
    { key: 'category', label: t('kategori') },
    { key: 'property_type', label: t('emlakTipi') },
    { key: 'price', label: t('fiyat') },
    { key: 'currency', label: t('paraBirimi') },
    { key: 'city', label: t('il') },
    { key: 'district', label: t('ilce') },
    { key: 'neighborhood', label: t('mahalle') },
    { key: 'gross_m2', label: t('brut') },
    { key: 'net_m2', label: t('net') },
    { key: 'rooms_label', label: t('oda') },
    { key: 'building_age', label: t('binaYasi') },
    { key: 'floor', label: t('kat') },
    { key: 'is_demo', label: t('demo') },
    { key: 'in_trash', label: t('copte') },
    { key: 'slug', label: t('adres') },
    { key: 'published_at', label: t('yayinTarihi') },
    { key: 'created_at', label: t('olusturulma') },
    { key: 'updated_at', label: t('guncellenme') },
  ],
  musteriler: [
    { key: 'full_name', label: t('adSoyad') },
    { key: 'phone', label: t('telefon') },
    { key: 'email', label: t('eposta') },
    { key: 'source', label: t('kaynak') },
    { key: 'notes', label: t('notlar') },
    { key: 'kvkk_consent_at', label: t('kvkkOnayi') },
    { key: 'created_at', label: t('kayitTarihi') },
  ],
  talepler: [
    { key: 'created_at', label: t('tarih') },
    { key: 'status', label: t('durum') },
    { key: 'source', label: t('kaynak') },
    { key: 'intent', label: t('talepTuru') },
    { key: 'customer_name', label: t('musteri') },
    { key: 'customer_phone', label: t('telefon') },
    { key: 'customer_email', label: t('eposta') },
    { key: 'property_ref', label: t('ilanNo') },
    { key: 'property_title', label: t('ilan') },
    { key: 'message', label: t('mesaj') },
    { key: 'budget_min', label: t('butceEnAz') },
    { key: 'budget_max', label: t('butceEnFazla') },
    { key: 'desired_location', label: t('istenenBolge') },
    { key: 'next_follow_up_at', label: t('sonrakiTakip') },
    { key: 'closed_at', label: t('kapanis') },
  ],
});

async function loadRows(ctx: OrgContext, entity: Entity, cevir: Cevir): Promise<{ rows: ExportRow[]; truncated: boolean }> {
  const db = ctx.supabase;
  const [t, tIlan, tCrm, tKatalog] = [cevir(DISA_AKTARMA), cevir(ILAN), cevir(CRM), cevir(KATALOG)];
  if (entity === 'ilanlar') {
    const { rows, truncated } = await loadExportRows((after, limit) =>
      afterRow(
        db
          .from('properties')
          .select(
            'id, reference_no, title, status, listing_type, category, price, currency, gross_m2, net_m2, rooms_label, building_age, floor, is_demo, deleted_at, slug, published_at, created_at, updated_at, type:property_types(name, slug), city:cities(name), district:districts(name), neighborhood:neighborhoods(name)',
          )
          .eq('organization_id', ctx.org.id),
        after,
        limit,
      ),
    );
    const etiket = (grup: 'durum' | 'tur' | 'kategori'): Record<string, string> => etiketHaritasi(ILAN, grup, tIlan);
    const [durumlar, turler, kategoriler] = [etiket('durum'), etiket('tur'), etiket('kategori')];
    const tipAdi = (tip: { name: string; slug: string } | null | undefined) => (tip ? propertyTypeName(tip, tKatalog) : null);
    const mapped = rows.map((r) => ({
      ...r,
      status: durumlar[r.status] ?? r.status,
      listing_type: turler[r.listing_type] ?? r.listing_type,
      category: kategoriler[r.category] ?? r.category,
      property_type: tipAdi(one(r.type as { name: string; slug: string } | { name: string; slug: string }[] | null)),
      city: one(r.city as Named)?.name ?? null,
      district: one(r.district as Named)?.name ?? null,
      neighborhood: one(r.neighborhood as Named)?.name ?? null,
      is_demo: r.is_demo ? t('evet') : t('hayir'),
      in_trash: r.deleted_at ? t('evet') : t('hayir'),
      slug: `/ilan/${r.slug}`,
    }));
    return { rows: mapped, truncated };
  }
  if (entity === 'musteriler') {
    return loadExportRows((after, limit) =>
      afterRow(
        db
          .from('customers')
          .select('id, full_name, phone, email, source, notes, kvkk_consent_at, created_at')
          .eq('organization_id', ctx.org.id)
          .is('deleted_at', null),
        after,
        limit,
      ),
    );
  }
  type Person = { full_name: string; phone: string | null; email: string | null };
  type Prop = { reference_no: string; title: string };
  const { rows, truncated } = await loadExportRows((after, limit) =>
    afterRow(
      db
        .from('leads')
        .select(
          'id, created_at, status, source, intent, message, budget_min, budget_max, desired_location, next_follow_up_at, closed_at, customer:customers(full_name, phone, email), property:properties(reference_no, title)',
        )
        .eq('organization_id', ctx.org.id)
        .is('deleted_at', null),
      after,
      limit,
    ),
  );
  const etiket = (grup: 'talepDurumu' | 'talepKaynagi' | 'talepAmaci'): Record<string, string> => etiketHaritasi(CRM, grup, tCrm);
  const [durumlar, kaynaklar, turler] = [etiket('talepDurumu'), etiket('talepKaynagi'), etiket('talepAmaci')];
  const mapped = rows.map((r) => {
    const c = one(r.customer as Person | Person[] | null);
    const p = one(r.property as Prop | Prop[] | null);
    return {
      ...r,
      status: durumlar[r.status] ?? r.status,
      source: kaynaklar[r.source] ?? r.source,
      intent: r.intent ? (turler[r.intent] ?? r.intent) : null,
      customer_name: c?.full_name ?? null,
      customer_phone: c?.phone ?? null,
      customer_email: c?.email ?? null,
      property_ref: p?.reference_no ?? null,
      property_title: p?.title ?? null,
    };
  });
  return { rows: mapped, truncated };
}

/**
 * Veri dışa aktarma (CSV/JSON): ilanlar, müşteriler, talepler. `data.export`
 * yetkisi ve ilgili okuma yetkisi gerekir; veriler RLS'e tabi oturum
 * istemcisiyle ve yalnızca aktif organizasyondan okunur. Her dışa aktarma
 * denetim kaydına yazılır.
 */
export async function GET(request: Request, { params }: RouteContext<'/api/admin/export/[entity]'>) {
  // Başka sitelerden tetiklenen indirmeler reddedilir
  if (request.headers.get('sec-fetch-site') === 'cross-site') return new Response('Forbidden', { status: 403 });
  const ctx = await getOrgContext();
  if (!ctx) return new Response('Unauthorized', { status: 401 });
  const { entity } = (await params) as { entity: Entity };
  if (!(entity in ENTITY_PERMISSION)) return new Response('Not found', { status: 404 }); // i18n-disi: HTTP durumu
  const format = new URL(request.url).searchParams.get('format') === 'json' ? 'json' : 'csv';
  if (!ctx.can('data.export') || !ctx.can(ENTITY_PERMISSION[entity])) {
    await logSecurityEvent({ orgId: ctx.org.id, action: 'auth.forbidden', actorId: ctx.user.id, metadata: { permission: 'data.export', entity } });
    return new Response('Forbidden', { status: 403 });
  }

  const cevir = await panelCevirici();
  const t = cevir(DISA_AKTARMA);
  let rows: ExportRow[];
  let truncated: boolean;
  try {
    ({ rows, truncated } = await loadRows(ctx, entity, cevir));
  } catch {
    console.error('[export] failed', { entity });
    return new Response(t('basarisiz'), { status: 500 });
  }
  const { ipHash } = await getRequestFingerprint();
  await logSecurityEvent({
    orgId: ctx.org.id,
    action: 'data.exported',
    actorId: ctx.user.id,
    targetType: entity,
    // i18n-disi: denetim kaydı her dilde Türkçe yazılır
    targetLabel: `${rows.length} kayıt (${format.toUpperCase()})`,
    metadata: { entity, format, rows: rows.length, truncated },
    ipHash,
  });

  const date = new Date().toISOString().slice(0, 10);
  const { filename, body } = exportFile({ entity, columns: columns(t)[entity], format, base: `${ctx.org.slug}-${entity}-${date}`, rows, truncated, t });
  return new Response(body, {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Type': format === 'json' ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
