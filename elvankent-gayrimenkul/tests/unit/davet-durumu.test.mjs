/**
 * DVT-xx · E-postası gitmeyen sahip daveti hiçbir ekranda "gönderildi" görünmez.
 * Kusur: davet kaydı e-postadan ÖNCE yazıldığı hâlde işlem kaydı "gönderdi" diyordu; yeniden gönderim başarısız olunca önceki
 * gönderimin zamanı kalıyor (konsol "davet gönderildi" ve yeni bağlantıya ait olmayan bir gönderim tarihi yazıyor), demo ofiste
 * hiç gönderilmeyen davet "gönderildi" sayılıyordu.
 *
 *  DVT-01  Gönderim başarısız: önceki gönderim zamanı silinir (yalnız bekleyen ve bu denemenin davetinde), hata döner
 *  DVT-02  Demo ofis (gerçek adrese gönderilmez): aynı; ilk davet sonucu "sent" değildir
 *  DVT-03  Gönderim başarılı: zaman silinmez, gönderildi işareti yazılır
 *  DVT-04  Ekranlar: başarısız gönderimde konsol sayfası tazelenir ve kart eski gönderim zamanını göstermez; iptal soruları gönderim iddia etmez
 */
import { after, beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { turkceKaynak } from '../support/turkce-kaynak.mjs';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

// Next alt yolları (uzantısız) derleyicide çözülür; burada sunucu karşılıklarına eşlenir (yalnız bu test dosyası)
const NEXT = { 'next/headers': 'next/headers.js', 'next/navigation': 'next/dist/client/components/navigation.react-server.js' };
register(`data:text/javascript,${encodeURIComponent(`const M = ${JSON.stringify(NEXT)}; export const resolve = (s, c, next) => next(M[s] ?? s, c);`)}`);

Object.assign(process.env, {
  NEXT_PUBLIC_SUPABASE_URL: 'http://db.example.test',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
  SUPABASE_SERVICE_ROLE_KEY: 'service',
  EMAIL_PROVIDER: 'resend',
  RESEND_API_KEY: 'test',
  RESEND_API_BASE: 'http://mail.example.test',
  EMAIL_FROM: 'Test <davet@example.test>',
});
const { sendInitialOwnerInvitation, sendOwnerInvitation } = await import('@/modules/platform/invitations/service');

const ORG = '22222222-2222-4222-8222-222222222222';
const INVITE = '33333333-3333-4333-8333-333333333333';
const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

const realFetch = globalThis.fetch;
const realConsole = { error: console.error, info: console.info };
after(() => {
  globalThis.fetch = realFetch;
  Object.assign(console, realConsole);
});

let mail;
let demo;
let writes;
let rpcs;
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
beforeEach(() => {
  mail = 200;
  demo = false;
  writes = [];
  rpcs = [];
  console.error = () => {};
  console.info = () => {};
  globalThis.fetch = async (input, init = {}) => {
    const url = new URL(typeof input === 'string' ? input : (input.url ?? input));
    if (url.host === 'mail.example.test') return json(mail === 200 ? { id: 'm1' } : { name: 'validation_error' }, mail);
    if (url.pathname.endsWith('/rpc/org_has_feature_core')) return json(demo);
    if (url.pathname.endsWith('/rpc/public_tenant')) return json([{ id: ORG, slug: 'ornek', name: 'Örnek', is_default: false, reference_prefix: 'ORN', status: 'active' }]);
    if (url.pathname.endsWith('/organization_invitations') && init.method === 'PATCH') {
      writes.push({ body: JSON.parse(init.body), where: Object.fromEntries(url.searchParams) });
      return new Response(null, { status: 204 });
    }
    return json([]);
  };
});

const session = (email = 'sahip@example.test') => ({
  supabase: {
    from: () => {
      const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { slug: 'ornek', name: 'Örnek' }, error: null }) };
      return q;
    },
    rpc: async (name, args) => {
      rpcs.push({ name, args });
      return name === 'platform_send_owner_invitation'
        ? { data: [{ invitation_id: INVITE, email, expires_at: '2027-01-10T09:00:00Z', resent: true }], error: null }
        : { data: null, error: null };
    },
  },
});
const marked = () => rpcs.some((r) => r.name === 'platform_mark_invitation_sent');
const cleared = () => [{ body: { last_sent_at: null }, where: { id: `eq.${INVITE}`, status: 'eq.pending', expires_at: 'eq.2027-01-10T09:00:00Z' } }];

describe('sahip daveti: gönderim durumu gerçek sonucu yansıtır', () => {
  test('DVT-01 e-posta gidemedi: önceki gönderim zamanı silinir, hata döner', async () => {
    mail = 422;
    await assert.rejects(() => sendOwnerInvitation(session(), ORG), (e) => e.code === 'email_failed');
    assert.deepEqual(writes, cleared());
    assert.equal(marked(), false);
  });
  test('DVT-02 demo ofiste gerçek adrese gönderilmedi: "gönderildi" sayılmaz', async () => {
    demo = true;
    const result = await sendInitialOwnerInvitation(session('kisi@gercek-adres.com.tr'), ORG, 'invitation_pending');
    assert.equal(result.status, 'failed');
    assert.match(result.error, /gerçek adrese gönderilmedi/);
    assert.deepEqual(writes, cleared());
    assert.equal(marked(), false);
  });
  test('DVT-03 e-posta gitti: gönderildi işareti yazılır, zaman silinmez', async () => {
    const result = await sendInitialOwnerInvitation(session(), ORG, 'invitation_pending');
    assert.equal(result.status, 'sent');
    assert.deepEqual(writes, []);
    assert.equal(marked(), true);
  });
  test('DVT-04 ekranlar başarısız gönderimi gönderilmiş göstermez', async () => {
    const action = read('src/app/actions/platform.ts');
    const send = action.slice(action.indexOf('export async function sendOwnerInvitationAction'), action.indexOf('export async function revokeOwnerInvitationAction'));
    assert.match(send, /finally \{\s+(?:\/\/[^\n]*\s+)?revalidatePath\(/, 'hata yolunda da sayfa tazelenir');
    const card = read('src/components/platform/owner-invitation.tsx');
    assert.match(card, /res\.code === 'email_failed'\) setOverride\(\{[^}]*lastSentAt: null/);
    for (const p of ['src/components/platform/owner-invitation.tsx', 'src/components/admin/users/member-controls.tsx']) {
      assert.doesNotMatch(await turkceKaynak(p), /Gönderilmiş bağlantı|adresine gönderilen bağlantı/, p);
    }
  });
});
