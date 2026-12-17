import { randomBytes } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { freePrefix } from '../support/org-prefix.mjs';
import { freshTotp } from '../security/totp.mjs';

/**
 * G-4 — Ekip daveti: üyelik yalnız davetlinin kabulüyle oluşur (gerçek uygulama + yerel veritabanı).
 *
 *  MIE-1  Üye ekleme her e-posta için aynı görünür (hesabı olmayan / başka ofise bağlı): aynı pencere metni, aynı liste
 *         satırı; hesap açılmaz, üyelik oluşmaz; bekleyen davet koltuk ayırır (plan sınırında düğme kapanır)
 *  MIE-2  Hesabı olmayan davetli: bağlantı → şifre → kabul → ofis paneli; üyelik davetteki rolle; bağlantı tek kullanımlık
 *  MIE-3  Başka ofise bağlı hesap: yanlış şifreyle kabul edilemez; doğru şifreyle "başka ofise bağlı" yanıtını yalnız
 *         davetli görür; yöneticinin listesi değişmez. Yönetici daveti iptal eder: bağlantı geçersiz, koltuk boşalır
 *  MIE-4  Hiçbir ofise bağlı olmayan mevcut hesap: onayı olmadan eklenmez. Reddeder → eklenmez, bağlantı geçersiz. Yeniden
 *         davet + yeniden gönderim: eski bağlantı geçersiz, yenisi mevcut şifreyle kabul edilir
 *  MIE-5  İki adımlı doğrulaması kurulu mevcut hesap: şifre tek başına yetmez; kod istenir, yanlış kodla üyelik oluşmaz,
 *         doğru kodla kabul edilir ve panel girişi yine doğrulama ekranından geçer
 *
 * E-posta: uygulama EMAIL_PROVIDER=resend + RESEND_API_BASE=http://127.0.0.1:4010 ile başlatılır; bu dosya o adreste sahte
 * bir sağlayıcı açar ve gönderilen bağlantıyı yakalar (gerçek e-posta gönderilmez). Oluşturulan ofisler ve hesaplar silinir.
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
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service = url && serviceKey ? createClient(url, serviceKey, opts) : null;
const PASSWORD = `Ekip-${RUN}-Sifre9x`;
const NAME = `Ekip Daveti Ofisi ${RUN}`;
const E = {
  owner: `mie-${RUN}-sahip@example.test`,
  fresh: `mie-${RUN}-yeni@example.test`, // KARAYS hesabı yok
  other: `mie-${RUN}-baska@example.test`, // başka ofisin danışmanı
  orphan: `mie-${RUN}-bos@example.test`, // hesabı var, hiçbir ofise bağlı değil
  otherOwner: `mie-${RUN}-baska-sahip@example.test`,
  mfa: `mie-${RUN}-dogrulama@example.test`, // hesabı var, iki adımlı doğrulaması kurulu, ofissiz
};
const S: { org?: string; otherOrg?: string; ids: Record<string, string>; freshLink?: string; otherLink?: string } = { ids: {} };
const createdOrgs: string[] = [];
let missing = false;

type Mail = { to: string[]; subject: string; html: string; text: string };
const mails: Mail[] = [];
let mailServer: Server | null = null;

const local = (link: string) => link.replace(/^https?:\/\/[^/]+/, '');
const userByEmail = async (email: string) => (await service!.auth.admin.listUsers({ perPage: 1000 })).data.users.find((u) => u.email === email) ?? null;
const membership = async (org: string, userId: string) =>
  (await service!.from('organization_members').select('role, status').eq('organization_id', org).eq('user_id', userId).maybeSingle()).data;
const invites = async (email: string) =>
  (await service!.from('organization_member_invites').select('status').eq('organization_id', S.org!).eq('email', email).order('created_at')).data ?? [];

async function account(key: keyof typeof E) {
  const { data, error } = await service!.auth.admin.createUser({
    email: E[key],
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: `Deneme ${key}` },
  });
  if (error) throw error;
  S.ids[key] = data.user.id;
  return data.user.id;
}

async function office(label: string, ownerId: string): Promise<string> {
  const admin = createClient(url!, anonKey!, opts);
  expect((await admin.auth.signInWithPassword({ email: adminEmail!, password: adminPassword! })).error).toBeNull();
  const { data, error } = await admin.rpc('platform_create_organization', {
    p_slug: `mie-${label}-${RUN}`,
    p_name: label === 'ana' ? NAME : `Ekip Daveti Diğer ${RUN}`,
    p_prefix: await freePrefix(service!, 'E'),
    p_plan: 'baslangic',
    p_owner: ownerId,
  });
  expect(error).toBeNull();
  createdOrgs.push(data as string);
  // İlk kurulum akışı bu dosyanın konusu değil: tamamlanmış sayılır
  const done = await service!
    .from('organization_setup')
    .update({ state: 'setup_completed', step: 4, completed_at: new Date().toISOString() })
    .eq('organization_id', data as string);
  expect(done.error).toBeNull();
  return data as string;
}

test.beforeAll(async () => {
  const probe = await service!.rpc('member_invite_lookup', { p_token_hash: '0'.repeat(64) });
  if (probe.error) {
    if (process.env.CI) throw new Error(`CI: ekip daveti migration'ı (MI) uygulanmamış: ${probe.error.message}`);
    missing = true;
    return;
  }
  mailServer = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      try {
        mails.push(JSON.parse(body || '{}') as Mail);
      } catch {
        // geçersiz gövde yok sayılır
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: `mie-${mails.length}` }));
    });
  });
  await new Promise<void>((resolve, reject) => {
    mailServer!.once('error', reject);
    mailServer!.listen(4010, '127.0.0.1', () => resolve());
  });
  S.org = await office('ana', await account('owner'));
  S.otherOrg = await office('diger', await account('otherOwner'));
  await account('orphan');
  const otherId = await account('other');
  expect(
    (await service!.from('organization_members').insert({ organization_id: S.otherOrg, user_id: otherId, role: 'agent', status: 'active' })).error,
  ).toBeNull();
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => (mailServer ? mailServer.close(() => resolve()) : resolve()));
  if (!service) return;
  for (const id of createdOrgs) await service.from('organizations').delete().eq('id', id);
  const { data } = await service.auth.admin.listUsers({ perPage: 1000 });
  const mine = new Set<string>(Object.values(E));
  for (const u of data?.users ?? []) if (u.email && mine.has(u.email)) await service.auth.admin.deleteUser(u.id);
});

test.beforeEach(() => {
  test.skip(missing, "Ekip daveti migration'ı (MI) bu veritabanında uygulanmamış (supabase/pending)");
});

/** Her bağlam ayrı istemci IP'si (deneme sınırı testler arasında birikmesin) */
async function freshContext(browser: Browser): Promise<BrowserContext> {
  return browser.newContext({
    ...test.info().project.use,
    extraHTTPHeaders: { 'x-forwarded-for': `10.${randomBytes(1)[0]}.${randomBytes(1)[0]}.${randomBytes(1)[0]}` },
  });
}

