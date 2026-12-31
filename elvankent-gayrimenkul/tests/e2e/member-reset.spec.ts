import { randomBytes, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { freshTotp } from '../security/totp.mjs';

/**
 * Üye şifre / iki adımlı doğrulama sıfırlama: yetki kuralı uçtan uca (gerçek sunucu eylemleri, sentetik hesaplar).
 *
 * Bulgu: yönetici, aynı ofisteki başka bir yöneticinin doğrulamasını sıfırlayıp geçici şifresini alarak hesabını devralabiliyordu.
 * G-SEC-11: yönetici artık hiçbir şifre görmez. Sıfırlama, hedefin şifresini kimsenin bilmediği değere çevirir (oturumlar kapanır)
 * ve hedefin e-postasına tek kullanımlık şifre belirleme bağlantısı gönderir. Şifre değişikliği bekleyen kullanıcı panelde
 * yalnız Hesabım sayfasını açabilir (diğer sayfalar oraya yönlenir), çıkış yapabilir; şifresini belirleyince serbest kalır.
 * Kural (src/modules/platform/member-reset.ts): hedef yönetici / sahip ise işlemi yalnız sahip, yalnız AAL2 oturumla yapar.
 *
 * Menü, izin verilmeyen satırlarda sıfırlama seçeneklerini göstermez; bu yüzden SUNUCU denetimi "bayat ekran" ile sınanır:
 * sayfa hedef danışmanken açılır (seçenek görünür), hedef arka planda yöneticiye yükseltilir, sonra seçeneğe basılır. Düğmeyi
 * gizlemek güvenlik değildir; reddetmesi gereken sunucudur.
 *
 *   MR-E01  SALDIRI: yönetici → yönetici (doğrulama sıfırlama ve geçici şifre) sunucuda reddedilir; hedefin şifresi, doğrulayıcısı
 *           ve oturumu değişmez; ret denetim kaydına işlemi yapan ve hedef ayrı yazılır. (Düzeltmeden önce bu test KIRMIZIydı.)
 *   MR-E02  yönetici → danışman korunur: doğrulama ve şifre sıfırlama çalışır; şifre ekrana ve eylem yanıtına düşmez; kişiye
 *           bağlantı gider (yenisi eskisini geçersiz kılar); bağlantıyla giren kişi panelde Hesabım'a yönlenir, şifresini
 *           belirleyince panel açılır; hedefin eski oturumu kapanır
 *   MR-E03  yönetici satırında yönetici ve sahip için sıfırlama seçenekleri görünmez
 *   MR-E04  doğrulama koduyla girmemiş (AAL1) sahip → yönetici: reddedilir
 *   MR-E05  AAL2 sahip → yönetici: doğrulama sıfırlanır, şifre yenilenir, eski oturum ve yenileme jetonu geçersiz;
 *           BİLİNEN SINIR: eski erişim jetonu doğrudan API'de süresi dolana kadar çalışır; denetim kaydında şifre yok;
 *           hedef e-postadaki bağlantıyla girer; bayrak açıkken panel sayfaları şifre ekranına yönlenir (döngü yok), çıkış yapılır
 *   MR-E06  sınırlar korunur: başka ofise de üye olan kullanıcı ve platform yöneticisi sahip tarafından da sıfırlanamaz;
 *           başka ofisin üyesi listede hiç görünmez
 *
 *   MR-E07  DOLAYLI SALDIRI: yönetici önce başka bir yöneticinin rolünü DOĞRUDAN API ile danışmana düşürür, sonra "danışmanı"
 *           sıfırlamayı dener → reddedilir (rol geçmişi denetim kaydından okunur). Çıkarılıp danışman olarak yeniden eklenen
 *           eski yönetici de reddedilir. Sahip (AAL2) aynı hedefi sıfırlayabilir.
 *           SINIR (açıkça doğrulanır): rol düşürmenin kendisi bugün veritabanında serbesttir; bu test onu engellenmiş saymaz.
 *   MR-E09  G-SEC-11 M-3: e-posta gidemezse (user.reset_link_failed) üye dışarıda kalmaz: "Bağlantıyı yeniden gönder" aynı
 *           yetki kurallarıyla çalışır (bayat ekranda yöneticiye yükseltilmiş hedef reddedilir; AAL2 sahip gönderir)
 *   M-1 (MR-E05 içinde): bayraklı kullanıcının dışa aktarma ve kişisel veri uçlarına gerçek isteği reddedilir (401); bayrak
 *           kalkınca aynı istek geçer (ret bayraktan kaynaklanır)
 *   MR-E08  geçmişi doğrulanamayan hedef: "eklendi" denetim kaydı olmayan danışman ve rolü BAŞKA ofiste düşürülmüş görünen
 *           danışman, yönetici tarafından sıfırlanamaz (kapalı varsayılan)
 *
 * E-posta: uygulama EMAIL_PROVIDER=resend + RESEND_API_BASE=http://127.0.0.1:4010 ile başlatılır (CI); bu dosya o adreste sahte
 * bir sağlayıcı açar ve gönderilen bağlantıyı yakalar (gerçek e-posta gönderilmez).
 *
 * Gerekli: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, DB_URL (hepsi yerel)
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const dbUrl = process.env.DB_URL;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';
const localDb = !!dbUrl && /@(127\.0\.0\.1|localhost):/.test(dbUrl);
const localApp = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL);
if (process.env.CI && (!url || !anonKey || !serviceKey || !localDb)) {
  throw new Error('CI: MR testleri için Supabase anahtarları ve yerel DB_URL gerekli (sessizce atlanmaz)');
}
test.skip(!url || !anonKey || !serviceKey || !localDb || !localApp, 'Supabase anahtarları, yerel DB_URL ya da yerel sunucu yok');
test.describe.configure({ mode: 'serial' });

const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = url && serviceKey ? createClient(url, serviceKey, opts) : null;
const RUN = randomBytes(3).toString('hex');
const pw = () => `Mr-${randomBytes(8).toString('hex')}-7a`;
const psql = (sql: string) => {
  const r = spawnSync('psql', [dbUrl!, '-X', '-q', '-A', '-t', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout.trim();
};
const count = (sql: string) => Number(psql(sql));

type U = { id: string; email: string; password: string; name: string; secret?: string; counter: number };
type Mail = { to: string[]; subject: string; text: string; html: string; key: string | null };
const mails: Mail[] = [];
/** Bu adreslere gönderim sağlayıcıda kalıcı hatayla (422) reddedilir: "e-posta gidemedi" durumu */
const failing = new Set<string>();
let mailServer: Server | null = null;
const LINK_RE = /https?:\/\/[^\s"<>]+\/admin\/auth\/callback\?token_hash=[^\s"<>]+/;
/** `from` sırasından sonra hedefe giden ilk sıfırlama e-postası ve bağlantısı */
async function resetMailFor(u: U, from: number) {
  await expect.poll(() => mails.slice(from).filter((m) => m.to?.includes(u.email)).length, { timeout: 20_000 }).toBeGreaterThan(0);
  const mail = mails.slice(from).find((m) => m.to.includes(u.email))!;
  const link = LINK_RE.exec(mail.text)?.[0];
  expect(link, 'e-postada şifre belirleme bağlantısı').toBeTruthy();
  expect(mail.key).toMatch(/^member-reset\/[0-9a-f]{32}$/);
  return { mail, link: link!.replace(/^https?:\/\/[^/]+/, '') };
}
/**
 * Sunucu eylemi yanıtlarını toplar (yanıtta şifre olmadığını göstermek için). Gövde ağ katmanında, sayfaya verilmeden ÖNCE
 * alınır: `response` olayından sonra okumak, sayfa ilerleyince gövdeyi kaybedebiliyordu ve o yanıt hiç denetlenmiyordu.
 */
async function captureActionResponses(page: Page): Promise<string[]> {
  const bodies: string[] = [];
  await page.route('**/*', async (route) => {
    const request = route.request();
    if (request.method() !== 'POST' || !request.headers()['next-action']) return route.fallback();
    const response = await route.fetch({ maxRedirects: 0 });
    bodies.push(await response.text());
    await route.fulfill({ response });
  });
  return bodies;
}
/** Bağlantıyı yeni bir tarayıcı bağlamında açar (e-postayı alan kişi) */
async function openLink(browser: Browser, link: string) {
  const ctx = await browser.newContext({ ...test.info().project.use });
  const p = await ctx.newPage();
  await p.goto(link);
  return { ctx, p };
}
const S: { org?: string; other?: string; users: Record<string, U> } = { users: {} };
const created: string[] = [];

async function makeUser(key: string, role: 'owner' | 'admin' | 'agent', org = S.org!): Promise<U> {
  const email = `mr-${RUN}-${key}@example.test`;
  const password = pw();
  const name = `Deneme ${key} ${RUN}`;
  const { data, error } = await service!.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name: name } });
  if (error) throw error;
  created.push(data.user.id);
  await service!.from('profiles').update({ full_name: name }).eq('id', data.user.id);
  const m = await service!.from('organization_members').insert({ organization_id: org, user_id: data.user.id, role, status: 'active' });
  if (m.error) throw m.error;
  S.users[key] = { id: data.user.id, email, password, name, counter: -1 };
  return S.users[key];
}
/** API ile oturum açar (hedefin "başka cihazdaki oturumu") */
async function apiSession(u: U) {
  const client = createClient(url!, anonKey!, opts);
  const { data, error } = await client.auth.signInWithPassword({ email: u.email, password: u.password });
  if (error) throw error;
  return { client, session: data.session! };
}
/** Doğrulanmış TOTP kurar (API ile); sırrı sonraki panel girişleri için saklar */
async function enrollTotp(u: U) {
  const { client } = await apiSession(u);
  const en = await client.auth.mfa.enroll({ factorType: 'totp' });
  if (en.error) throw en.error;
  const t = await freshTotp(en.data.totp.secret, u.counter);
  const v = await client.auth.mfa.challengeAndVerify({ factorId: en.data.id, code: t.code });
  if (v.error) throw v.error;
  u.secret = en.data.totp.secret;
  u.counter = t.counter;
  await client.auth.signOut();
}
const refresh = (token: string) =>
  fetch(`${url}/auth/v1/token?grant_type=refresh_token`, {
    method: 'POST',
    headers: { apikey: anonKey!, 'content-type': 'application/json' },
    body: JSON.stringify({ refresh_token: token }),
  });
