import { afterRow, exportFile, loadExportRows, type ExportRow } from '@/modules/export/rows';
import { LEAD_INTENT_LABELS, LEAD_SOURCE_LABELS, LEAD_STATUS_LABELS } from '@/modules/crm/constants';
import { CATEGORY_LABELS, LISTING_EXTRA_EXPORT, LISTING_TYPE_LABELS, listingExtraCell, STATUS_LABELS } from '@/modules/properties/constants';
import { logSecurityEvent } from '@/platform/audit';
import { getOrgContext, type OrgContext } from '@/platform/auth/session';
import type { Permission } from '@/platform/auth/permissions';
import { getRequestFingerprint } from '@/lib/request';
import { one } from '@/lib/utils';

export const runtime = 'nodejs';
export const maxDuration = 60;

type Entity = 'ilanlar' | 'musteriler' | 'talepler';
type Column = { key: string; label: string };
type Named = { name: string } | { name: string }[] | null;

const ENTITY_PERMISSION: Record<Entity, Permission> = {
  ilanlar: 'properties.read',
  musteriler: 'leads.read',
  talepler: 'leads.read',
};

const COLUMNS: Record<Entity, Column[]> = {
  ilanlar: [
    { key: 'reference_no', label: 'İlan no' },
    { key: 'title', label: 'Başlık' },
    { key: 'status', label: 'Durum' },
    { key: 'listing_type', label: 'İlan türü' },
    { key: 'category', label: 'Kategori' },
    { key: 'property_type', label: 'Emlak tipi' },
    { key: 'price', label: 'Fiyat' },
    { key: 'currency', label: 'Para birimi' },
    { key: 'city', label: 'İl' },
    { key: 'district', label: 'İlçe' },
    { key: 'neighborhood', label: 'Mahalle' },
    { key: 'gross_m2', label: 'Brüt m²' },
    { key: 'net_m2', label: 'Net m²' },
    { key: 'rooms_label', label: 'Oda' },
    { key: 'building_age', label: 'Bina yaşı' },
    { key: 'floor', label: 'Kat' },
    ...LISTING_EXTRA_EXPORT.map(({ key, label }) => ({ key, label })),
    { key: 'is_demo', label: 'Demo' },
    { key: 'in_trash', label: 'Çöp kutusunda' },
    { key: 'slug', label: 'Adres' },
    { key: 'published_at', label: 'Yayın tarihi' },
    { key: 'created_at', label: 'Oluşturulma' },
    { key: 'updated_at', label: 'Güncellenme' },
  ],
  musteriler: [
    { key: 'full_name', label: 'Ad soyad' },
    { key: 'phone', label: 'Telefon' },
    { key: 'email', label: 'E-posta' },
    { key: 'source', label: 'Kaynak' },
    { key: 'notes', label: 'Notlar' },
    { key: 'kvkk_consent_at', label: 'Aydınlatma metnini okudu' },
    { key: 'created_at', label: 'Kayıt tarihi' },
  ],
  talepler: [
    { key: 'created_at', label: 'Tarih' },
    { key: 'status', label: 'Durum' },
    { key: 'source', label: 'Kaynak' },
    { key: 'intent', label: 'Talep türü' },
    { key: 'customer_name', label: 'Müşteri' },
    { key: 'customer_phone', label: 'Telefon' },
    { key: 'customer_email', label: 'E-posta' },
    { key: 'property_ref', label: 'İlan no' },
    { key: 'property_title', label: 'İlan' },
    { key: 'message', label: 'Mesaj' },
    { key: 'budget_min', label: 'Bütçe (en az)' },
    { key: 'budget_max', label: 'Bütçe (en fazla)' },
    { key: 'desired_location', label: 'İstenen bölge' },
    { key: 'next_follow_up_at', label: 'Sonraki takip' },
    { key: 'closed_at', label: 'Kapanış' },
  ],
};

const LISTING_COLUMNS =
  'id, reference_no, title, status, listing_type, category, price, currency, gross_m2, net_m2, rooms_label, building_age, floor, is_demo, deleted_at, slug, published_at, created_at, updated_at, type:property_types(name), city:cities(name), district:districts(name), neighborhood:neighborhoods(name)';

