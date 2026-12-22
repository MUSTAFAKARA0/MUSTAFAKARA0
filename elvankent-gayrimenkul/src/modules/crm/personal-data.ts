import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/supabase';

/**
 * Tek müşterinin kişisel veri dosyası (KVKK md. 11 erişim talebi; `kisisel-veri` ucu kullanır). Bütün okumalar ÇAĞIRANIN
 * oturumuyla yapılır: yetki kapısı `crm_customer_export` (yalnız data.export), kiracı sınırı ve danışman görünürlüğü RLS'dedir.
 *
 * Başka kişilerin verisi dosyaya girmez:
 *   - aşama geçmişinde işlemi yapan üye, talepte atanan danışman yazılmaz;
 *   - sunumdan gelen randevu isteği yalnız BU müşterinin talebine bağlıysa eklenir (bağlantıyı başkası kullanmış olabilir;
 *     onun isteği kendi kaydındadır); sunumun başlığı bu bölümde yazılmaz (başka müşterinin sunumu olabilir);
 *   - ilan tepkisi müşterinin sunum BAĞLANTISINDAN gelir; bağlantıyı açan herkes tepki verebilir (kimliği tutulmaz), bu yüzden
 *     alanın adı `presentation_link_feedback`: müşterinin kendi beyanı sayılmaz;
 *   - sunum açılış / görüntüleme olayları eklenmez (bağlantıyı kimin açtığı bilinmez);
 *   - panel bildirimleri eklenmez: üyenin gelen kutusudur, müşteriye ait içerik taşımaz (yalnız tür ve kayıt kimliği).
 *
 * Tablo ya da sütun yoksa (eski şema) bölüm eklenmez. Başka bir okuma hatasında dosya VERİLMEZ: eksik dosya tam sanılmamalı.
 * PGRST200 (ilişki bulunamadı) eski şema sayılmaz: olmayan ana tabloda gömme olsa da PGRST205 döner. PGRST205, olmayan tablo için
 * PostgREST'in tek yanıtıdır; tablo yeni eklenmiş ama önbellek henüz yenilenmemişse de aynı kod gelir (ayırt edilemez).
 */
const LEGACY = new Set(['42P01', '42703', 'PGRST205']);
/** `in (…)` süzgeci adres satırına yazılır; çok talepli müşteride parça parça okunur */
const CHUNK = 100;
/** PostgREST en çok 1000 satır döndürür; listeler sayfa sayfa okunur */
const PAGE = 1000;

type Row = Record<string, unknown>;
type Result = { data: unknown; error: { code?: string } | null };
export type PersonalData =
  | { status: 'ok'; payload: Row }
  | { status: 'not_found' }
  | { status: 'incomplete'; section: string; code: string | null };

class ReadFailed extends Error {
  readonly section: string;
  readonly code: string | null;
  constructor(section: string, code: string | null) {
    super('personal_data_incomplete');
    this.section = section;
    this.code = code;
  }
}

/** Satırlar; eski şemada null */
function rows(section: string, r: Result): Row[] | null {
  if (!r.error) return (r.data as Row[] | null) ?? [];
  if (r.error.code && LEGACY.has(r.error.code)) return null;
  throw new ReadFailed(section, r.error.code ?? null);
}

/** Kimlik listesiyle okuma: liste ve sonuç parçalanır; eski şemada null */
async function byIds(section: string, all: string[], read: (ids: string[], from: number, to: number) => PromiseLike<Result>): Promise<Row[] | null> {
  const out: Row[] = [];
  for (let i = 0; i < all.length; i += CHUNK) {
    for (let from = 0; ; from += PAGE) {
      const part = rows(section, await read(all.slice(i, i + CHUNK), from, from + PAGE - 1));
      if (!part) return null;
      out.push(...part);
      if (part.length < PAGE) break;
    }
  }
  return out;
}