const factors = (u: U) => count(`select count(*) from auth.mfa_factors where user_id = '${u.id}' and status = 'verified'`);
const canSignIn = async (u: U, password: string) => !(await createClient(url!, anonKey!, opts).auth.signInWithPassword({ email: u.email, password })).error;
const setRole = (u: U, role: string) =>
  psql(`update public.organization_members set role = '${role}' where organization_id = '${S.org}' and user_id = '${u.id}'`);
const audit = (action: string, target: U) =>
  JSON.parse(
    psql(`select coalesce(json_agg(t), '[]') from (select actor_id, target_id, action, metadata, to_jsonb(a)::text as raw from public.audit_logs a
           where organization_id = '${S.org}' and action = '${action}' and target_id = '${target.id}' order by created_at) t`),
  ) as { actor_id: string; target_id: string; action: string; metadata: Record<string, unknown>; raw: string }[];

async function login(page: Page, u: U) {
  await page.context().clearCookies();
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(u.email);
  await page.getByLabel('Şifre', { exact: true }).fill(u.password);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  if (u.secret) {
    await expect(page).toHaveURL(/\/admin\/dogrulama/);
    const t = await freshTotp(u.secret, u.counter);
    u.counter = t.counter;
    await page.getByLabel('Doğrulama kodu').fill(t.code);
    await page.getByRole('button', { name: 'Doğrula ve devam et' }).click();
  }
  await expect(page).toHaveURL(/\/admin(\/|$)(?!dogrulama|giris)/);
}
const openMenu = async (page: Page, target: U) => {
  await page.getByRole('button', { name: `${target.name} için işlemler` }).click();
};
const RESET_MFA = 'İki adımlı doğrulamayı sıfırla';
const RESET_PW = 'Şifre belirleme bağlantısı gönder';
const CONFIRM_PW = 'Bağlantı gönder';

