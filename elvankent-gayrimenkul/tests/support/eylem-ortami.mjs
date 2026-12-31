/**
 * Sunucu eylemlerini (src/app/actions/*.ts) birim testinde GERÇEKTEN çalıştırmak için ortam. Gerçek olan: eylem, doğrulama
 * şemaları, oturum ve yetki kapıları (platform/auth/session), hata çevirisi (platform/actions), supabase-js istemcisi. Sahte olan:
 * ağ (postgrest-fake), çerez / başlık, önbellek tazeleme, "yanıttan sonra" kuyruğu, ziyaretçi sitesinin kiracısı ve bildirim gönderimi.
 *
 *   const ortam = await eylemOrtami();        // bir kez, dosya başında
 *   ortam.sifirla({ ... });                    // her testten önce
 *   ortam.cevap['rpc/x'] = hata('P0001', 'kod')
 */
import { register } from 'node:module';
import { postgrestFake, uuid } from './postgrest-fake.mjs';

export { uuid };
export const ORG = uuid(1);
export const KISI = uuid(2);

const taklit = {
  '@/lib/supabase/server': `const s = globalThis.__eylem;
    export const createSessionClient = async () => s.oturumIstemcisi();
    export const createServiceClient = () => s.servisIstemcisi();
    export const createPublicClient = () => s.servisIstemcisi();`,
  'next/headers': `const s = globalThis.__eylem;
    export const cookies = async () => ({ get: (k) => (k in s.cerez ? { name: k, value: s.cerez[k] } : undefined), getAll: () => [] });
    export const draftMode = async () => ({ isEnabled: false });
    export const headers = async () => new Headers({ host: 'localhost', 'x-forwarded-for': '203.0.113.7', 'user-agent': 'test' });`,
  'next/cache': `const s = globalThis.__eylem;
    export const revalidatePath = (p) => void s.tazelenen.push(p);
    export const updateTag = (t) => void s.tazelenen.push(t);
    export const revalidateTag = updateTag;
    export const unstable_cache = (f) => f;`,
  'next/server': 'export const after = (f) => void globalThis.__eylem.sonra.push(f);',
  '@/platform/tenant/tenant': `const s = globalThis.__eylem;
    export const getTenantFromRequest = async () => s.kiraci;
    export const getTenant = async () => s.kiraci;
    export const getTenantKeyFromRequest = async () => null;
    export const trustedRequestOrigin = async () => 'http://localhost';`,
  '@/site-config/load': `const s = globalThis.__eylem;
    export const acceptsVisitorWrites = async () => s.yazmaAcik;
    export const isSiteOpen = async () => s.kiraci?.siteState === 'open';`,
  '@/modules/notifications/lead': 'export const notifyNewLead = async (t, id) => void globalThis.__eylem.bildirim.push([t.id, id]);',
};

/** Veritabanı hatası (PostgREST yanıtı) */
export const hata = (code, message, status = 400, ek = {}) => ({ status, body: { code, message, details: null, hint: null, ...ek } });
/** Tek değer / nesne yanıtı (rpc, .single()) */
export const deger = (body) => ({ status: 200, body });
/** Ağ kesintisi */
export const kopuk = () => {
  throw new TypeError('fetch failed');
};

export async function eylemOrtami() {
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'birim-testi-anahtari';
  const s = (globalThis.__eylem = {});
  register(
    'data:text/javascript,' +
      encodeURIComponent(`const taklit = ${JSON.stringify(taklit)};
export async function resolve(s, c, n) {
  if (s === 'next/navigation') return n('next/dist/client/components/navigation.react-server.js', c);
  return s in taklit ? { url: 'data:text/javascript,' + encodeURIComponent(taklit[s]), shortCircuit: true } : n(s, c);
}`),
    import.meta.url,
  );
  const { sessionScopeValue } = await import('@/platform/auth/session');
  const jeton = `x.${Buffer.from(JSON.stringify({ session_id: 'oturum-1' })).toString('base64url')}.x`;

  const yanit = ({ table, method, params, body }) => {
    const c = s.cevap[`${method} ${table}`] ?? s.cevap[table];
    if (c === undefined) throw new Error(`beklenmeyen istek: ${method} ${table}`);
    return typeof c === 'function' ? c({ params, body: body ? JSON.parse(body) : undefined }) : c;
  };

  s.sifirla = ({ rol = 'owner', izinler = ['leads.update', 'leads.delete', 'billing.manage', 'users.manage', 'settings.manage'], ozellikler = ['crm.customers'], oturum = true, superAdmin = false, aal = 'aal2', siteOnly = false } = {}) => {
    const kisi = { id: KISI, factors: aal === 'aal2' ? [{ id: 'f', factor_type: 'totp', status: 'verified' }] : [] };
    const baglam = {
      profile: { full_name: 'Deneme', is_super_admin: superAdmin, password_change_required: false },
      memberships: [{ org_id: ORG, slug: 'ofis', name: 'Ofis', status: 'active', role: rol, require_admin_mfa: false }],
      org: { id: ORG, slug: 'ofis', name: 'Ofis', reference_prefix: 'OF' },
      role: rol,
      permissions: izinler,
      plan: null,
      brand: null,
    };
    Object.assign(s, {
      cerez: superAdmin ? { eg_scope: sessionScopeValue('platform', KISI, 'oturum-1') } : {},
      tazelenen: [],
      sonra: [],
      bildirim: [],
      yazmaAcik: true,
      kiraci: { id: ORG, siteOnly: false, siteState: 'open', features: { crm: true } },
      cevap: {
        'rpc/session_context': deger(baglam),
        'rpc/org_feature_set': deger([...ozellikler.map((k) => ({ feature_key: k, writable: true })), ...(siteOnly ? [{ feature_key: 'site.only', writable: true }] : [])]),
        'rpc/platform_admin_mfa_required': deger(false),
        'rpc/log_security_event': deger(null),
      },
    });
    s.ag = postgrestFake(yanit);
    Object.assign(s.ag.supabase.auth, {
      getUser: async () => (oturum ? { data: { user: kisi }, error: null } : { data: { user: null }, error: { message: 'yok' } }),
      getSession: async () => ({ data: { session: { access_token: jeton } } }),
    });
    s.ag.supabase.auth.mfa.getAuthenticatorAssuranceLevel = async () => ({ data: { currentLevel: aal } });
    s.oturumIstemcisi = () => s.ag.supabase;
    s.servisIstemcisi = () => s.ag.supabase;
  };
  /** Oturum ve denetim dışındaki istekler: "YÖNTEM tablo" */
  s.istekler = () => s.ag.calls.map((c) => `${c.method} ${c.table}`).filter((c) => !/rpc\/(session_context|org_feature_set|platform_admin_mfa_required|log_security_event)$/.test(c));
  /** Bir isteğin gövdesi */
  s.govde = (table) => JSON.parse(s.ag.calls.find((c) => c.table === table).body);
  s.denetim = () => s.ag.calls.filter((c) => c.table === 'rpc/log_security_event').map((c) => JSON.parse(c.body).p_action);
  s.sifirla();
  return s;
}

/** Beklenen hata günlüğünü yakalar: test çıktısını kirletmez, içeriği denetlenebilir */
export function gunluk(t) {
  const satirlar = [];
  for (const k of ['error', 'warn']) t.mock.method(console, k, (...a) => void satirlar.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' ')));
  return satirlar;
}