async function loginOwner(page: Page, email = E.owner) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(email);
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await page.waitForURL((u) => u.pathname.startsWith('/admin') && !u.pathname.startsWith('/admin/giris'), { timeout: 30_000 });
  await page.goto('/admin/kullanicilar');
  await expect(page.getByRole('heading', { level: 1, name: 'Kullanıcılar' })).toBeVisible();
}

async function linkFor(email: string, after: number): Promise<string> {
  await expect.poll(() => mails.slice(after).filter((m) => m.to?.includes(email)).length, { timeout: 20_000 }).toBeGreaterThan(0);
  const mail = mails
    .slice(after)
    .filter((m) => m.to.includes(email))
    .at(-1)!;
  const link = /https?:\/\/[^\s"<>]+\/admin\/davet#t=[A-Za-z0-9_-]{43}/.exec(mail.text)?.[0];
  expect(link, 'e-postada davet bağlantısı').toBeTruthy();
  // Konu satırında bağlantı / token yok; e-postada şifre yok
  expect(mail.subject).not.toMatch(/https?:|#t=/);
  expect(mail.text).not.toMatch(/şifreniz:|geçici şifre/i);
  return link!;
}

/** Yöneticinin gördüğü pencere metni (e-posta adresi çıkarılmış) ve davet bağlantısı */
async function inviteViaUi(page: Page, name: string, email: string, role = 'agent') {
  await page.getByRole('button', { name: 'Yeni kullanıcı' }).click();
  const dialog = page.getByRole('dialog', { name: 'Yeni kullanıcı' });
  await dialog.getByLabel('Ad soyad').fill(name);
  await dialog.getByLabel('E-posta').fill(email);
  await dialog.getByLabel('Rol').selectOption(role);
  const before = mails.length;
  await dialog.getByRole('button', { name: 'Kullanıcıyı ekle' }).click();
  const sent = page.getByRole('dialog', { name: 'Davet gönderildi' });
  await expect(sent.locator('[data-member-invited]')).toContainText('davet bağlantısı gönderildi', { timeout: 20_000 });
  await expect(sent.locator('code')).toHaveCount(0);
  const text = ((await sent.locator('[data-member-invited]').innerText()) ?? '').replace(email, '<e-posta>');
  const link = await linkFor(email, before);
  await sent.getByRole('button', { name: 'Tamam' }).click();
  return {
    text,
    link,
    subject: mails.filter((m) => m.to.includes(email)).at(-1)!.subject,
    body: mails
      .filter((m) => m.to.includes(email))
      .at(-1)!
      .text.replace(link, '<bağlantı>'),
  };
}

const inviteRow = (page: Page, email: string) => page.locator('tr[data-invite-row]').filter({ hasText: email });

test('MIE-1: üye ekleme hesabı olan ve olmayan e-posta için aynı görünür; hesap açılmaz, üyelik oluşmaz; davet koltuk ayırır', async ({ browser }) => {
  const ctx = await freshContext(browser);
  const page = await ctx.newPage();
  await loginOwner(page);
  await expect(page.getByText('1 aktif kullanıcı / plan sınırı 3')).toBeVisible();

  const a = await inviteViaUi(page, 'Yeni Danisman', E.fresh);
  const b = await inviteViaUi(page, 'Baska Ofis Danismani', E.other);
  S.freshLink = a.link;
  S.otherLink = b.link;
  // Yöneticiye ve davetliye giden metin, hesabın varlığına göre değişmez
  expect(a.text).toBe(b.text);
  expect(a.subject).toBe(b.subject);
  expect(a.body).toBe(b.body);

  await page.reload();
  for (const email of [E.fresh, E.other]) {
    const row = inviteRow(page, email);
    await expect(row.getByText('Davet bekliyor')).toBeVisible();
    await expect(row.getByText('Danışman', { exact: true })).toBeVisible();
    await expect(row.getByRole('button', { name: 'Yeniden gönder' })).toBeVisible();
    await expect(row.getByRole('button', { name: 'İptal et' })).toBeVisible();
  }
  // Ekip tablosunda (üyeler) davetliler yok
  const members = page.getByRole('table', { name: 'Ekip üyeleri' });
  await expect(members.getByText(E.fresh)).toHaveCount(0);
  await expect(members.getByText(E.other)).toHaveCount(0);

  // Hesap açılmadı, üyelik oluşmadı
  expect(await userByEmail(E.fresh)).toBeNull();
  expect(await membership(S.org!, S.ids.other)).toBeNull();
  expect((await service!.from('organization_members').select('user_id').eq('organization_id', S.org!)).data).toHaveLength(1);

  // Koltuk: 1 aktif + 2 bekleyen davet = plan sınırı 3 → yeni davet kapalı (hesap var / yok ayrımı yok)
  await expect(page.getByText('1 aktif kullanıcı + 2 bekleyen davet / plan sınırı 3')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Yeni kullanıcı' })).toBeDisabled();
  await ctx.close();
});

test('MIE-2: hesabı olmayan davetli şifresini belirleyip kabul eder; üyelik davetteki rolle oluşur; bağlantı tek kullanımlık', async ({ browser }) => {
  const ctx = await freshContext(browser);
  const page = await ctx.newPage();
  await page.goto(local(S.freshLink!));
  const form = page.getByTestId('activation-form');
  await expect(form).toBeVisible({ timeout: 15_000 });
  await expect(form).toHaveAttribute('data-invite-mode', 'create');
  await expect(page.getByTestId('invitation-organization')).toHaveText(NAME);
  await expect(page.getByTestId('invitation-email')).toHaveText(E.fresh);
  await expect(form.getByText('Danışman', { exact: true })).toBeVisible();
  // Bağlantı adres çubuğunda kalmaz
  expect(page.url()).not.toContain('#t=');
  // Sayfayı açmak üyelik oluşturmaz
  expect(await userByEmail(E.fresh)).toBeNull();

  await page.getByLabel('Yeni şifre', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Yeni şifre (tekrar)').fill(`${PASSWORD}x`);
  await page.getByRole('button', { name: 'Daveti kabul et ve hesabımı etkinleştir' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Şifreler birbiriyle eşleşmiyor.' })).toBeVisible();
  expect(await userByEmail(E.fresh)).toBeNull();

  await page.getByLabel('Yeni şifre', { exact: true }).fill(PASSWORD);
  await page.getByLabel('Yeni şifre (tekrar)').fill(PASSWORD);
  await page.getByRole('button', { name: 'Daveti kabul et ve hesabımı etkinleştir' }).click();
  await page.waitForURL((u) => u.pathname.startsWith('/admin') && !u.pathname.startsWith('/admin/davet') && !u.pathname.startsWith('/admin/giris'), {
    timeout: 30_000,
  });
  await page.goto('/admin');
  await expect(page.getByText(NAME).first()).toBeVisible();

  const user = await userByEmail(E.fresh);
  expect(user?.email_confirmed_at).toBeTruthy();
  expect(await membership(S.org!, user!.id)).toEqual({ role: 'agent', status: 'active' });
  expect(await invites(E.fresh)).toEqual([{ status: 'accepted' }]);
  // Danışman kullanıcı yönetimini açamaz
  await page.goto('/admin/kullanicilar');
  await expect(page).toHaveURL(/\/admin\/yetkisiz\?izin=users\.manage/);
  await ctx.close();

  // Tek kullanım
  const again = await freshContext(browser);
  const p2 = await again.newPage();
  await p2.goto(local(S.freshLink!));
  await expect(p2.getByTestId('invitation-invalid')).toBeVisible({ timeout: 15_000 });
  await expect(p2.getByTestId('activation-form')).toHaveCount(0);
  await again.close();
});

test('MIE-3: başka ofise bağlı hesap daveti kabul edemez; bunu yalnız davetli görür. Yönetici iptal edince bağlantı geçersiz, koltuk boşalır', async ({
  browser,
}) => {
  const ctx = await freshContext(browser);
  const page = await ctx.newPage();
  await page.goto(local(S.otherLink!));
  const form = page.getByTestId('activation-form');
  await expect(form).toBeVisible({ timeout: 15_000 });
  await expect(form).toHaveAttribute('data-invite-mode', 'signin');
  await expect(page.getByLabel('Yeni şifre (tekrar)')).toHaveCount(0);

  // Yanlış şifre: kimlik kanıtlanmadan üyelik oluşmaz
  await page.getByLabel('Şifreniz').fill('Yanlis-Sifre-123');
  await page.getByRole('button', { name: 'Daveti kabul et', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Şifre hatalı.' })).toBeVisible({ timeout: 15_000 });
  expect(await membership(S.org!, S.ids.other)).toBeNull();

  await page.getByLabel('Şifreniz').fill(PASSWORD);
  await page.getByRole('button', { name: 'Daveti kabul et', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Bu hesap başka bir ofise bağlı olduğu için daveti kabul edemiyor.' })).toBeVisible({
    timeout: 15_000,
  });
  expect(await membership(S.org!, S.ids.other)).toBeNull();
  expect(await membership(S.otherOrg!, S.ids.other)).toEqual({ role: 'agent', status: 'active' });
  // Kabul edilemeyen davetli oturum açmış olmaz
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/admin\/giris/);
  await ctx.close();

  // Yönetici tarafı: satır aynı ("Davet bekliyor"); iptal → satır kalkar, koltuk boşalır
  const octx = await freshContext(browser);
  const owner = await octx.newPage();
  await loginOwner(owner);
  await expect(inviteRow(owner, E.other).getByText('Davet bekliyor')).toBeVisible();
  await inviteRow(owner, E.other).getByRole('button', { name: 'İptal et' }).click();
  await owner.getByRole('alertdialog').getByRole('button', { name: 'Daveti iptal et' }).click();
  await expect(inviteRow(owner, E.other)).toHaveCount(0, { timeout: 15_000 });
  expect(await invites(E.other)).toEqual([{ status: 'revoked' }]);
  await expect(owner.getByText('2 aktif kullanıcı / plan sınırı 3')).toBeVisible();
  await expect(owner.getByRole('button', { name: 'Yeni kullanıcı' })).toBeEnabled();
  await octx.close();

  const dead = await freshContext(browser);
  const p2 = await dead.newPage();
  await p2.goto(local(S.otherLink!));
  await expect(p2.getByTestId('invitation-invalid')).toBeVisible({ timeout: 15_000 });
  await dead.close();
});

test('MIE-4: ofissiz mevcut hesap onayı olmadan eklenmez; ret, yeniden davet, yeniden gönderim ve mevcut şifreyle kabul', async ({ browser }) => {
  const octx = await freshContext(browser);
  const owner = await octx.newPage();
  await loginOwner(owner);
  const first = await inviteViaUi(owner, 'Mevcut Hesap', E.orphan, 'editor');
  // Davet açıldı ama mevcut hesap ofise EKLENMEDİ
  expect(await membership(S.org!, S.ids.orphan)).toBeNull();

  // Davetli reddeder
  const d1 = await freshContext(browser);
  const p1 = await d1.newPage();
  await p1.goto(local(first.link));
  await expect(p1.getByTestId('activation-form')).toHaveAttribute('data-invite-mode', 'signin', { timeout: 15_000 });
  await p1.getByRole('button', { name: 'Daveti reddet' }).click();
  await expect(p1.getByTestId('invitation-declined')).toBeVisible({ timeout: 15_000 });
  expect(await membership(S.org!, S.ids.orphan)).toBeNull();
  expect(await invites(E.orphan)).toEqual([{ status: 'declined' }]);
  // Yeni sekme: aynı sayfada yalnız adres parçası (#t=) değişirse belge yeniden yüklenmez
  const p1b = await d1.newPage();
  await p1b.goto(local(first.link));
  await expect(p1b.getByTestId('invitation-invalid')).toBeVisible({ timeout: 15_000 });
  await d1.close();

  // Yeniden davet; ardından yeniden gönderim eski bağlantıyı geçersiz kılar
  await owner.reload();
  await expect(inviteRow(owner, E.orphan)).toHaveCount(0);
  const second = await inviteViaUi(owner, 'Mevcut Hesap', E.orphan, 'editor');
  await owner.reload();
  const before = mails.length;
  await inviteRow(owner, E.orphan).getByRole('button', { name: 'Yeniden gönder' }).click();
  await expect(owner.getByText('yeniden gönderildi', { exact: false }).first()).toBeVisible({ timeout: 15_000 });
  const third = await linkFor(E.orphan, before);
  expect(third).not.toBe(second.link);
  await octx.close();

  const d2 = await freshContext(browser);
  const old = await d2.newPage();
  await old.goto(local(second.link));
  await expect(old.getByTestId('invitation-invalid')).toBeVisible({ timeout: 15_000 });
  await d2.close();

  const d3 = await freshContext(browser);
  const p3 = await d3.newPage();
  await p3.goto(local(third));
  await expect(p3.getByTestId('activation-form')).toHaveAttribute('data-invite-mode', 'signin', { timeout: 15_000 });
  await p3.getByLabel('Şifreniz').fill(PASSWORD);
  await p3.getByRole('button', { name: 'Daveti kabul et', exact: true }).click();
  await p3.waitForURL((u) => u.pathname.startsWith('/admin') && !u.pathname.startsWith('/admin/davet') && !u.pathname.startsWith('/admin/giris'), {
    timeout: 30_000,
  });
  expect(await membership(S.org!, S.ids.orphan)).toEqual({ role: 'editor', status: 'active' });
  expect((await invites(E.orphan)).map((i) => i.status)).toEqual(['declined', 'accepted']);
  await d3.close();
});

test('MIE-5: iki adımlı doğrulaması kurulu hesap daveti yalnız doğrulama koduyla kabul eder', async ({ browser }) => {
  // Hesap + doğrulanmış TOTP (API ile)
  const userId = await account('mfa');
  const api = createClient(url!, anonKey!, opts);
  expect((await api.auth.signInWithPassword({ email: E.mfa, password: PASSWORD })).error).toBeNull();
  const enrolled = await api.auth.mfa.enroll({ factorType: 'totp' });
  expect(enrolled.error).toBeNull();
  const secret = enrolled.data!.totp.secret;
  let t = await freshTotp(secret, -1);
  expect((await api.auth.mfa.challengeAndVerify({ factorId: enrolled.data!.id, code: t.code })).error).toBeNull();
  await api.auth.signOut();

  // Diğer ofisin sahibi davet eder (2 aktif üye, 1 boş koltuk)
  const octx = await freshContext(browser);
  const owner = await octx.newPage();
  await loginOwner(owner, E.otherOwner);
  const sent = await inviteViaUi(owner, 'Dogrulamali Hesap', E.mfa);
  await octx.close();

  const ctx = await freshContext(browser);
  const page = await ctx.newPage();
  await page.goto(local(sent.link));
  const form = page.getByTestId('activation-form');
  await expect(form).toHaveAttribute('data-invite-mode', 'signin', { timeout: 15_000 });
  // Kod alanı şifre doğrulanmadan görünmez (bağlantı tek başına hesabın doğrulama durumunu göstermez)
  await expect(page.getByLabel('Doğrulama kodu')).toHaveCount(0);
  await page.getByLabel('Şifreniz').fill(PASSWORD);
  await page.getByRole('button', { name: 'Daveti kabul et', exact: true }).click();
  await expect(page.getByLabel('Doğrulama kodu')).toBeVisible({ timeout: 15_000 });
  expect(await membership(S.otherOrg!, userId)).toBeNull();
  // Şifre korunur; yanlış kod üyelik oluşturmaz
  await expect(page.getByLabel('Şifreniz')).toHaveValue(PASSWORD);
  await page.getByLabel('Doğrulama kodu').fill('000000');
  await page.getByRole('button', { name: 'Daveti kabul et', exact: true }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Doğrulama kodu hatalı' })).toBeVisible({ timeout: 15_000 });
  expect(await membership(S.otherOrg!, userId)).toBeNull();
  expect((await service!.from('organization_member_invites').select('status').eq('organization_id', S.otherOrg!).eq('email', E.mfa)).data).toEqual([
    { status: 'pending' },
  ]);

  t = await freshTotp(secret, t.counter);
  await page.getByLabel('Doğrulama kodu').fill(t.code);
  await page.getByRole('button', { name: 'Daveti kabul et', exact: true }).click();
  // Üyelik oluştu; panel oturumu yine iki adımlı doğrulama ekranından geçer
  await page.waitForURL((u) => u.pathname.startsWith('/admin/dogrulama'), { timeout: 30_000 });
  expect(await membership(S.otherOrg!, userId)).toEqual({ role: 'agent', status: 'active' });
  await ctx.close();
});