test.beforeAll(async () => {
  mailServer = createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      let mail: Mail | null = null;
      try {
        mail = { ...(JSON.parse(body || '{}') as Mail), key: (req.headers['idempotency-key'] as string) ?? null };
      } catch {
        // geçersiz gövde yok sayılır
      }
      if (mail?.to?.some((t) => failing.has(t))) {
        res.writeHead(422, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ message: 'reddedildi' }));
        return;
      }
      if (mail) mails.push(mail);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: `mr-${mails.length}` }));
    });
  });
  await new Promise<void>((resolve, reject) => {
    mailServer!.once('error', reject);
    mailServer!.listen(4010, '127.0.0.1', () => resolve());
  });
  S.org = psql("select id from public.organizations where slug = 'elvankent'");
  S.other = psql(`select id from public.organizations where id <> '${S.org}' and status = 'active' order by created_at limit 1`);
  await makeUser('sahip', 'owner'); // AAL2 ile girecek sahip
  await makeUser('sahip2', 'owner'); // doğrulayıcısı olmayan sahip (AAL1)
  await makeUser('yonetici', 'admin'); // saldıran yönetici
  await makeUser('hedef1', 'agent'); // MR-E01: sonradan yöneticiye yükseltilir
  await makeUser('hedef2', 'agent'); // MR-E04
  await makeUser('yonetici2', 'admin'); // MR-E05: sahibin sıfırladığı yönetici
  await makeUser('danisman', 'agent'); // MR-E02
  await makeUser('cokofis', 'agent'); // MR-E06: başka ofise de üye
  await makeUser('platform', 'agent'); // MR-E06: platform yöneticisi
  await makeUser('yonetici3', 'admin'); // MR-E07: rolü düşürülerek hedef alınan yönetici
  await makeUser('yonetici4', 'admin'); // MR-E07: çıkarılıp danışman olarak yeniden eklenen yönetici
  await makeUser('gecmissiz', 'agent'); // MR-E08: "eklendi" kaydı olmayan danışman
  await makeUser('tasinmis', 'agent'); // MR-E08: rolü başka ofiste düşürülmüş görünen danışman
  await makeUser('baglanti', 'agent'); // MR-E09: sıfırlama e-postası gidemeyen danışman
  for (const k of ['sahip', 'hedef1', 'yonetici2', 'danisman', 'yonetici3']) await enrollTotp(S.users[k]);
  // Başka ofise de üyelik: bugün "tek ofis" tetikleyicisi bunu engeller; eskiden oluşmuş kayıtları temsil etmek için
  // tetikleyiciler bu tek satırda devre dışı bırakılır (yalnız yerel sentetik veri).
  if (S.other) {
    psql(`begin; set local session_replication_role = replica;
          insert into public.organization_members (organization_id, user_id, role, status) values ('${S.other}', '${S.users.cokofis.id}', 'agent', 'active'); commit;`);
  }
  const sa = await service!.from('profiles').update({ is_super_admin: true }).eq('id', S.users.platform.id);
  if (sa.error) throw sa.error;
});

test.afterAll(async () => {
  await new Promise<void>((resolve) => (mailServer ? mailServer.close(() => resolve()) : resolve()));
  if (!service) return;
  for (const id of created) {
    psql(`delete from public.organization_members where user_id = '${id}'`);
    await service.auth.admin.deleteUser(id);
  }
});