/** `orgId`: çağıranın ETKİN ofisi. Birden çok ofise üye kişinin diğer ofisteki müşterisi verilmez: denetim kaydı etkin ofise yazılır. */
export async function collectPersonalData(db: SupabaseClient<Database>, orgId: string, customerId: string): Promise<PersonalData> {
  const own = await db.from('customers').select('id').eq('id', customerId).eq('organization_id', orgId);
  if (own.error?.code === '42501') return { status: 'not_found' }; // oturumsuz: tabloda yetki yok
  if (own.error) return { status: 'incomplete', section: 'customer', code: own.error.code ?? null };
  if (!own.data.length) return { status: 'not_found' };
  const base = await db.rpc('crm_customer_export', { p_customer: customerId });
  if (base.error || !base.data) return { status: 'not_found' };
  const payload: Row = { ...(base.data as Row) };
  const leads = Array.isArray(payload.leads) ? (payload.leads as Row[]) : [];
  const leadIds = leads.map((l) => String(l.id));
  try {
    // P2-D · arama kriterleri
    const criteria = await byIds('search_criteria', [customerId], (ids, from, to) =>
      db
        .from('search_criteria')
        .select(
          'title, listing_type, category, property_type_ids, location_any, budget_min, budget_max, currency, budget_any, m2_min, m2_max, m2_any, room_counts, required_feature_ids, preferred_feature_ids, priority, valid_until, status, notes, source, created_at, updated_at, search_criteria_locations(city_id, district_id, neighborhood_id)',
        )
        .in('customer_id', ids)
        .order('created_at')
        .order('id')
        .range(from, to),
    );
    if (criteria) payload.search_criteria = criteria;

    // P2-C1 · müşteriye bağlı görevler
    const tasks = await byIds('tasks', [customerId], (ids, from, to) =>
      db
        .from('tasks')
        .select('title, notes, due_at, all_day, priority, status, completed_at, created_at, updated_at')
        .in('customer_id', ids)
        .order('created_at')
        .order('id')
        .range(from, to),
    );
    if (tasks) payload.tasks = tasks;

    // P2-D · pazarlama izni zamanı
    const consent = rows('marketing_consent', await db.from('customers').select('marketing_consent_at').eq('id', customerId));
    if (consent?.[0]) payload.marketing_consent_at = consent[0].marketing_consent_at;

    // P2-B · talebin sonucu, kayıp nedeni ve notu
    const outcomes = await byIds('lead_outcomes', leadIds, (ids, from, to) =>
      db.from('leads').select('id, outcome, lost_reason, lost_note, stage_changed_at').in('id', ids).order('id').range(from, to),
    );
    // P2-B · aşama geçmişi (işlemi yapan üye yazılmaz)
    const history = await byIds('stage_history', leadIds, (ids, from, to) =>
      db.from('lead_stage_events').select('lead_id, from_stage_id, to_stage_id, outcome, lost_reason, created_at').in('lead_id', ids).order('id').range(from, to),
    );
    const stageIds = [...new Set((history ?? []).flatMap((e) => [e.from_stage_id, e.to_stage_id]).filter((x): x is string => typeof x === 'string'))];
    const stages = await byIds('stages', stageIds, (ids, from, to) => db.from('pipeline_stages').select('id, name').in('id', ids).order('id').range(from, to));
    const stageName = new Map((stages ?? []).map((s) => [s.id, s.name]));
    const outcomeOf = new Map((outcomes ?? []).map((o) => [o.id, o]));
    payload.leads = leads.map((lead) => {
      const o = outcomeOf.get(lead.id);
      return {
        ...lead,
        ...(o && { outcome: o.outcome, lost_reason: o.lost_reason, lost_note: o.lost_note, stage_changed_at: o.stage_changed_at }),
        ...(history && {
          stage_history: history
            .filter((e) => e.lead_id === lead.id)
            .map((e) => ({
              from: stageName.get(e.from_stage_id) ?? null,
              to: stageName.get(e.to_stage_id) ?? null,
              outcome: e.outcome,
              lost_reason: e.lost_reason,
              created_at: e.created_at,
            })),
        }),
      };
    });

    // P4-1 · müşterinin sunum bağlantısından gelen ilan tepkileri (tepkiyi verenin kimliği bilinmez)
    const feedback = await byIds('presentation_link_feedback', [customerId], (ids, from, to) =>
      db
        .from('collection_feedback')
        .select('reaction, updated_at, collections!inner(title, customer_id), properties(reference_no, title)')
        .in('collections.customer_id', ids)
        .order('updated_at')
        .order('collection_id')
        .order('property_id')
        .range(from, to),
    );
    if (feedback) {
      payload.presentation_link_feedback = feedback.map((f) => ({
        presentation: (f.collections as Row | null)?.title ?? null,
        property: f.properties ?? null,
        reaction: f.reaction,
        updated_at: f.updated_at,
      }));
    }

    // P4-1 · sunumdan gelen randevu istekleri (yalnız bu müşterinin talebine bağlı olanlar)
    const requests = await byIds('presentation_appointment_requests', leadIds, (ids, from, to) =>
      db.from('collection_appointment_requests').select('lead_id, event_day, created_at, properties(reference_no, title)').in('lead_id', ids).order('id').range(from, to),
    );
    if (requests) {
      payload.presentation_appointment_requests = requests.map((r) => ({ lead_id: r.lead_id, property: r.properties ?? null, event_day: r.event_day, created_at: r.created_at }));
    }
  } catch (e) {
    if (e instanceof ReadFailed) return { status: 'incomplete', section: e.section, code: e.code };
    throw e;
  }
  return { status: 'ok', payload };
}
