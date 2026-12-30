import type { SupabaseClient } from '@supabase/supabase-js';
import { turkishMatch, turkishPattern } from '@/lib/turkish-search';
import type { CurrencyCode, ListingStatus, ListingType } from '@/modules/properties/constants';

export interface PanelSearchRow {
  id: string;
  reference_no: string;
  title: string;
  status: ListingStatus;
  price: number | null;
  currency: CurrencyCode;
  listing_type: ListingType;
  deleted_at: string | null;
  district: { name: string } | null;
  neighborhood: { name: string } | null;
}

const COLUMNS = 'id, reference_no, title, status, price, currency, listing_type, deleted_at';
/** Semt adları bekleyen geçişteki tablodadır; tablo (ilişki) yoksa arama semtsiz yapılır */
const NO_RELATION = 'PGRST200';

/**
 * Panel araması: başlık, ilan numarası, ilçe, mahalle ya da mahalleye bağlı semt adı. Yer adı ilana gömülü okunup süzülür
 * (kimlik listesi adrese yazılmaz: "Merkez" binlerce kayıttır). Sonuçta ilanın kendi ilçe ve mahalle adı döner.
 */
export async function searchPanelListings(client: Pick<SupabaseClient, 'from'>, orgId: string, q: string): Promise<PanelSearchRow[]> {
  const reference = q.toLocaleUpperCase('tr-TR');
  const isReference = /^[A-Z]{2,5}-\d{4}-\d{2,}$/.test(reference);
  const pattern = turkishPattern(q);
  const run = (semt: boolean) => {
    const base = client
      .from('properties')
      .select(
        `${COLUMNS}, district:districts(name), neighborhood:neighborhoods(name)` +
          (isReference ? '' : `, in_district:districts(id), in_neighborhood:neighborhoods(id)${semt ? ', in_semt:neighborhoods(neighborhood_aliases!inner(id))' : ''}`),
      )
      .eq('organization_id', orgId)
      .order('updated_at', { ascending: false })
      .limit(20);
    if (isReference) return base.eq('reference_no', reference);
    const named = base.filter('in_district.name', 'imatch', pattern).filter('in_neighborhood.name', 'imatch', pattern);
    return (semt ? named.filter('in_semt.neighborhood_aliases.name', 'imatch', pattern) : named).or(
      [turkishMatch('title', q), turkishMatch('reference_no', q), 'in_district.not.is.null', 'in_neighborhood.not.is.null', ...(semt ? ['in_semt.not.is.null'] : [])].join(','),
    );
  };
  let { data, error } = await run(true);
  if (error?.code === NO_RELATION) ({ data, error } = await run(false));
  if (error) throw new Error(`İlan araması yapılamadı: ${error.message}`);
  return (data ?? []) as unknown as PanelSearchRow[];
}