test('MR-E01 SALDIRI reddedilir: yönetici, yöneticiye yükseltilmiş hedefin doğrulamasını ve şifresini sıfırlayamaz', async ({ page }) => {
  const a = S.users.yonetici;
  const t = S.users.hedef1;
  const victim = await apiSession(t); // hedefin açık oturumu
  await login(page, a);
  await page.goto('/admin/kullanicilar');
  await openMenu(page, t);
  await expect(page.getByRole('menuitem', { name: RESET_MFA })).toBeVisible(); // sayfa açılırken hedef danışmandı
  await page.keyboard.press('Escape');
  setRole(t, 'admin'); // arka planda yöneticiye yükseltildi; ekran bayat

  await openMenu(page, t);
  await page.getByRole('menuitem', { name: RESET_MFA }).click();
  await page.getByRole('button', { name: 'Sıfırla', exact: true }).click();
  await expect(page.getByText('yalnızca ofis sahibi yapabilir')).toBeVisible();
  await expect(page.getByText('Geçici şifre', { exact: true })).toHaveCount(0);
  expect(factors(t)).toBe(1);
  await page.keyboard.press('Escape');

  await openMenu(page, t);
  await page.getByRole('menuitem', { name: RESET_PW }).click();
  await page.getByRole('button', { name: CONFIRM_PW }).click();
  await expect(page.getByText('yalnızca ofis sahibi yapabilir').first()).toBeVisible();
  await expect(page.locator('code.select-all')).toHaveCount(0);

  // Hedef hiçbir şey kaybetmedi: şifresi, doğrulayıcısı ve açık oturumu yerinde
  expect(await canSignIn(t, t.password)).toBe(true);
  expect(factors(t)).toBe(1);
  expect((await refresh(victim.session.refresh_token)).status).toBe(200);
  expect(psql(`select password_change_required from public.profiles where id = '${t.id}'`)).toBe('f');
  // Ret kaydı: işlemi yapan ve hedef ayrı alanlarda, rolleriyle
  const denied = audit('user.reset_denied', t);
  expect(denied.length).toBe(2);
  expect(denied.map((d) => d.metadata.kind).sort()).toEqual(['mfa', 'password']);
  for (const d of denied) {
    expect(d.actor_id).toBe(a.id);
    expect(d.target_id).toBe(t.id);
    expect(d.metadata).toMatchObject({ reason: 'owner_required', actor_role: 'admin', target_role: 'admin', actor_aal: 'aal1' });
  }
  expect(audit('user.mfa_reset', t).length + audit('user.password_reset', t).length).toBe(0);
  expect(mails.filter((m) => m.to?.includes(t.email))).toHaveLength(0);
});

test('MR-E02 yönetici → danışman korunur: sıfırlama bağlantı gönderir, şifre ekrana / yanıta düşmez; bayraklı kişi Hesabım\'a yönlenir', async ({
  page,
  browser,
}) => {
  test.setTimeout(150_000);
  const a = S.users.yonetici;
  const g = S.users.danisman;
  const before = await apiSession(g);
  const actions = await captureActionResponses(page);
  await login(page, a);
  await page.goto('/admin/kullanicilar');
  let from = mails.length;
  await openMenu(page, g);
  await page.getByRole('menuitem', { name: RESET_MFA }).click();
  const captured = actions.length;
  await expect(page.getByText('Kişinin e-posta adresine şifre belirleme bağlantısı gönderilir')).toBeVisible();
  await page.getByRole('button', { name: 'Sıfırla', exact: true }).click();
  await expect(page.getByText('şifre belirleme bağlantısı kişinin e-posta adresine gönderildi').first()).toBeVisible();
  await expect(page.locator('code.select-all')).toHaveCount(0);
  await expect(page.getByText('Geçici şifre', { exact: true })).toHaveCount(0);
  expect(factors(g)).toBe(0);
  expect((await refresh(before.session.refresh_token)).status).not.toBe(200);
  expect(await canSignIn(g, g.password)).toBe(false);
  g.secret = undefined;
  const first = await resetMailFor(g, from);
  expect(first.mail.text).toMatch(/iki adımlı doğrulamanızı sıfırladı/);
  expect(psql(`select password_change_required from public.profiles where id = '${g.id}'`)).toBe('t');
  const ok = audit('user.mfa_reset', g);
  expect(ok.length).toBe(1);
  expect(ok[0].actor_id).toBe(a.id);
  expect(ok[0].metadata).toMatchObject({
    actor_role: 'admin',
    target_role: 'agent',
    mfa: 'ok',
    mfa_factors_deleted: 1,
    password: 'ok',
    recovery_email: 'ok',
    sessions: 'revoked',
    force_change: 'ok',
  });
  expect(ok[0].raw).not.toContain('token_hash');

  // Sayfa yenilenmeden önce doğrulama sıfırlama yanıtının kaydedildiği kesinleşir (aşağıdaki "yanıtta şifre yok" denetimi onu da görsün)
  await expect.poll(() => actions.length).toBeGreaterThan(captured);
  // Şifre sıfırlama (doğrulayıcısı kalmayan danışman için): yeni bağlantı, önceki bağlantı geçersiz
  await page.reload();
  from = mails.length;
  await openMenu(page, g);
  await page.getByRole('menuitem', { name: RESET_PW }).click();
  await expect(page.getByText(`${g.email} adresine tek kullanımlık şifre belirleme bağlantısı gönderilir`)).toBeVisible();
  await page.getByRole('button', { name: CONFIRM_PW }).click();
  await expect(page.getByText('açık oturumları kapatıldı').first()).toBeVisible();
  await expect(page.locator('code.select-all')).toHaveCount(0);
  const second = await resetMailFor(g, from);
  expect(second.link).not.toBe(first.link);
  expect(audit('user.password_reset', g)[0].metadata).toMatchObject({ recovery_email: 'ok', sessions: 'revoked' });
  // Eylem yanıtlarında şifre alanı yok
  await expect.poll(() => actions.length).toBeGreaterThanOrEqual(2);
  for (const body of actions) expect(body).not.toMatch(/temporaryPassword/);

  const stale = await openLink(browser, first.link);
  await expect(stale.p).toHaveURL(/\/admin\/sifremi-unuttum\?hata=gecersiz/);
  await stale.ctx.close();

  // Kişi bağlantıyla girer; bayrak açıkken panel sayfaları Hesabım'a yönlenir (Hesabım'ın kendisi açılır, döngü yok)
  const { ctx, p } = await openLink(browser, second.link);
  await expect(p).toHaveURL(/\/admin\/sifre-yenile/);
  for (const path of ['/admin/bugun', '/admin/ilanlar', '/admin/kurulum', '/admin']) {
    await p.goto(path);
    await expect(p, path).toHaveURL(/\/admin\/hesap\?sifre=degistir$/);
  }
  await expect(p.getByRole('alert').filter({ hasText: 'şifre değişikliği gerekiyor' })).toBeVisible();
  const own = pw();
  const beforeChange = mails.length;
  await p.getByLabel('Yeni şifre', { exact: true }).fill(own);
  await p.getByLabel('Yeni şifre (tekrar)').fill(own);
  await p.getByRole('button', { name: 'Şifreyi kaydet' }).click();
  await expect(p.getByText('Şifreniz güncellendi', { exact: false })).toBeVisible({ timeout: 15_000 });
  // Bilgi e-postası: yalnız bu kişiye, bağlantısız ve şifresiz
  const info = () => mails.slice(beforeChange).filter((m) => m.subject === 'Hesap şifreniz değiştirildi');
  await expect.poll(() => info().map((m) => m.to), { timeout: 20_000 }).toEqual([[g.email]]);
  expect(info()[0].text + info()[0].html).not.toMatch(/https?:|href/);
  expect(info()[0].text + info()[0].html).not.toContain(own);
  expect(psql(`select password_change_required from public.profiles where id = '${g.id}'`)).toBe('f');
  // Uyarı şifre değişince hemen kalkar; aynı adres (?sifre=degistir) yeniden açılınca da geri gelmez
  await expect(p.getByRole('alert').filter({ hasText: 'şifre değişikliği gerekiyor' })).toHaveCount(0);
  await p.goto('/admin/hesap?sifre=degistir');
  await expect(p.getByRole('heading', { name: 'Hesabım' })).toBeVisible();
  await expect(p.getByRole('alert').filter({ hasText: 'şifre değişikliği gerekiyor' })).toHaveCount(0);
  await p.goto('/admin/ilanlar');
  await expect(p).toHaveURL(/\/admin\/ilanlar/);
  await ctx.close();
  g.password = own;
  expect(await canSignIn(g, own)).toBe(true);
});

