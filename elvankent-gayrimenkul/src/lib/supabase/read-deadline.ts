/**
 * Veritabanı okumalarında süre sınırı. Yanıt vermeyen veritabanında sayfa barındırma sınırına (300 sn) kadar beklemez;
 * okuma READ_TIMEOUT_MS sonunda hata verir ve hata ekranı açılır.
 *
 * YALNIZ okumalar sınırlanır: /rest/v1 altında GET ve HEAD, READ_RPCS listesindeki işlevler ve oturum doğrulaması
 * (/auth/v1/user). Yazmalar (ekleme, güncelleme, silme, yazan işlevler, oturum yenileme) ve dosya deposu sınırlanmaz: yarıda
 * kesilen bir yazmanın yapılıp yapılmadığı bilinemez.
 *
 * Sınır `signal` ile verilmez: `signal` taşıyan istekte Next.js aynı sayfadaki aynı okumaları birleştirmez. İsteğin kendisine
 * dokunulmaz, yalnız beklemesi sınırlanır; önbellek ayarı (`next`, `cache`) olduğu gibi geçer.
 */
export const READ_TIMEOUT_MS = 10_000;

/** POST ile çağrılan ama yalnız okuyan (stable) işlevler; tests/unit/read-deadline.test.mjs tanımlarla karşılaştırır */
export const READ_RPCS: ReadonlySet<string> = new Set([
  'crm_analytics',
  'crm_analytics_agents',
  'crm_customer_duplicates',
  'crm_customer_export',
  'crm_customer_timeline',
  'crm_match_for_criteria',
  'crm_match_for_property',
  'crm_match_inbox',
  'crm_match_new_count',
  'crm_pipeline_summary',
  'crm_radar',
  'crm_radar_customers',
  'crm_radar_gap',
  'crm_radar_trend',
  'domain_list',
  'extension_payments',
  'extension_refunds',
  'list_org_members',
  'media_upload_allowed',
  'member_invite_lookup',
  'org_dashboard',
  'org_design_family_access',
  'org_entitlement',
  'org_feature_set',
  'org_has_feature_core',
  'org_member_account_states',
  'org_member_mfa_status',
  'org_onboarding',
  'org_plan',
  'org_usage',
  'platform_admin_mfa_required',
  'platform_customer_overview',
  'platform_extension_history',
  'platform_open_ended_orgs',
  'platform_organizations',
  'platform_owner_invitation',
  'platform_refund_history',
  'platform_sites',
  'platform_users',
  'public_platform_profile',
  'public_site_config',
  'public_site_only',
  'public_site_state',
  'public_tenant',
  'public_tenant_domains',
  'public_tenant_settings',
  'region_listing_counts',
  'region_price_stats',
  'session_context',
  'similar_properties',
  'stale_media',
]);

/** AbortError: supabase-js zaman aşımını yeniden denemez (başka adla dört kez denerdi) */
export class ReadTimeoutError extends Error {
  readonly name = 'AbortError';
  constructor(ms: number) {
    super(`Veritabanı ${Math.round(ms / 100) / 10} saniye içinde yanıt vermedi`);
  }
}

export function isReadRequest(url: string, method: string | undefined): boolean {
  const path = URL.canParse(url) ? new URL(url).pathname : '';
  const verb = (method ?? 'GET').toUpperCase();
  const get = verb === 'GET' || verb === 'HEAD';
  if (path === '/auth/v1/user') return get;
  if (!path.startsWith('/rest/v1/')) return false;
  const rpc = path.match(/^\/rest\/v1\/rpc\/(\w+)$/)?.[1];
  return get || (verb === 'POST' && rpc !== undefined && READ_RPCS.has(rpc));
}

/** Yanıtın gövdesi de sınır içinde okunur: başlık gelip gövdenin takılması da bekletmez */
async function whole(pending: Promise<Response>): Promise<Response> {
  const res = await pending;
  if (!res.body) return res;
  return new Response(await res.arrayBuffer(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

/** Supabase istemcilerinin `global.fetch` değeri. `send`: isteği yapan işlev (önbellek ayarını ekleyen istemciler verir) */
export function withReadDeadline(send: typeof fetch = (input, init) => fetch(input, init), ms = READ_TIMEOUT_MS): typeof fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? (input instanceof Request ? input.method : undefined);
    if (!isReadRequest(url, method)) return send(input, init);
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new ReadTimeoutError(ms)), ms);
    });
    try {
      return await Promise.race([whole(send(input, init)), deadline]);
    } finally {
      clearTimeout(timer);
    }
  };
}
