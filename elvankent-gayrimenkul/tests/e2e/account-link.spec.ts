import { createHash, randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';
import { freshTotp } from '../security/totp.mjs';

/**
 * HB · E-posta bağlantısı başka bir hesaba aitse oturum değişmeden önce sorulur.
 *
 *  HB-1  Şifre yenileme: başka hesabın bağlantısı açılınca oturum aynı kalır, kod kullanılmaz; düğmeyle hesap değişir
 *  HB-2  Oturum yokken ve aynı hesabın e-postasındaki bağlantıda soru yok (bugünkü akış)
 *  HB-3  Onay yalnız bu sitenin formuyla verilir; etiket eşleşmezse soru yine çıkar
 *  HB-4  İki adımlı doğrulaması olan hesap ve platform yolu: onaydan sonra da kod / platform girişi istenir
 *  HB-5  Sahip daveti ve ekip daveti: onay kutusu işaretlenmeden davet kullanılmaz, oturum değişmez
 *
 * Yalnız yerel sunucu ve sahte veri; e-posta sahte sunucuda (127.0.0.1:4010) yakalanır.
 */
const adminEmail = process.env.E2E_ADMIN_EMAIL;
const adminPassword = process.env.E2E_ADMIN_PASSWORD;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';

test.describe.configure({ mode: 'serial' });
test.skip(!adminEmail || !adminPassword || !url || !anonKey || !serviceKey, 'E2E_ADMIN_* ve Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Hesap-${RUN}-Sifre9x`;
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service = url && serviceKey ? createClient(url, serviceKey, opts) : null;
const mail = (k: string) => `hesap-${k}-${RUN}@example.test`;
const A = mail('a');
const B = mail('b');
const ids: Record<string, string> = {};
const orgs: string[] = [];
const mails: { to: string[]; text: string }[] = [];
let mailServer: Server | null = null;
let ofisA = '';

async function account(email: string, confirmed = true): Promise<string> {
  const { data, error } = await service!.auth.admin.createUser(confirmed ? { email, password: PASSWORD, email_confirm: true } : { email, email_confirm: false });
  if (error) throw error;
  return (ids[email] = data.user.id);
}

async function office(label: string, owner: string, inviteHash?: string): Promise<string> {
  const admin = createClient(url!, anonKey!, opts);
  expect((await admin.auth.signInWithPassword({ email: adminEmail!, password: adminPassword! })).error).toBeNull();
  const { data, error } = await admin.rpc('platform_create_organization', {
    p_slug: `hesap-${label}-${RUN}`,
    p_name: `Hesap ${label} ${RUN}`,
    p_prefix: await freePrefix(service!, 'H'),
    p_plan: 'baslangic',
    p_owner: owner,
    ...(inviteHash ? { p_invite_token_hash: inviteHash } : {}),
  });
  expect(error).toBeNull();
  orgs.push(data as string);
  return data as string;
}

test.beforeAll(async () => {
  mailServer = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      try {
        mails.push(JSON.parse(body || '{}'));
      } catch {
        // geçersiz gövde yok sayılır
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: `e2e-${mails.length}` }));
    });
  });
  await new Promise<void>((resolve, reject) => {
    mailServer!.once('error', reject);
    mailServer!.listen(4010, '127.0.0.1', () => resolve());
  });
  // Giriş için hesabın bir ofisi olmalı
  ofisA = await office('ekip', await account(A));
  await account(B);
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => (mailServer ? mailServer.close(() => resolve()) : resolve()));
  if (!service) return;
  for (const id of orgs) await service.from('organizations').delete().eq('id', id);
  for (const id of Object.values(ids)) await service.auth.admin.deleteUser(id);
});

/** Her bağlam ayrı istemci IP'si (deneme sınırı testler arasında birikmesin) */
async function freshPage(browser: Browser): Promise<Page> {
  const ctx = await browser.newContext({
    ...test.info().project.use,
    extraHTTPHeaders: { 'x-forwarded-for': `10.${randomBytes(1)[0]}.${randomBytes(1)[0]}.${randomBytes(1)[0]}` },
  });
  return ctx.newPage();
}