test('MR-E03 yönetici, yönetici ve sahip satırlarında sıfırlama seçeneklerini görmez; danışman satırında görür', async ({ page }) => {
  await login(page, S.users.yonetici);
  await page.goto('/admin/kullanicilar');
  // G-3: başka bir yöneticinin satırı yöneticiye kilitlidir (rol, durum, çıkarma ve sıfırlama yalnız sahibindir): işlem düğmesi yok
  await expect(page.getByRole('row').filter({ hasText: S.users.yonetici2.name })).toBeVisible();
  await expect(page.getByRole('button', { name: `${S.users.yonetici2.name} için işlemler` })).toHaveCount(0);
  // Sahip satırı yöneticiye zaten kilitlidir (işlem düğmesi yok)
  await expect(page.getByRole('button', { name: `${S.users.sahip.name} için işlemler` })).toHaveCount(0);
  await openMenu(page, S.users.hedef2);
  await expect(page.getByRole('menuitem', { name: RESET_PW })).toBeVisible();
});

test('MR-E04 doğrulama koduyla girmemiş (AAL1) sahip, yöneticiyi sıfırlayamaz', async ({ page }) => {
  const o = S.users.sahip2;
  const t = S.users.hedef2;
  await login(page, o);
  await page.goto('/admin/kullanicilar');
  await openMenu(page, t);
  await expect(page.getByRole('menuitem', { name: RESET_PW })).toBeVisible();
  await page.keyboard.press('Escape');
  setRole(t, 'admin');
  await openMenu(page, t);
  await page.getByRole('menuitem', { name: RESET_PW }).click();
  await page.getByRole('button', { name: CONFIRM_PW }).click();
  await expect(page.getByText('iki adımlı doğrulama koduyla açmış olmanız gerekir')).toBeVisible();
  await expect(page.locator('code.select-all')).toHaveCount(0);
  expect(await canSignIn(t, t.password)).toBe(true);
  const denied = audit('user.reset_denied', t);
  expect(denied.length).toBe(1);
  expect(denied[0].metadata).toMatchObject({ reason: 'mfa_required', actor_role: 'owner', target_role: 'admin', actor_aal: 'aal1', kind: 'password' });
  // Sayfa yenilenince seçenek de kaybolur
  await page.reload();
  await openMenu(page, t);
  await expect(page.getByRole('menuitem', { name: RESET_PW })).toHaveCount(0);
});