async function loadRows(ctx: OrgContext, entity: Entity): Promise<{ rows: ExportRow[]; truncated: boolean }> {
  const db = ctx.supabase;
  if (entity === 'ilanlar') {
    const extraColumns = LISTING_EXTRA_EXPORT.map((c) => c.key).join(', ');
    // Sütunlar bekleyen geçişle gelir (20270620000001); yoksa onlarsız okunur ve hücreler boş kalır
    let extras = true;
    const { rows, truncated } = await loadExportRows(async (after, limit) => {
      const read = () =>
        // Tür bilgisi temel sütunlardan gelir; ek sütunlar aşağıda adıyla okunur
        afterRow(db.from('properties').select(`${LISTING_COLUMNS}${extras ? `, ${extraColumns}` : ''}` as typeof LISTING_COLUMNS).eq('organization_id', ctx.org.id), after, limit);
      const first = await read();
      if (!extras || first.error?.code !== '42703') return first;
      extras = false;
      return read();
    });
    const mapped = rows.map((r) => ({
      ...r,
      status: STATUS_LABELS[r.status] ?? r.status,
      listing_type: LISTING_TYPE_LABELS[r.listing_type] ?? r.listing_type,
      category: CATEGORY_LABELS[r.category] ?? r.category,
      property_type: one(r.type as Named)?.name ?? null,
      city: one(r.city as Named)?.name ?? null,
      district: one(r.district as Named)?.name ?? null,
      neighborhood: one(r.neighborhood as Named)?.name ?? null,
      ...Object.fromEntries(LISTING_EXTRA_EXPORT.map((c) => [c.key, listingExtraCell(c, (r as ExportRow)[c.key])])),
      is_demo: r.is_demo ? 'Evet' : 'Hayır',
      in_trash: r.deleted_at ? 'Evet' : 'Hayır',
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
  const mapped = rows.map((r) => {
    const c = one(r.customer as Person | Person[] | null);
    const p = one(r.property as Prop | Prop[] | null);
    return {
      ...r,
      status: LEAD_STATUS_LABELS[r.status] ?? r.status,
      source: LEAD_SOURCE_LABELS[r.source] ?? r.source,
      intent: r.intent ? (LEAD_INTENT_LABELS[r.intent] ?? r.intent) : null,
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
  if (!(entity in COLUMNS)) return new Response('Not found', { status: 404 });
  const format = new URL(request.url).searchParams.get('format') === 'json' ? 'json' : 'csv';
  if (!ctx.can('data.export') || !ctx.can(ENTITY_PERMISSION[entity])) {
    await logSecurityEvent({ orgId: ctx.org.id, action: 'auth.forbidden', actorId: ctx.user.id, metadata: { permission: 'data.export', entity } });
    return new Response('Forbidden', { status: 403 });
  }

  let rows: ExportRow[];
  let truncated: boolean;
  try {
    ({ rows, truncated } = await loadRows(ctx, entity));
  } catch {
    console.error('[export] failed', { entity });
    return new Response('Dışa aktarma başarısız oldu. Lütfen tekrar deneyin.', { status: 500 });
  }
  const { ipHash } = await getRequestFingerprint();
  await logSecurityEvent({
    orgId: ctx.org.id,
    action: 'data.exported',
    actorId: ctx.user.id,
    targetType: entity,
    targetLabel: `${rows.length} kayıt (${format.toUpperCase()})`,
    metadata: { entity, format, rows: rows.length, truncated },
    ipHash,
  });

  const date = new Date().toISOString().slice(0, 10);
  const { filename, body } = exportFile({ entity, columns: COLUMNS[entity], format, base: `${ctx.org.slug}-${entity}-${date}`, rows, truncated });
  return new Response(body, {
    headers: {
      'Cache-Control': 'private, no-store',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Content-Type': format === 'json' ? 'application/json; charset=utf-8' : 'text/csv; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