async function signIn(page: Page, email: string, area: 'admin' | 'platform' = 'admin', password = PASSWORD) {
  await page.goto(`/${area}/giris`);
  await page.getByLabel('E-posta').fill(email);
  await page.getByLabel('Şifre', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await page.waitForURL((u) => u.pathname !== `/${area}/giris`);
}

/** Şifre sayfası açık oturumun e-postasını yazar: tarayıcıda hangi hesap açık */
async function expectSession(page: Page, email: string) {
  await page.goto('/admin/sifre-yenile');
  await expect(page.getByText(email, { exact: true })).toBeVisible();
}

async function recovery(email: string, next = '/admin/sifre-yenile'): Promise<string> {
  const { data, error } = await service!.auth.admin.generateLink({ type: 'recovery', email });
  if (error) throw error;
  return `/admin/auth/callback?token_hash=${data.properties.hashed_token}&type=recovery&next=${encodeURIComponent(next)}`;
}

const ask = (page: Page) => page.getByTestId('account-switch');

test('HB-1: başka hesabın şifre bağlantısı açılınca oturum aynı kalır; kod ancak onayla kullanılır', async ({ browser }) => {
  const page = await freshPage(browser);
  await signIn(page, A);
  const link = await recovery(B);
  for (let i = 0; i < 2; i++) {
    await page.goto(link);
    await expect(ask(page)).toBeVisible();
    await expect(page.getByText(`Açık oturum: ${A}`)).toBeVisible();
    await expectSession(page, A);
  }
  await page.goto(link);
  await page.getByRole('link', { name: 'Açık oturumda kal' }).click();
  await expect(page).not.toHaveURL(/auth\/onay/);
  await expectSession(page, A);

  await page.goto(link);
  await page.getByRole('button', { name: 'Devam et' }).click();
  await expect(page).toHaveURL(/\/admin\/sifre-yenile$/);
  await expect(page.getByText(B, { exact: true })).toBeVisible();
  // Kod tek kullanımlık kalır
  await page.context().clearCookies();
  await page.goto(link);
  await expect(page).toHaveURL(/\/admin\/sifremi-unuttum\?hata=gecersiz/);
  await page.context().close();
});

test('HB-2: oturum yokken ve aynı hesabın e-postasındaki bağlantıda soru sorulmaz', async ({ browser }) => {
  const page = await freshPage(browser);
  await page.goto(await recovery(B));
  await expect(page).toHaveURL(/\/admin\/sifre-yenile$/);
  await expect(page.getByText(B, { exact: true })).toBeVisible();
  await page.context().clearCookies();

  await signIn(page, A);
  const from = mails.length;
  await page.goto('/admin/sifremi-unuttum');
  await page.getByLabel('E-posta').fill(A);
  await page.getByRole('button', { name: /bağlantı/i }).click();
  await expect.poll(() => mails.slice(from).filter((m) => m.to?.includes(A)).length, { timeout: 20_000 }).toBeGreaterThan(0);
  const href = /https?:\/\/[^\s"<>]+\/admin\/auth\/callback\?token_hash=[^\s"<>]+/.exec(mails.slice(from).find((m) => m.to.includes(A))!.text)![0];
  await page.goto(href.replace(/^https?:\/\/[^/]+/, ''));
  await expect(page).toHaveURL(/\/admin\/sifre-yenile$/);
  await expect(page.getByText(A, { exact: true })).toBeVisible();
  await page.context().close();
});

test('HB-3: onay yalnız bu sitenin formuyla verilir; etiket eşleşmezse soru yine çıkar', async ({ browser }) => {
  const page = await freshPage(browser);
  await signIn(page, A);
  const link = await recovery(B);
  const form = Object.fromEntries(new URL(link, baseURL).searchParams);
  for (const origin of ['https://ornek.test', 'null']) {
    const res = await page.request.post('/admin/auth/callback', { form, headers: { origin }, maxRedirects: 0 });
    expect(res.status()).toBe(403);
  }
  await page.goto(`${link}&hesap=${randomBytes(32).toString('base64url')}`);
  await expect(ask(page)).toBeVisible();
  await expectSession(page, A);
  await page.context().close();
});

test('HB-4: iki adımlı hesap ve platform yolu onaydan sonra da kendi denetiminden geçer', async ({ browser }) => {
  const M = mail('m');
  const member = await service!.from('organization_members').insert({ organization_id: ofisA, user_id: await account(M), role: 'agent', status: 'active' });
  expect(member.error).toBeNull();
  const api = createClient(url!, anonKey!, opts);
  expect((await api.auth.signInWithPassword({ email: M, password: PASSWORD })).error).toBeNull();
  const enrolled = await api.auth.mfa.enroll({ factorType: 'totp' });
  expect(enrolled.error).toBeNull();
  const t = await freshTotp(enrolled.data!.totp.secret, -1);
  expect((await api.auth.mfa.challengeAndVerify({ factorId: enrolled.data!.id, code: t.code })).error).toBeNull();

  const page = await freshPage(browser);
  await signIn(page, A);
  await page.goto(await recovery(M));
  await ask(page).getByRole('button', { name: 'Devam et' }).click();
  await expect(page).toHaveURL(/\/admin\/sifre-yenile$/);
  await page.goto('/admin/bugun');
  await expect(page).toHaveURL(/\/admin\/dogrulama/);
  await page.context().close();

  // Platform: konsol oturumu açıkken başka platform hesabının bağlantısı
  const P = mail('p');
  await service!.from('profiles').upsert({ id: await account(P), is_super_admin: true });
  const konsol = await freshPage(browser);
  await signIn(konsol, adminEmail!, 'platform', adminPassword!);
  const link = await recovery(P, '/platform/sifre-yenile');
  await konsol.goto(link);
  await expect(ask(konsol)).toBeVisible();
  await expect(konsol.getByRole('link', { name: 'Açık oturumda kal' })).toHaveAttribute('href', '/platform');
  await konsol.getByRole('button', { name: 'Devam et' }).click();
  await expect(konsol).toHaveURL(/\/platform\/sifre-yenile$/);
  await expect(konsol.getByText(P, { exact: true })).toBeVisible();
  await konsol.goto('/platform');
  await expect(konsol).toHaveURL(/\/platform\/giris$/);
  await konsol.context().close();
});

test('HB-5: davet başka hesabın oturumunda onay kutusu olmadan kullanılmaz', async ({ browser }) => {
  // Sahip daveti (yeni hesap) ve ekip daveti (mevcut hesap)
  const O = mail('o');
  const ownerToken = randomBytes(32).toString('base64url');
  const sha = (v: string) => createHash('sha256').update(v).digest('hex');
  const invited = await office('davet', await account(O, false), sha(ownerToken));
  const memberToken = randomBytes(32).toString('base64url');
  const added = await service!.from('organization_member_invites').insert({
    organization_id: ofisA,
    email: B,
    full_name: 'Hesap B',
    role: 'agent',
    invited_by: ids[A],
    token_hash: sha(memberToken),
    status: 'pending',
    expires_at: new Date(Date.now() + 86_400_000).toISOString(),
  });
  expect(added.error).toBeNull();

  for (const c of [
    { token: ownerToken, email: O, button: 'Hesabımı etkinleştir', table: 'organization_invitations' as const, org: invited },
    { token: memberToken, email: B, button: 'Daveti kabul et', table: 'organization_member_invites' as const, org: ofisA },
  ]) {
    const status = async () => (await service!.from(c.table).select('status').eq('organization_id', c.org)).data?.map((r) => r.status);
    const page = await freshPage(browser);
    await signIn(page, A);
    await page.goto(`/admin/davet#t=${c.token}`);
    await expect(page.getByTestId('activation-form')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('switch-account')).toContainText(A);
    const fill = async () => {
      if (c.email === B) return page.getByLabel('Şifreniz').fill(PASSWORD);
      await page.getByLabel('Yeni şifre', { exact: true }).fill(PASSWORD);
      await page.getByLabel('Yeni şifre (tekrar)').fill(PASSWORD);
    };
    await fill();
    // Tarayıcı denetimi kaldırılsa da sunucu kabul etmez
    await page.getByTestId('activation-form').evaluate((f: HTMLFormElement) => (f.noValidate = true));
    await page.getByRole('button', { name: c.button, exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'hesap değişikliğini onaylayın' })).toBeVisible({ timeout: 15_000 });
    expect(await status()).toEqual(['pending']);

    await fill();
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: c.button, exact: true }).click();
    await page.waitForURL((u) => u.pathname.startsWith('/admin') && u.pathname !== '/admin/davet', { timeout: 30_000 });
    expect(await status()).toEqual(['accepted']);
    await expectSession(page, c.email);
    await page.context().close();
  }

  // Oturum yokken onay kutusu çıkmaz; ekran açıkken başka sekmede giriş yapılırsa gönderince çıkar
  const plain = await freshPage(browser);
  const C = mail('c');
  const token = randomBytes(32).toString('base64url');
  await office('sade', await account(C, false), sha(token));
  await plain.goto(`/admin/davet#t=${token}`);
  await expect(plain.getByTestId('activation-form')).toBeVisible({ timeout: 15_000 });
  await expect(plain.getByTestId('switch-account')).toHaveCount(0);
  await signIn(await plain.context().newPage(), A);
  await plain.getByLabel('Yeni şifre', { exact: true }).fill(PASSWORD);
  await plain.getByLabel('Yeni şifre (tekrar)').fill(PASSWORD);
  await plain.getByRole('button', { name: 'Hesabımı etkinleştir' }).click();
  await expect(plain.getByTestId('switch-account')).toContainText(A, { timeout: 15_000 });
  // Kutu, araya giren bir hatadan sonra da durur ve davet tamamlanabilir
  const send = async (confirm: string) => {
    await plain.getByLabel('Yeni şifre', { exact: true }).fill(PASSWORD);
    await plain.getByLabel('Yeni şifre (tekrar)').fill(confirm);
    await plain.getByRole('checkbox').check();
    await plain.getByRole('button', { name: 'Hesabımı etkinleştir' }).click();
  };
  await send(`${PASSWORD}-farkli`);
  await expect(plain.getByRole('alert').filter({ hasText: 'eşleşmiyor' })).toBeVisible({ timeout: 15_000 });
  await send(PASSWORD);
  await plain.waitForURL((u) => u.pathname.startsWith('/admin') && u.pathname !== '/admin/davet', { timeout: 30_000 });
  await expectSession(plain, C);
  await plain.context().close();
});