test('MR-E05 AAL2 sahip → yönetici: doğrulama sıfırlanır, şifre yenilenir, oturumlar kapanır; bilinen sınır açıkça doğrulanır', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const o = S.users.sahip;
  const b = S.users.yonetici2;
  const before = await apiSession(b);
  await login(page, o); // doğrulama koduyla (AAL2)
  await page.goto('/admin/kullanicilar');
  await openMenu(page, b);
  await page.getByRole('menuitem', { name: RESET_MFA }).click();
  await expect(page.getByText('şifresi de yenilenir ve açık oturumları kapatılır')).toBeVisible();
  const from = mails.length;
  await page.getByRole('button', { name: 'Sıfırla', exact: true }).click();
  await expect(page.getByText('şifre belirleme bağlantısı kişinin e-posta adresine gönderildi').first()).toBeVisible();
  await expect(page.locator('code.select-all')).toHaveCount(0);
  const { mail, link } = await resetMailFor(b, from);

  expect(factors(b)).toBe(0);
  expect(count(`select count(*) from auth.sessions where user_id = '${b.id}'`)).toBe(0);
  expect((await refresh(before.session.refresh_token)).status).not.toBe(200);
  expect((await createClient(url!, anonKey!, opts).auth.getUser(before.session.access_token)).error).toBeTruthy();
  expect(await canSignIn(b, b.password)).toBe(false);
  expect(psql(`select password_change_required from public.profiles where id = '${b.id}'`)).toBe('t');
  // BİLİNEN SINIR: eski erişim jetonu, süresi dolana kadar veritabanı API'sinde doğrudan çalışır (tam iptal değildir)
  const direct = await fetch(`${url}/rest/v1/profiles?select=id&id=eq.${b.id}`, {
    headers: { apikey: anonKey!, authorization: `Bearer ${before.session.access_token}` },
  });
  expect(direct.status, 'bilinen sınır: eski erişim jetonu doğrudan API çağrısında kabul ediliyor').toBe(200);

  const ok = audit('user.mfa_reset', b);
  expect(ok.length).toBe(1);
  expect(ok[0].actor_id).toBe(o.id);
  expect(ok[0].target_id).toBe(b.id);
  expect(ok[0].metadata).toMatchObject({
    kind: 'mfa',
    actor_role: 'owner',
    target_role: 'admin',
    actor_aal: 'aal2',
    mfa: 'ok',
    mfa_factors_found: 1,
    mfa_factors_deleted: 1,
    force_change: 'ok',
    password: 'ok',
    recovery_email: 'ok',
    sessions: 'revoked',
  });
  const tokenHash = new URL(link, baseURL).searchParams.get('token_hash')!;
  expect(ok[0].raw).not.toContain(tokenHash);
  expect(count(`select count(*) from public.audit_logs where organization_id = '${S.org}' and to_jsonb(audit_logs)::text like '%${tokenHash}%'`)).toBe(0);
  expect(mail.subject).not.toMatch(/token|http/i);

  // Hedef e-postadaki bağlantıyla girer: doğrulama kodu istenmez (faktör yok). Bayrak açıkken panel sayfaları şifre
  // ekranına yönlenir; Hesabım açılır (döngü yok); kişi çıkış yapabilir (kilitlenmez)
  b.secret = undefined;
  const { ctx, p } = await openLink(browser, link);
  await expect(p).toHaveURL(/\/admin\/sifre-yenile/);
  for (const path of ['/admin/kullanicilar', '/admin/talepler', '/admin/ayarlar']) {
    await p.goto(path);
    await expect(p, path).toHaveURL(/\/admin\/hesap\?sifre=degistir$/);
  }
  await expect(p.getByRole('heading', { name: 'Hesabım' })).toBeVisible();

  // M-1: bayraklı oturumla dışa aktarma ve kişisel veri uçlarına GERÇEK istek reddedilir (getOrgContext kapısı)
  const customer = psql(`select coalesce((select id::text from public.customers where organization_id = '${S.org}' and deleted_at is null limit 1), '')`);
  const personal = `/api/admin/musteriler/${customer || randomUUID()}/kisisel-veri`;
  for (const path of ['/api/admin/export/musteriler?format=json', '/api/admin/export/ilanlar', personal, '/api/admin/bildirimler']) {
    expect((await p.request.get(path)).status(), path).toBe(401);
  }
  // Karşılaştırma: aynı oturumda bayrak kalkınca aynı istekler geçer (ret yalnız bayraktan); bayrak geri konur
  psql(`update public.profiles set password_change_required = false where id = '${b.id}'`);
  expect((await p.request.get('/api/admin/export/musteriler?format=json')).status()).toBe(200);
  // Kişisel veri: kapıdan geçer (401 değil); müşteri yoksa ya da paket CRM dışıysa uç 404 döner
  expect([200, 404]).toContain((await p.request.get(personal)).status());
  psql(`update public.profiles set password_change_required = true where id = '${b.id}'`);
  expect((await p.request.get('/api/admin/export/musteriler?format=json')).status()).toBe(401);

  await p.getByRole('button', { name: 'Hesap menüsü' }).first().click();
  await p.getByRole('menuitem', { name: /Çıkış yap/ }).click();
  await expect(p).toHaveURL(/\/admin\/giris/);
  await p.goto('/admin/hesap');
  await expect(p).toHaveURL(/\/admin\/giris/);
  await ctx.close();
  expect(psql(`select password_change_required from public.profiles where id = '${b.id}'`)).toBe('t');
});

test('MR-E06 sınırlar: başka ofise de üye olan kullanıcı ve platform yöneticisi sahip tarafından da sıfırlanamaz; başka ofisin üyesi listede yok', async ({
  page,
}) => {
  test.setTimeout(150_000);
  const o = S.users.sahip;
  await login(page, o);
  await page.goto('/admin/kullanicilar');
  for (const key of ['cokofis', 'platform'] as const) {
    const t = S.users[key];
    if (key === 'cokofis' && !S.other) continue;
    await openMenu(page, t);
    await page.getByRole('menuitem', { name: RESET_PW }).click();
    await page.getByRole('button', { name: CONFIRM_PW }).click();
    await expect(page.getByText('başka bir ofiste de kayıtlı').first()).toBeVisible();
    await expect(page.locator('code.select-all')).toHaveCount(0);
    expect(await canSignIn(t, t.password)).toBe(true);
    await page.keyboard.press('Escape');
    await page.reload();
  }
  // Başka ofisin üyesi bu listede hiç yoktur (eylem de üyeliği bu ofiste arar: loadMember)
  if (S.other) {
    const foreign = psql(`select coalesce((select p.full_name from public.organization_members m join public.profiles p on p.id = m.user_id
                           where m.organization_id = '${S.other}' and m.user_id not in (select user_id from public.organization_members where organization_id = '${S.org}')
                             and p.full_name is not null limit 1), '')`);
    if (foreign) await expect(page.getByRole('button', { name: `${foreign} için işlemler` })).toHaveCount(0);
  }
});

test('MR-E07 DOLAYLI SALDIRI reddedilir: yönetici başka yöneticiyi düşüremez / çıkaramaz; rolü düşmüş ya da yeniden eklenmiş eski yönetici de yönetici tarafından sıfırlanamaz', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const a = S.users.yonetici;
  const b = S.users.yonetici3;
  const c = S.users.yonetici4;
  const victim = await apiSession(b);

  // 1. adım (saldırganın kendi oturumuyla, sunucu eylemi olmadan): B'nin rolünü düşürme ve C'yi çıkarma denemesi.
  // G-3 (organization_members_admin_guard): yönetici başka bir yöneticinin rolünü değiştiremez, onu çıkaramaz.
  const attacker = await apiSession(a);
  const demote = await attacker.client.from('organization_members').update({ role: 'agent' }).eq('organization_id', S.org!).eq('user_id', b.id).select('role');
  expect(demote.error?.message).toBe('admin_peer_forbidden');
  const remove = await attacker.client.from('organization_members').delete().eq('organization_id', S.org!).eq('user_id', c.id).select('user_id');
  expect(remove.error?.message).toBe('admin_peer_forbidden');
  expect(psql(`select string_agg(role::text, ',') from public.organization_members where organization_id = '${S.org}' and user_id in ('${b.id}', '${c.id}')`)).toBe('admin,admin');

  // Derinlemesine savunma: rol başka bir yolla (sahip kararı, sistem işlemi) düşmüş ya da üyelik yeniden kurulmuş olsa bile
  // eski yönetici, yönetici tarafından sıfırlanamaz (rol geçmişi kuralı).
  psql(`update public.organization_members set role = 'agent' where organization_id = '${S.org}' and user_id = '${b.id}'`);
  psql(`delete from public.organization_members where organization_id = '${S.org}' and user_id = '${c.id}'`);
  psql(`insert into public.organization_members (organization_id, user_id, role, status) values ('${S.org}', '${c.id}', 'agent', 'active')`);

  // 2. adım: "danışman" görünen eski yöneticileri sıfırlamayı dene
  await login(page, a);
  await page.goto('/admin/kullanicilar');
  for (const [t, hasMfa] of [
    [b, true],
    [c, false],
  ] as const) {
    if (hasMfa) {
      await openMenu(page, t);
      await page.getByRole('menuitem', { name: RESET_MFA }).click();
      await page.getByRole('button', { name: 'Sıfırla', exact: true }).click();
      await expect(page.getByText('yalnızca ofis sahibi yapabilir').first()).toBeVisible();
      await page.keyboard.press('Escape');
      await page.reload();
    }
    await openMenu(page, t);
    await page.getByRole('menuitem', { name: RESET_PW }).click();
    await page.getByRole('button', { name: CONFIRM_PW }).click();
    await expect(page.getByText('yalnızca ofis sahibi yapabilir').first()).toBeVisible();
    await expect(page.locator('code.select-all')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.reload();
    expect(await canSignIn(t, t.password)).toBe(true);
    const denied = audit('user.reset_denied', t);
    expect(denied.length).toBe(hasMfa ? 2 : 1);
    for (const d of denied) {
      expect(d.actor_id).toBe(a.id);
      expect(d.metadata).toMatchObject({ reason: 'owner_required', actor_role: 'admin', target_role: 'agent', target_was_privileged: true });
    }
  }
  // B hiçbir şey kaybetmedi: doğrulayıcısı ve açık oturumu yerinde
  expect(factors(b)).toBe(1);
  expect((await refresh(victim.session.refresh_token)).status).toBe(200);

  // Sahip (AAL2) aynı hedefi sıfırlayabilir: kural yetkiyi kaldırmaz, sahibe bırakır
  await login(page, S.users.sahip);
  await page.goto('/admin/kullanicilar');
  const from = mails.length;
  await openMenu(page, c);
  await page.getByRole('menuitem', { name: RESET_PW }).click();
  await page.getByRole('button', { name: CONFIRM_PW }).click();
  await expect(page.getByText('açık oturumları kapatıldı').first()).toBeVisible();
  await expect(page.locator('code.select-all')).toHaveCount(0);
  await resetMailFor(c, from);
  expect(await canSignIn(c, c.password)).toBe(false);
  const ok = audit('user.password_reset', c);
  expect(ok.length).toBe(1);
  expect(ok[0].metadata).toMatchObject({
    actor_role: 'owner',
    target_role: 'agent',
    target_was_privileged: true,
    actor_aal: 'aal2',
    sessions: 'revoked',
    recovery_email: 'ok',
  });
});

test('MR-E08 geçmişi doğrulanamayan hedef yönetici tarafından sıfırlanamaz: "eklendi" kaydı yok / rol başka ofiste düşürülmüş', async ({ page }) => {
  test.setTimeout(120_000);
  const a = S.users.yonetici;
  const g = S.users.gecmissiz;
  const m = S.users.tasinmis;
  // "Eklendi" kaydı olmayan üye: tetikleyiciden önce açılmış ya da saklama süresi dolmuş kaydı temsil eder (yalnız yerel sentetik veri)
  psql(`delete from public.audit_logs where target_id = '${g.id}' and action like 'member.%'`);
  // Üyelik satırı başka ofise taşınıp rolü orada düşürülmüş, sonra geri taşınmış üye: düşürme kaydı diğer ofise yazılmıştır
  if (S.other) {
    psql(`insert into public.audit_logs (organization_id, actor_id, action, target_type, target_id, metadata)
          values ('${S.other}', null, 'member.role_changed', 'user', '${m.id}', '{"from":"admin","to":"agent"}')`);
  }
  await login(page, a);
  await page.goto('/admin/kullanicilar');
  for (const t of S.other ? [g, m] : [g]) {
    await openMenu(page, t);
    await page.getByRole('menuitem', { name: RESET_PW }).click();
    await page.getByRole('button', { name: CONFIRM_PW }).click();
    await expect(page.getByText('yalnızca ofis sahibi yapabilir').first()).toBeVisible();
    await expect(page.locator('code.select-all')).toHaveCount(0);
    expect(await canSignIn(t, t.password)).toBe(true);
    const denied = audit('user.reset_denied', t);
    expect(denied.length).toBe(1);
    expect(denied[0].metadata).toMatchObject({ reason: 'owner_required', actor_role: 'admin', target_role: 'agent', target_was_privileged: true });
    await page.keyboard.press('Escape');
    await page.reload();
  }
});

test('MR-E09 M-3 e-posta gidemezse üye dışarıda kalmaz: bağlantı yeniden gönderilir; yeniden gönderim aynı yetki kurallarıyla', async ({ page, browser }) => {
  test.setTimeout(150_000);
  const a = S.users.yonetici;
  const t = S.users.baglanti;
  failing.add(t.email);
  await login(page, a);
  await page.goto('/admin/kullanicilar');
  await openMenu(page, t);
  await expect(page.getByRole('menuitem', { name: 'Bağlantıyı yeniden gönder' })).toHaveCount(0); // bayrak yokken seçenek yok
  await page.getByRole('menuitem', { name: RESET_PW }).click();
  await page.getByRole('button', { name: CONFIRM_PW }).click();
  await expect(page.getByText('bağlantısı e-postayla gönderilemedi').first()).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press('Escape');
  // Şifre değişti, oturumlar kapandı, bağlantı gitmedi: yarım durum ayrı olay
  expect(await canSignIn(t, t.password)).toBe(false);
  expect(psql(`select password_change_required from public.profiles where id = '${t.id}'`)).toBe('t');
  expect(audit('user.reset_link_failed', t).length).toBe(1);
  expect(audit('user.reset_link_failed', t)[0].metadata).toMatchObject({ password: 'ok', sessions: 'revoked', recovery_email: 'failed' });
  expect(mails.filter((m) => m.to?.includes(t.email))).toHaveLength(0);

  // Listede seçenek görünür (sayfa açılırken hedef danışman). Hedef arka planda yöneticiye yükseltilir: sunucu reddeder
  await page.reload();
  await openMenu(page, t);
  await expect(page.getByRole('menuitem', { name: 'Bağlantıyı yeniden gönder' })).toBeVisible();
  await page.keyboard.press('Escape');
  setRole(t, 'admin');
  failing.delete(t.email);
  await openMenu(page, t);
  await page.getByRole('menuitem', { name: 'Bağlantıyı yeniden gönder' }).click();
  await expect(page.getByText('yalnızca ofis sahibi yapabilir').first()).toBeVisible();
  expect(mails.filter((m) => m.to?.includes(t.email))).toHaveLength(0);
  const denied = audit('user.reset_denied', t);
  expect(denied.at(-1)!.metadata).toMatchObject({ kind: 'link', reason: 'owner_required', actor_role: 'admin', target_role: 'admin' });

  // AAL2 sahip yeniden gönderir: e-posta gider, bağlantı açılır (kişi hesabına geri döner)
  await login(page, S.users.sahip);
  await page.goto('/admin/kullanicilar');
  const from = mails.length;
  await openMenu(page, t);
  await page.getByRole('menuitem', { name: 'Bağlantıyı yeniden gönder' }).click();
  await expect(page.getByText('bağlantısı yeniden gönderildi').first()).toBeVisible();
  const { link } = await resetMailFor(t, from);
  const resent = audit('user.reset_link_resent', t);
  expect(resent.length).toBe(1);
  expect(resent[0].actor_id).toBe(S.users.sahip.id);
  expect(resent[0].metadata).toMatchObject({ kind: 'link', actor_role: 'owner', target_role: 'admin', actor_aal: 'aal2', recovery_email: 'ok' });
  const { ctx, p } = await openLink(browser, link);
  await expect(p).toHaveURL(/\/admin\/sifre-yenile/);
  await ctx.close();
});
