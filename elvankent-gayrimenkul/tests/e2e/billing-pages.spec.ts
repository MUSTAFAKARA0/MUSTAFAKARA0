import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, test, type Page } from '@playwright/test';
import { ofisSilSql } from '../support/ofis-temizle.mjs';
import { freePrefix } from '../support/org-prefix.mjs';
import { addMonthsDay, istanbulDay, istanbulDayPlus } from '../../src/modules/billing/istanbul-day';
import { freshTotp } from '../security/totp.mjs';

/**
 * P6-2 · Ödeme ekranları uçtan uca (sahte sağlayıcı GEREKMEZ; çevrimiçi ödeme kapalı, varsayılan manual sürücü).
 *
 *  ABO-1  Ofis sahibi: Ayarlar › Plan ve kullanım bağlantısıyla /admin/abonelik; durum kartı, paket karşılaştırma (fiyat yoksa
 *         "Teklif alın"), "Çevrimiçi ödeme alınmıyor — iletişime geçin".
 *  ABO-2  Fatura bilgisi: geçersiz VKN alan hatası; geçerli TCKN kaydedilir ve yalnız maskeli gösterilir (sayfada tam numara yok).
 *  ABO-3  billing.manage olmayan yönetici: bağlantı yok, adres yetkisiz sayfasına gider.
 *  PAY-1  Süper yönetici (aal2): organizasyon › Ödemeler › "Dönemi uzat"; olay listede; /platform/odemeler genel liste, süzgeç
 *         ve ödeme modu kartı (manual, kapalı; açma düğmesi yok).
 *
 *  PAY-4  Elle uzatma: tür önceden seçili değil; havalede tutar ve ödeme tarihi zorunlu, IBAN reddedilir, "kişisel bilgi yazmayın"
 *         uyarısı görünür; ücretsize dönünce tutar sorulmaz ve gönderilmez; "Ödeme alındı" süzgeci yalnız havaleyi getirir.
 *  PAY-5  Düzeltme: özgün kayıt durur, düzeltme kim / ne zaman / neden ile altına eklenir, dönem değişmez; arada düzeltilmişse
 *         çakışma söylenir; ofis sahibi geçerli tutarı görür, düzeltmeyi ne abonelik sayfasında ne işlem kayıtlarında görür.
 *  PAY-6  extension_type geçişi yoksa uzatma kapalıdır ve nedeni yazar (yalnız geçişsiz yerel veritabanında).
 *
 *  PAY-2  Plan ataması: denemede yalnız paket değişince bitiş korunur; "+1 ay" mevcut bitişten sayar; geriye tarih onay ister.
 *         Dönemi ileri alan atama ve deneme bitişi "ücretsiz / havaleyle ödendi" seçimi ister ve aynı kaydı yazar; geri alan sormaz.
 *         payment_refund geçişi yoksa ileri alma kapalıdır ve nedeni yazar.
 *  PAY-7  İade: tutar ve tarih zorunlu, toplam ödemeyi aşamaz, dönem değişmez; düzeltme ve geçersiz sayma ayrı kayıttır; ofis yalnız
 *         geçerli tutarı ve tarihi görür, işlem kaydında yönetici yerine "KARAYS" yazar; konsolda gerçek ad kalır.
 *  PAY-2b Ekran açıkken abonelik ödenmişe geçerse paket değişikliği yazılmaz, nedeni açıklanır; ödenmiş dönem kalır.
 *  PAY-9  Etkin aboneliği olmayan ofiste "Ödeme gecikmiş" seçilince ek süre verilmeyebileceği yazar; öteki durumlarda yazmaz.
 *  PAY-8  Gecikmedeki ofiste "Ödeme gecikmiş" yeniden atanınca ek sürenin ilk başlangıcı korunur; geçiş yoksa kapalıdır.
 *  PAY-3  Hesap durumu: askıya alma onay penceresi olmadan uygulanmaz; vazgeçince seçim ve veritabanı değişmez.
 *
 * Kendi geçici kiracısını ve kullanıcılarını oluşturur, sonunda siler. Platform bayraklarına dokunmaz: süper yönetici
 * gerçek kullanıcı gibi TOTP kurar ve kodla aal2'ye yükselir. Yalnız yerel sunucu.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const baseURL = process.env.E2E_BASE_URL || 'http://localhost:3000';

test.describe.configure({ mode: 'serial' });
test.skip(!url || !serviceKey || !anonKey, 'Supabase anahtarları tanımlı değil');
test.skip(!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(baseURL), 'Yalnızca yerel sunucuya karşı çalışır');

const RUN = randomBytes(3).toString('hex');
const PASSWORD = `Abo-${randomBytes(6).toString('hex')}-7c`;
const opts = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const service = url && serviceKey ? createClient(url, serviceKey, opts) : null;
const dbUrl = process.env.DB_URL;
const localDb = !!dbUrl && /^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl);
if (process.env.CI && !localDb) throw new Error('CI: yerel DB_URL gerekli (uzatması olan ofis API\'den silinemez)');
test.skip(!localDb, 'DB_URL yerel değil / yok');
const psql = (sql: string) => execFileSync('psql', [dbUrl!, '-X', '-q', '-v', 'ON_ERROR_STOP=1'], { input: sql, encoding: 'utf8' });
const S: { orgId?: string; users: { id: string; email: string; role: string }[]; secret?: string; counter: number; pxReady: boolean; typeReady: boolean; refundReady: boolean } = { users: [], counter: -1, pxReady: true, typeReady: true, refundReady: true };
const emailOf = (role: string) => S.users.find((u) => u.role === role)!.email;

async function makeUser(role: string) {
  const email = `abo-${RUN}-${role}@example.test`;
  const { data, error } = await service!.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true, user_metadata: { full_name: `Abonelik ${role}` } });
  if (error) throw error;
  S.users.push({ id: data.user.id, email, role });
  return data.user.id;
}

test.beforeAll(async () => {
  const org = await service!.from('organizations').insert({ slug: `abo-${RUN}`, name: `Abonelik E2E ${RUN}`, reference_prefix: await freePrefix(service!, 'A'), status: 'active' }).select('id').single();
  if (org.error) throw org.error;
  S.orgId = org.data.id;
  await service!.from('organization_settings').insert({ organization_id: S.orgId, display_name: `Abonelik Ofisi ${RUN}`, address_city: 'Ankara', service_area: 'Ankara' });
  const sub = await service!.from('subscriptions').insert({ organization_id: S.orgId, plan_id: 'profesyonel', status: 'active', renewal_at: new Date(Date.now() + 20 * 86_400_000).toISOString() });
  if (sub.error) throw sub.error;
  for (const role of ['owner', 'admin'] as const) {
    const id = await makeUser(role);
    const m = await service!.from('organization_members').insert({ organization_id: S.orgId, user_id: id, role, status: 'active' });
    if (m.error) throw m.error;
  }
  // Süper yönetici: TOTP faktörü önceden kurulur (tarayıcıda yalnız kod girilir)
  const adminId = await makeUser('platform');
  const up = await service!.from('profiles').update({ is_super_admin: true }).eq('id', adminId);
  if (up.error) throw up.error;
  const client = createClient(url!, anonKey!, opts);
  const si = await client.auth.signInWithPassword({ email: emailOf('platform'), password: PASSWORD });
  if (si.error) throw si.error;
  const enroll = await client.auth.mfa.enroll({ factorType: 'totp', friendlyName: `abo-${RUN}` });
  if (enroll.error) throw enroll.error;
  const first = await freshTotp(enroll.data.totp.secret);
  const v = await client.auth.mfa.challengeAndVerify({ factorId: enroll.data.id, code: first.code });
  if (v.error) throw v.error;
  S.secret = enroll.data.totp.secret;
  S.counter = first.counter;
  const probe = await service!.rpc('platform_extend_subscription', { p_org: S.orgId, p_period_end: new Date(Date.now() + 86_400_000).toISOString() });
  S.pxReady = probe.error?.code !== 'PGRST202';
  const typed = await service!.rpc('platform_extend_subscription_typed', { p_org: S.orgId, p_period_end: new Date(Date.now() + 86_400_000).toISOString(), p_type: 'free' });
  S.typeReady = typed.error?.code !== 'PGRST202';
  if (!S.typeReady && process.env.CI) throw new Error('CI: extension_type geçişi uygulanmamış');
  S.refundReady = (await service!.from('subscription_extension_refunds').select('id').limit(1)).error === null;
  if (!S.refundReady && process.env.CI) throw new Error('CI: payment_refund geçişi uygulanmamış');
});

test.afterAll(async () => {
  if (!service) return;
  if (S.orgId) {
    await service.from('audit_logs').delete().eq('organization_id', S.orgId);
    psql(ofisSilSql([S.orgId]));
  }
  for (const u of S.users) await service.auth.admin.deleteUser(u.id);
});

async function officeLogin(page: Page, role: string) {
  await page.goto('/admin/giris');
  await page.getByLabel('E-posta').fill(emailOf(role));
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).not.toHaveURL(/\/giris/);
}

async function platformLogin(page: Page) {
  await page.goto('/platform/giris');
  await page.getByLabel('E-posta').fill(emailOf('platform'));
  await page.getByLabel('Şifre', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Giriş yap' }).click();
  await expect(page).toHaveURL(/\/admin\/dogrulama/);
  const next = await freshTotp(S.secret!, S.counter);
  S.counter = next.counter;
  await page.getByLabel('Doğrulama kodu').fill(next.code);
  await page.getByRole('button', { name: 'Doğrula ve devam et' }).click();
  await expect(page).toHaveURL(/\/platform/);
}

test('ABO-1: sahip Ayarlar bağlantısıyla abonelik sayfasına gider; durum, paketler, ödeme kapalı metni', async ({ page }) => {
  await officeLogin(page, 'owner');
  await page.goto('/admin/ayarlar');
  await page.getByRole('link', { name: /Abonelik, fatura bilgisi ve ödeme geçmişi/ }).click();
  await expect(page).toHaveURL(/\/admin\/abonelik$/);
  await expect(page.getByRole('heading', { name: 'Abonelik', level: 1 })).toBeVisible();
  const status = page.getByTestId('subscription-status');
  await expect(status).toContainText('Aktif');
  await expect(status.locator('[data-renewal]')).not.toHaveText('—');
  const cards = page.getByTestId('plan-compare').locator('li[data-plan]');
  expect(await cards.count()).toBeGreaterThan(0);
  for (const price of await cards.locator('[data-price]').allInnerTexts()) expect(price).toMatch(/^(Teklif alın|.+ \/ ay)$/);
  await expect(page.locator('li[data-plan="profesyonel"]')).toHaveAttribute('data-current', 'true');
  await expect(page.locator('[data-online-payments="closed"]')).toContainText('Çevrimiçi ödeme alınmıyor — iletişime geçin');
  // G-06: KARAYS iletişim yolları yalnız konsolda kayıtlıysa görünür (uydurma bilgi yok)
  const profile = await service!.rpc('public_platform_profile');
  const p = profile.data?.[0] as { contact_email: string | null; contact_phone: string | null; whatsapp: string | null } | undefined;
  await expect(page.getByTestId('platform-contact')).toHaveCount(p?.contact_email || p?.contact_phone || p?.whatsapp ? 1 : 0);
  if (p?.contact_email) await expect(page.getByTestId('platform-contact').getByRole('link', { name: p.contact_email })).toHaveAttribute('href', `mailto:${p.contact_email}`);
});

test('ABO-2: fatura bilgisi: geçersiz VKN hatası; TCKN kaydedilir ve yalnız maskeli gösterilir', async ({ page }) => {
  await officeLogin(page, 'owner');
  await page.goto('/admin/abonelik');
  const form = page.getByTestId('billing-profile-form');
  await form.getByLabel('Ünvan / ad soyad').fill(`Abonelik Test ${RUN}`);
  await form.getByLabel('VKN').fill('123');
  await form.getByLabel('Fatura e-postası').fill(`fatura-${RUN}@example.test`);
  await form.getByLabel('Açık adres').fill('Test Mah. Deneme Sk. No 5');
  await form.getByRole('button', { name: 'Kaydet' }).click();
  await expect(form.getByText('VKN 10 haneli olmalıdır.')).toBeVisible();
  await form.getByLabel('Numara türü').selectOption('tckn');
  await form.getByLabel('TCKN').fill('10000000146');
  await form.getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Fatura bilgisi kaydedildi.')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('billing-profile-form').getByLabel('TCKN')).toHaveValue('');
  await expect(page.getByText(/Kayıtlı: 10•••••••46/)).toBeVisible();
  expect(await page.content()).not.toContain('10000000146');
  // Boş bırakılan TCKN korunur
  await page.getByTestId('billing-profile-form').locator('#bp-city').fill('Ankara');
  await page.getByTestId('billing-profile-form').getByRole('button', { name: 'Kaydet' }).click();
  await expect(page.getByText('Fatura bilgisi kaydedildi.').first()).toBeVisible();
  const row = await service!.from('org_billing_profiles').select('tax_kind, tax_number, city').eq('organization_id', S.orgId!).single();
  expect(row.data).toEqual({ tax_kind: 'tckn', tax_number: '10000000146', city: 'Ankara' });
});

test('ABO-3: billing.manage olmayan yönetici bağlantıyı görmez, sayfaya giremez', async ({ page }) => {
  await officeLogin(page, 'admin');
  await page.goto('/admin/ayarlar');
  await expect(page.locator('#plan-ve-kullanim')).toBeVisible();
  await expect(page.getByRole('link', { name: /Abonelik, fatura bilgisi/ })).toHaveCount(0);
  await page.goto('/admin/abonelik');
  await expect(page).toHaveURL(/\/admin\/yetkisiz\?izin=billing\.manage/);
});

test('PAY-6: ödeme bilgisinin yazılacağı yer yoksa uzatma kapalıdır ve nedeni yazar', async ({ page }) => {
  test.skip(S.typeReady || !S.pxReady, 'extension_type uygulanmış: uzatma açık');
  await platformLogin(page);
  await page.goto(`/platform/organizasyonlar/${S.orgId}`);
  const panel = page.locator('#odemeler');
  await expect(panel.getByTestId('extension-type-unavailable')).toContainText('extension_type');
  await expect(panel.getByTestId('extension-form')).toHaveCount(0);
  await expect(panel.getByRole('button', { name: 'Dönemi uzat' })).toHaveCount(0);
  await page.goto('/platform/odemeler?tur=payment_succeeded');
  await expect(page.getByRole('heading', { name: 'Ödeme olayları' })).toBeVisible();
  await expect(page.getByTestId('extension-read-failed')).toHaveCount(0);
});

test('PAY-1: süper yönetici (aal2) dönemi uzatır; olay listede; genel liste, süzgeç ve ödeme modu kartı', async ({ page }) => {
  test.skip(!S.typeReady, 'extension_type (bekleyen migration) uygulanmamış');
  test.setTimeout(120_000);
  await platformLogin(page);

  await page.goto(`/platform/organizasyonlar/${S.orgId}`);
  const panel = page.locator('#odemeler');
  await expect(panel).toContainText('Mevcut dönem sonu');
  await expect(panel).not.toContainText('iki adımlı doğrulanmış (aal2) oturum gerekir');
  await expect(panel).not.toContainText('Etkin abonelik yok');
  const form = panel.getByTestId('extension-form');
  await form.getByRole('button', { name: '+1 ay' }).click();
  await form.getByLabel(/Not/).fill(`Havale ${RUN}`);
  await form.getByRole('radio', { name: /^Ücretsiz/ }).check();
  await form.getByRole('button', { name: 'Dönemi uzat' }).click();
  await expect(page.getByText('Dönem uzatıldı.')).toBeVisible();
  await expect(panel.locator('tr[data-payment-event="payment_succeeded"]')).toHaveCount(1);
  await expect(panel.locator('tr[data-payment-event]').first()).toContainText('Elle uzatma');
  // Tahsilat yok: olay "Ödeme alındı" ya da "Havaleyle ödendi" görünmez
  await expect(panel.locator('tr[data-payment-event]').first()).toContainText('Ücretsiz uzatma');
  await expect(panel.locator('tr[data-payment-event]').first()).not.toContainText('Havaleyle ödendi');
  await expect(panel.locator('tr[data-payment-event]').first()).not.toContainText('Ödeme alındı');
  await expect(page.locator('[data-org-notes]')).toContainText(`Havale ${RUN}`);
  const ev = await service!.from('subscription_payment_events').select('provider, provider_event_id, applied').eq('organization_id', S.orgId!);
  expect(ev.data).toHaveLength(1);
  expect(ev.data![0].provider_event_id).toMatch(/^manual-ext-/);

  await page.goto('/platform/odemeler');
  const mode = page.getByTestId('payment-mode');
  await expect(mode).toHaveAttribute('data-online', 'closed');
  await expect(mode.locator('[data-driver]')).toHaveAttribute('data-driver', 'manual');
  await expect(mode.getByRole('button')).toHaveCount(0);
  await expect(page.getByRole('link', { name: `Abonelik E2E ${RUN}` }).first()).toBeVisible();
  // "Ödeme alındı" süzgeci elle uzatmayı getirmez
  await page.getByLabel('Tür').selectOption('payment_succeeded');
  await page.getByRole('button', { name: 'Süz' }).click();
  await expect(page).toHaveURL(/tur=payment_succeeded/);
  await expect(page.getByRole('link', { name: `Abonelik E2E ${RUN}` })).toHaveCount(0);
  await page.getByLabel('Tür').selectOption('refund');
  await page.getByRole('button', { name: 'Süz' }).click();
  await expect(page).toHaveURL(/tur=refund/);
  await expect(page.getByRole('link', { name: `Abonelik E2E ${RUN}` })).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Eşleşmeyen olaylar' })).toBeVisible();
});

test('PAY-1b: ofis sahibi ödeme geçmişinde ücretsiz uzatmayı "Ücretsiz uzatma" görür', async ({ page }) => {
  test.skip(!S.typeReady, 'extension_type (bekleyen migration) uygulanmamış');
  await officeLogin(page, 'owner');
  await page.goto('/admin/abonelik');
  const row = page.locator('#odeme-gecmisi tr[data-payment-event]');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Ücretsiz uzatma');
  await expect(row).not.toContainText('Ödeme alındı');
});

/** Türü yazılı ödeme satırı API'den silinemez: önceki testin kayıtları silme izniyle temizlenir */
const clearPayments = () => psql(`begin; set local karays.ofis_silme = '${S.orgId}'; delete from public.subscription_payment_events where organization_id = '${S.orgId}'; commit;`);
const currentSub = async () => {
  const r = await service!.from('subscriptions').select('plan_id, status, trial_ends_at, renewal_at').eq('organization_id', S.orgId!).in('status', ['trialing', 'active', 'past_due']).single();
  if (r.error) throw r.error;
  return r.data;
};

// Konsol işlemleri iki ekran boyutunda sınanır (mobil proje bu dosyayı koşmaz)
for (const size of [
  { name: 'masaüstü', viewport: { width: 1280, height: 720 } },
  { name: 'mobil', viewport: { width: 390, height: 844 } },
]) {
  test(`PAY-4 / PAY-5 (${size.name}): havalede tutar ve tarih zorunlu; ücretsizde sorulmaz; düzeltme ayrı kayıt olarak eklenir`, async ({ page, browser }) => {
    test.skip(!S.typeReady, 'extension_type (bekleyen migration) uygulanmamış');
    test.setTimeout(180_000);
    await page.setViewportSize(size.viewport);
    const db = service!;
    clearPayments();
    for (const r of [
      await db.from('organizations').update({ status: 'active' }).eq('id', S.orgId!),
      await db.from('subscriptions').update({ status: 'active', trial_ends_at: null, renewal_at: new Date(Date.now() + 20 * 86_400_000).toISOString() }).eq('organization_id', S.orgId!).in('status', ['active', 'past_due', 'trialing']),
    ]) if (r.error) throw r.error;
    const events = async () => (await db.from('subscription_payment_events').select('*').eq('organization_id', S.orgId!).order('created_at')).data as { id: string; amount: number | null; currency: string | null; extension_type: string; paid_on: string | null; document_no: string | null }[];
    const fields = (e: Awaited<ReturnType<typeof events>>[number]) => [e.extension_type, e.amount, e.currency, e.paid_on, e.document_no];
    const today = istanbulDay(new Date());

    await platformLogin(page);
    await page.goto(`/platform/organizasyonlar/${S.orgId}`);
    const panel = page.locator('#odemeler');
    const form = panel.getByTestId('extension-form');
    const free = form.getByRole('radio', { name: /^Ücretsiz/ });
    const transfer = form.getByRole('radio', { name: /^Havaleyle ödendi/ });
    const amount = form.getByLabel(/KDV dahil toplam tutar/);
    const paidOn = form.getByLabel(/Ödeme tarihi/);
    const docNo = form.getByLabel(/Dekont ya da fatura numarası/);
    const submit = form.getByRole('button', { name: 'Dönemi uzat' });
    await expect(free).not.toBeChecked();
    await expect(transfer).not.toBeChecked();
    await expect(amount).toHaveCount(0);
    await submit.click();
    await expect(form.getByText('Uzatmanın ücretsiz mi, havaleyle mi ödendiğini seçin.')).toBeVisible();
    await expect(free).toBeFocused();

    await transfer.check();
    await expect(form.getByText(/Kişisel bilgi yazmayın: IBAN, kart numarası ve gönderenin adı/)).toBeVisible();
    await expect(form.getByLabel(/IBAN|Gönderen|Kart/i)).toHaveCount(0);
    await submit.click();
    await expect(form.getByText('KDV dahil toplam tutarı yazın.')).toBeVisible();
    await expect(amount).toBeFocused();
    await amount.fill('1250.50');
    await submit.click();
    await expect(form.getByText(/Tutarı şöyle yazın: 1\.250,50/)).toBeVisible();
    await amount.fill('1.250,50');
    await submit.click();
    await expect(form.getByText('Ödeme tarihini seçin.')).toBeVisible();
    await expect(paidOn).toBeFocused();
    await paidOn.fill(istanbulDayPlus(new Date(), 1));
    await submit.click();
    await expect(form.getByText('Ödeme tarihi bugünden ileri olamaz.')).toBeVisible();
    await paidOn.fill(today);
    await docNo.fill('TR33 0006 1005 1978 6457 8413 26');
    await submit.click();
    await expect(form.getByText(/IBAN gibi görünüyor/)).toBeVisible();
    await expect(form.getByText(/Kişisel bilgi yazmayın/)).toBeVisible();
    expect(await events()).toHaveLength(0);

    // Ücretsize dönünce ödeme alanları kaybolur ve değerleri gönderilmez
    await free.check();
    await expect(amount).toHaveCount(0);
    await expect(docNo).toHaveCount(0);
    await submit.click();
    const rows = panel.locator('tr[data-payment-event]');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Ücretsiz uzatma');
    // Başarıdan sonra seçim boşalır: sonraki uzatma eski seçimle gitmez
    await expect(free).not.toBeChecked();
    await form.getByRole('button', { name: '+1 ay' }).click();
    await transfer.check();
    await expect(amount).toHaveValue('');
    await amount.fill('1.250,50');
    await expect(form.getByText('Kaydedilecek tutar: 1.250,50 TL')).toBeVisible();
    await paidOn.fill(today);
    await docNo.fill('DK-2027/15');
    await submit.click();
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('Havaleyle ödendi');
    await expect(rows.first()).toContainText('1.250,50');
    await expect(page.getByText('Uzatmanın türünü kaydetti').first()).toBeVisible();
    const written = await events();
    expect(written.map(fields)).toEqual([['free', null, null, null, null], ['bank_transfer', 1250.5, 'TRY', today, 'DK-2027/15']]);

    // PAY-5 · düzeltme
    const renewal = (await currentSub()).renewal_at;
    const record = panel.locator(`[data-extension-record="${written[1].id}"]`);
    await expect(record.getByTestId('extension-current')).toContainText('1.250,50 TL (KDV dahil)');
    await expect(record).toContainText('Abonelik platform');
    await record.getByRole('button', { name: 'Düzelt' }).click();
    const fix = record.getByTestId('correction-form');
    await expect(fix.getByLabel(/KDV dahil toplam tutar/)).toHaveValue('1.250,50');
    await fix.getByLabel(/KDV dahil toplam tutar/).fill('1.350');
    await fix.getByRole('button', { name: 'Düzeltmeyi ekle' }).click();
    await expect(fix.getByText(/Düzeltmenin nedenini tek satırda/)).toBeVisible();
    await fix.getByLabel(/Düzeltmenin nedeni/).fill(`Tutar yanlış yazıldı ${RUN}`);
    await fix.getByRole('button', { name: 'Düzeltmeyi ekle' }).click();
    await expect(record.getByTestId('extension-current')).toContainText('1.350,00 TL (KDV dahil)');
    const chain = record.getByTestId('extension-chain').locator('li');
    await expect(chain).toHaveCount(2);
    await expect(chain.nth(0)).toContainText('Özgün kayıt: Havaleyle ödendi: 1.250,50 TL');
    await expect(chain.nth(1)).toContainText('1. düzeltme');
    await expect(chain.nth(1)).toContainText('Abonelik platform');
    await expect(chain.nth(1)).toContainText(`Neden: Tutar yanlış yazıldı ${RUN}`);
    await expect(rows.first()).toContainText('1.350,00');
    expect(await events()).toEqual(written);
    expect((await currentSub()).renewal_at).toBe(renewal);

    // Ekran açıkken başkası düzeltirse eski ekran üstüne yazamaz
    await record.getByRole('button', { name: 'Düzelt' }).click();
    psql(`insert into public.subscription_extension_corrections (organization_id, event_id, seq, extension_type, amount, currency, paid_on, reason) values ('${S.orgId}', '${written[1].id}', 2, 'bank_transfer', 1400, 'TRY', '${today}', 'öteki ekran');`);
    await fix.getByRole('radio', { name: /^Ücretsiz/ }).check();
    await fix.getByLabel(/Düzeltmenin nedeni/).fill('ücretsiz olmalı');
    await fix.getByRole('button', { name: 'Düzeltmeyi ekle' }).click();
    await expect(page.getByText(/siz bakarken düzeltildi/)).toBeVisible();
    await expect(record.getByTestId('extension-current')).toContainText('1.400,00 TL');
    await expect(chain).toHaveCount(3);

    // Ücretsiz kaydı havaleye çevirmek de olur; süzgeç geçerli türe bakar
    const second = panel.locator(`[data-extension-record="${written[0].id}"]`);
    await second.getByRole('button', { name: 'Düzelt' }).click();
    const fix2 = second.getByTestId('correction-form');
    await fix2.getByRole('radio', { name: /^Havaleyle ödendi/ }).check();
    await fix2.getByLabel(/KDV dahil toplam tutar/).fill('700');
    await fix2.getByLabel(/Ödeme tarihi/).fill(today);
    await fix2.getByLabel(/Düzeltmenin nedeni/).fill('havale seçilecekti');
    await fix2.getByRole('button', { name: 'Düzeltmeyi ekle' }).click();
    await expect(second.getByTestId('extension-current')).toContainText('700,00 TL');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await page.goto('/platform/odemeler?tur=payment_succeeded');
    const org = page.locator('tr[data-payment-event]').filter({ hasText: `Abonelik E2E ${RUN}` });
    await expect(org).toHaveCount(2);
    await expect(org.nth(0)).toContainText('1.400,00');
    await expect(org.nth(1)).toContainText('700,00');

    // Ofis sahibi geçerli tutarı ve tarihi görür; düzeltmeyi, nedenini ve yapanı görmez
    const office = await browser.newContext({ baseURL, viewport: size.viewport });
    const ownerPage = await office.newPage();
    await officeLogin(ownerPage, 'owner');
    await ownerPage.goto('/admin/abonelik');
    const history = ownerPage.locator('#odeme-gecmisi');
    await expect(history.locator('tr[data-payment-event]').first()).toContainText('1.400,00');
    await expect(history.locator('tr[data-payment-event]').first()).toContainText('Ödeme tarihi');
    const html = await ownerPage.content();
    for (const secret of ['1.350,00', '1.250,50', 'Tutar yanlış yazıldı', 'öteki ekran', 'Abonelik platform', 'DK-2027/15', 'üzeltildi']) expect(html, secret).not.toContain(secret);
    await office.close();

    // İşlem kayıtları: uzatmanın kendisi görünür; türü ve düzeltmesi sahibe de ofis yöneticisine de görünmez
    for (const role of ['owner', 'admin']) {
      const ctx = await browser.newContext({ baseURL, viewport: size.viewport });
      const logs = await ctx.newPage();
      await officeLogin(logs, role);
      await logs.goto('/admin/guvenlik');
      await expect(logs.getByText('Abonelik dönemini uzattı').first()).toBeVisible();
      const text = await logs.content();
      // Uzatan yöneticinin adı yerine KARAYS (konsolda gerçek ad: aşağıda PAY-7)
      await expect(logs.locator('li').filter({ hasText: 'Abonelik dönemini uzattı' }).first()).toContainText('KARAYS');
      for (const secret of ['Abonelik platform', 'Uzatma kaydına düzeltme ekledi', 'Uzatmanın türünü kaydetti', 'Yeni hâli', 'extension_corrected', 'Ücretsiz uzatma', 'Havaleyle ödendi']) expect(text, `${role}: ${secret}`).not.toContain(secret);
      await ctx.close();
    }
  });

  test(`PAY-2 (${size.name}): paket değişince deneme bitişi korunur; +1 ay mevcut bitişten sayar; geriye tarih onay ister`, async ({ page }) => {
    await page.setViewportSize(size.viewport);
    test.setTimeout(150_000);
    const trialEnd = new Date(Date.now() + 60 * 86_400_000);
    const seed = await service!.from('subscriptions').update({ status: 'trialing', trial_ends_at: trialEnd.toISOString(), renewal_at: null }).eq('organization_id', S.orgId!).in('status', ['active', 'past_due', 'trialing']);
    if (seed.error) throw seed.error;
    if (S.typeReady) clearPayments();
    await platformLogin(page);
    await page.goto(`/platform/organizasyonlar/${S.orgId}`);
    const form = page.getByTestId('plan-form');
    const apply = form.getByRole('button', { name: 'Uygula' });

    // G-05: durum "Deneme" olarak açılır; yalnız paket değişir, bitiş aynı an kalır
    await expect(form.getByLabel('Abonelik durumu')).toHaveValue('trialing');
    await expect(form.getByTestId('plan-trial-kept')).toBeVisible();
    await form.getByLabel('Plan', { exact: true }).selectOption('kurumsal');
    await apply.click();
    await expect(page.getByText('Plan güncellendi.').first()).toBeVisible();
    let sub = await currentSub();
    expect(sub).toMatchObject({ plan_id: 'kurumsal', status: 'trialing' });
    expect(new Date(sub.trial_ends_at!).getTime()).toBe(trialEnd.getTime());

    // G-02: "Aktif"te tarih boş başlar; +1 ay deneme bitişinden sayar
    await form.getByLabel('Abonelik durumu').selectOption('active');
    await expect(apply).toBeDisabled();
    const expected = addMonthsDay(istanbulDay(trialEnd), 1);
    await form.getByRole('button', { name: '+1 ay' }).click();
    await expect(form.getByLabel('Dönem sonu')).toHaveValue(expected);
    // Dönem ileri gidiyor: seçim zorunlu, önceden seçili değer yok
    const rows = page.locator('#odemeler tr[data-payment-event]');
    if (S.refundReady) {
      const payment = form.getByTestId('plan-period-payment');
      const transfer = payment.getByRole('radio', { name: /^Havaleyle ödendi/ });
      await expect(transfer).not.toBeChecked();
      await apply.click();
      await expect(payment.getByText('Uzatmanın ücretsiz mi, havaleyle mi ödendiğini seçin.')).toBeVisible();
      await transfer.check();
      await apply.click();
      await expect(payment.getByText('KDV dahil toplam tutarı yazın.')).toBeVisible();
      await expect(payment.getByText(/Kişisel bilgi yazmayın/)).toBeVisible();
      expect((await currentSub()).status).toBe('trialing');
      await payment.getByLabel(/KDV dahil toplam tutar/).fill('12.000,50');
      await payment.getByLabel(/Ödeme tarihi/).fill(istanbulDay(new Date()));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
      await apply.click();
      await expect.poll(async () => (await currentSub()).status).toBe('active');
      await expect(rows).toHaveCount(1);
      await expect(rows.first()).toContainText('Havaleyle ödendi');
      await expect(rows.first()).toContainText('12.000,50');
    } else {
      await expect(form.getByTestId('plan-period-closed')).toContainText('payment_refund');
      await expect(apply).toBeDisabled();
      const next = await service!.from('subscriptions').update({ status: 'active', trial_ends_at: null, renewal_at: `${expected}T20:59:59Z` }).eq('organization_id', S.orgId!).eq('status', 'trialing');
      if (next.error) throw next.error;
    }
    sub = await currentSub();
    expect(istanbulDay(new Date(sub.renewal_at!))).toBe(expected);

    // Yenilenen sayfada form mevcut durum ve tarihle açılır; geriye tarih onaysız uygulanmaz
    await page.reload();
    await expect(form.getByLabel('Abonelik durumu')).toHaveValue('active');
    await expect(form.getByLabel('Dönem sonu')).toHaveValue(expected);
    const tomorrow = istanbulDayPlus(new Date(), 1);
    await form.getByLabel('Dönem sonu').fill(tomorrow);
    await expect(form.getByTestId('plan-period-payment'), 'geri alan değişiklik sormaz').toHaveCount(0);
    await apply.click();
    const dialog = page.getByRole('alertdialog', { name: 'Mevcut süre değişecek' });
    await expect(dialog).toContainText('kalan günlerini kaybeder');
    await dialog.getByRole('button', { name: 'Vazgeç' }).click();
    await expect(dialog).toBeHidden();
    expect((await currentSub()).renewal_at).toBe(sub.renewal_at);
    await apply.click();
    await dialog.getByRole('button', { name: 'Yine de uygula' }).click();
    await expect.poll(async () => istanbulDay(new Date((await currentSub()).renewal_at!))).toBe(tomorrow);
    if (S.refundReady) await expect(rows, 'geri almak ödeme kaydı yazmaz').toHaveCount(1);
  });

  test(`PAY-2c (${size.name}): deneme bitişi ileri alınırken seçim zorunlu, geri alınırken sorulmaz`, async ({ page }) => {
    await page.setViewportSize(size.viewport);
    test.setTimeout(120_000);
    if (S.typeReady) clearPayments();
    const seed = await service!.from('subscriptions').update({ status: 'trialing', trial_ends_at: new Date(Date.now() + 20 * 86_400_000).toISOString(), renewal_at: null }).eq('organization_id', S.orgId!).in('status', ['active', 'past_due', 'trialing']);
    if (seed.error) throw seed.error;
    await platformLogin(page);
    await page.goto(`/platform/organizasyonlar/${S.orgId}`);
    const form = page.getByTestId('trial-end-form');
    const save = form.getByRole('button', { name: 'Bitişi kaydet' });
    const day = form.getByLabel('Deneme / pilot bitişi');
    const trialDay = async () => istanbulDay(new Date((await currentSub()).trial_ends_at!));
    const [earlier, later] = [istanbulDayPlus(new Date(), 10), istanbulDayPlus(new Date(), 40)];
    await day.fill(earlier);
    await expect(form.getByTestId('trial-period-payment')).toHaveCount(0);
    await save.click();
    await expect.poll(trialDay).toBe(earlier);
    await expect(day).toHaveValue(earlier);
    await day.fill(later);
    const payment = form.getByTestId('trial-period-payment');
    if (!S.refundReady) {
      await expect(payment).toContainText('payment_refund');
      await expect(save).toBeDisabled();
      return;
    }
    await save.click();
    await expect(payment.getByText('Uzatmanın ücretsiz mi, havaleyle mi ödendiğini seçin.')).toBeVisible();
    expect(await trialDay()).toBe(earlier);
    await payment.getByRole('radio', { name: /^Ücretsiz/ }).check();
    await save.click();
    await expect.poll(trialDay).toBe(later);
    const rows = page.locator('#odemeler tr[data-payment-event]');
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Ücretsiz uzatma');
  });

  test(`PAY-7 (${size.name}): iade eklenir, düzeltilir, geçersiz sayılır; ofis yalnız geçerli tutarı görür, yönetici adı görünmez`, async ({ page, browser }) => {
    test.skip(!S.refundReady, 'payment_refund (bekleyen migration) uygulanmamış');
    test.setTimeout(180_000);
    await page.setViewportSize(size.viewport);
    clearPayments();
    const [today, paid] = [istanbulDay(new Date()), istanbulDayPlus(new Date(), -10)];
    for (const r of [
      await service!.from('organizations').update({ status: 'active' }).eq('id', S.orgId!),
      await service!.from('subscriptions').update({ status: 'active', trial_ends_at: null, renewal_at: new Date(Date.now() + 90 * 86_400_000).toISOString() }).eq('organization_id', S.orgId!).in('status', ['active', 'past_due', 'trialing']),
    ]) if (r.error) throw r.error;
    psql(`insert into public.subscription_payment_events (organization_id, provider, provider_event_id, status, kind, occurred_at, period_end, applied, extension_type, amount, currency, paid_on, created_by)
      values ('${S.orgId}', 'manual', 'manual-ext-iade-${RUN}', 'succeeded', 'payment_succeeded', now(), now() + interval '90 days', true, 'bank_transfer', 1250.50, 'TRY', '${paid}', '${S.users.find((u) => u.role === 'platform')!.id}');`);
    const renewal = (await currentSub()).renewal_at;

    await platformLogin(page);
    await page.goto(`/platform/organizasyonlar/${S.orgId}`);
    const panel = page.locator('#odemeler');
    const refunds = panel.getByTestId('refunds');
    await expect(refunds.getByTestId('refund-left')).toContainText('1.250,50 TL');
    await refunds.getByRole('button', { name: 'İade ekle' }).click();
    const form = refunds.getByTestId('refund-form');
    const amount = form.getByLabel(/İade tutarı/);
    const date = form.getByLabel(/İade tarihi/);
    const docNo = form.getByLabel(/belge numarası/);
    const save = form.getByRole('button', { name: 'İadeyi kaydet' });
    await expect(form.getByText('İade kaydı abonelik dönemini değiştirmez;')).toBeVisible();
    await expect(form.getByText(/Kişisel bilgi yazmayın: IBAN, kart numarası ve gönderenin adı/)).toBeVisible();
    await expect(form.getByLabel(/^(IBAN|Kart|Ad)/i)).toHaveCount(0);
    await save.click();
    await expect(form.getByText('İade tutarını yazın (KDV dahil).')).toBeVisible();
    await expect(amount).toBeFocused();
    await amount.fill('1.250,51');
    await save.click();
    await expect(form.getByText('İade tarihini seçin.')).toBeVisible();
    await date.fill(istanbulDayPlus(new Date(), -11));
    await save.click();
    await expect(form.getByText('İade tarihi ödeme tarihinden önce olamaz.')).toBeVisible();
    await date.fill(paid);
    await save.click();
    await expect(form.getByText('Toplam iade ödenen tutarı aşamaz.')).toBeVisible();
    await amount.fill('1.000');
    await docNo.fill('TR33 0006 1005 1978 6457 8413 26');
    await save.click();
    await expect(form.getByText(/IBAN gibi görünüyor/)).toBeVisible();
    await docNo.fill('IADE-GIZLI-1');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await save.click();
    const items = refunds.locator('[data-refund]');
    await expect(items).toHaveCount(1);
    await expect(items.first().getByTestId('refund-current')).toContainText('1.000,00 TL');
    await expect(items.first()).toContainText('Abonelik platform');
    await expect(refunds.getByTestId('refund-left')).toContainText('250,50 TL');
    await expect(panel.locator('tr[data-payment-event]').first()).toContainText('İade edilen: ₺1.000,00');

    // İkinci iade, sonra düzeltme ve geçersiz sayma
    await refunds.getByRole('button', { name: 'İade ekle' }).click();
    await amount.fill('50,25');
    await date.fill(today);
    await save.click();
    await expect(items).toHaveCount(2);
    await items.nth(0).getByRole('button', { name: 'İadeyi düzelt' }).click();
    const fix = items.nth(0).getByTestId('refund-form');
    await expect(fix.getByLabel(/İade tutarı/)).toHaveValue('1.000,00');
    await fix.getByLabel(/İade tutarı/).fill('800');
    await fix.getByRole('button', { name: 'İade düzeltmesini ekle' }).click();
    await expect(fix.getByText(/Düzeltmenin nedenini tek satırda/)).toBeVisible();
    await fix.getByLabel(/Düzeltmenin nedeni/).fill(`gizli neden ${RUN}`);
    await fix.getByRole('button', { name: 'İade düzeltmesini ekle' }).click();
    await expect(items.nth(0).getByTestId('refund-current')).toContainText('800,00 TL');
    await expect(items.nth(0).getByTestId('refund-chain').locator('li')).toHaveCount(2);
    await items.nth(1).getByRole('button', { name: 'İadeyi düzelt' }).click();
    const cancel = items.nth(1).getByTestId('refund-form');
    await cancel.getByRole('checkbox', { name: /kaydı geçersiz say/ }).check();
    await expect(cancel.getByLabel(/İade tutarı/)).toHaveCount(0);
    await cancel.getByLabel(/Düzeltmenin nedeni/).fill('yanlış ödemeye girildi');
    await cancel.getByRole('button', { name: 'İade düzeltmesini ekle' }).click();
    await expect(items.nth(1).getByTestId('refund-current')).toContainText('Geçersiz sayıldı');
    await expect(refunds.getByTestId('refund-left')).toContainText('450,50 TL');

    // Ödeme, iadenin altına düzeltilemez
    const record = panel.locator('[data-extension-record]');
    await record.getByRole('button', { name: 'Düzelt', exact: true }).click();
    const pay = record.getByTestId('correction-form');
    await pay.getByLabel(/KDV dahil toplam tutar/).fill('799,99');
    await pay.getByLabel(/Düzeltmenin nedeni/).fill('tutar yanlış');
    await pay.getByRole('button', { name: 'Düzeltmeyi ekle' }).click();
    await expect(pay.getByText(/iadelerin toplamından küçük olamaz/)).toBeVisible();
    expect((await currentSub()).renewal_at, 'dönem değişmedi').toBe(renewal);
    await expect(page.getByText('Havale iadesi kaydetti').first()).toBeVisible();

    const office = await browser.newContext({ baseURL, viewport: size.viewport });
    const owner = await office.newPage();
    await officeLogin(owner, 'owner');
    await owner.goto('/admin/abonelik');
    const row = owner.locator('#odeme-gecmisi tr[data-payment-event]').first();
    await expect(row.locator('[data-refund]')).toHaveCount(1);
    await expect(row).toContainText('İade: ₺800,00');
    const hidden = ['1.000,00', '50,25', 'IADE-GIZLI', 'gizli neden', 'yanlış ödemeye', 'eçersiz', 'Abonelik platform'];
    let html = await owner.content();
    for (const secret of hidden) expect(html, secret).not.toContain(secret);
    await owner.goto('/admin/guvenlik');
    await expect(owner.getByRole('heading', { name: 'Güvenlik ve işlem kayıtları' })).toBeVisible();
    html = await owner.content();
    for (const secret of [...hidden, 'iadesi kaydetti', 'İade kaydına', 'refund_']) expect(html, secret).not.toContain(secret);
    await expect(owner.locator('li').filter({ hasText: /Abonelik (planını atadı|dönemini uzattı)/ }).first()).toContainText('KARAYS');
    await office.close();
  });

  test(`PAY-2b (${size.name}): ekran açıkken ödenmişe geçen abonelik denemeye çevrilmez`, async ({ page }) => {
    await page.setViewportSize(size.viewport);
    test.setTimeout(120_000);
    const trialEnd = new Date(Date.now() + 45 * 86_400_000).toISOString();
    const setSub = async (values: Record<string, string | null>) => {
      const r = await service!.from('subscriptions').update(values).eq('organization_id', S.orgId!).in('status', ['active', 'past_due', 'trialing']);
      if (r.error) throw r.error;
    };
    await setSub({ status: 'trialing', trial_ends_at: trialEnd, renewal_at: null, plan_id: 'profesyonel' });
    await platformLogin(page);
    await page.goto(`/platform/organizasyonlar/${S.orgId}`);
    const form = page.getByTestId('plan-form');
    await form.getByLabel('Plan', { exact: true }).selectOption('kurumsal');
    // Başka sekmede / ödeme olayıyla ödenmiş aboneliğe geçti
    const renewal = new Date(Date.now() + 300 * 86_400_000).toISOString();
    await setSub({ status: 'active', trial_ends_at: null, renewal_at: renewal });
    await form.getByRole('button', { name: 'Uygula' }).click();
    await expect(page.getByText(/Abonelik siz sayfayı açtıktan sonra değişti; hiçbir şey yazılmadı/).first()).toBeVisible();
    const sub = await currentSub();
    expect(sub).toMatchObject({ plan_id: 'profesyonel', status: 'active', trial_ends_at: null });
    expect(new Date(sub.renewal_at!).getTime()).toBe(new Date(renewal).getTime());
  });

  test(`PAY-8 (${size.name}): "Ödeme gecikmiş" yeniden seçilince ek süre baştan başlamaz`, async ({ page }) => {
    await page.setViewportSize(size.viewport);
    test.setTimeout(120_000);
    const since = new Date(Date.now() - 5 * 86_400_000).toISOString();
    const seed = await service!.from('subscriptions').update({ status: 'past_due', trial_ends_at: null, renewal_at: since, plan_id: 'kurumsal' }).eq('organization_id', S.orgId!).in('status', ['active', 'past_due', 'trialing']);
    if (seed.error) throw seed.error;
    await platformLogin(page);
    await page.goto(`/platform/organizasyonlar/${S.orgId}`);
    const form = page.getByTestId('plan-form');
    await expect(form.getByLabel('Abonelik durumu')).toHaveValue('past_due');
    await form.getByLabel('Plan', { exact: true }).selectOption('profesyonel');
    const apply = form.getByRole('button', { name: 'Uygula' });
    const note = form.getByTestId('plan-late-kept');
    if (!S.refundReady) {
      await expect(note).toContainText('gecikme ek süresi zaten tanındı');
      await expect(apply).toBeDisabled();
    } else {
      await expect(note).toContainText('yeniden başlamaz; ilk başlangıcı (');
      await apply.click();
      await expect(page.getByText('Plan güncellendi.').first()).toBeVisible();
      await expect.poll(async () => (await currentSub()).plan_id).toBe('profesyonel');
    }
    const sub = await currentSub();
    expect(sub.status).toBe('past_due');
    expect(new Date(sub.renewal_at!).getTime(), 'ek sürenin ilk başlangıcı aynı').toBe(new Date(since).getTime());
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  });

  test(`PAY-9 (${size.name}): süresi bitmiş abonelikte ek süre verilmeyebileceği seçimin yanında yazar`, async ({ page }) => {
    await page.setViewportSize(size.viewport);
    test.setTimeout(120_000);
    const set = async (status: string) => {
      const last = await service!.from('subscriptions').select('id').eq('organization_id', S.orgId!).order('started_at', { ascending: false }).order('created_at', { ascending: false }).limit(1).single();
      const r = await service!.from('subscriptions').update({ status, trial_ends_at: null, renewal_at: new Date(Date.now() - 20 * 86_400_000).toISOString() }).eq('id', last.data!.id);
      if (last.error || r.error) throw last.error ?? r.error;
    };
    await platformLogin(page);
    const form = page.getByTestId('plan-form');
    const note = form.getByTestId('plan-late-ended');
    for (const status of ['expired', 'past_due']) {
      await set(status);
      await page.goto(`/platform/organizasyonlar/${S.orgId}`);
      await form.getByLabel('Abonelik durumu').selectOption('active');
      await expect(note).toHaveCount(0);
      await form.getByLabel('Abonelik durumu').selectOption('past_due');
      if (status === 'expired') await expect(note).toHaveText('Bu ofisin etkin aboneliği yok. Önceki aboneliğinin süresi bittiyse yeniden ek süre verilmeyebilir.');
      else await expect(note).toHaveCount(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    }
  });

  test(`PAY-3 (${size.name}): askıya alma onaysız uygulanmaz`, async ({ page }) => {
    await page.setViewportSize(size.viewport);
    test.setTimeout(150_000);
    const reset = await service!.from('organizations').update({ status: 'active' }).eq('id', S.orgId!);
    if (reset.error) throw reset.error;
    await platformLogin(page);
    await page.goto(`/platform/organizasyonlar/${S.orgId}`);
    const status = async () => (await service!.from('organizations').select('status').eq('id', S.orgId!).single()).data!.status;
    const select = page.getByLabel('Durum', { exact: true }).filter({ has: page.locator('option[value="suspended"]') });
    await select.selectOption('suspended');
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText(`Abonelik E2E ${RUN} askıya alınsın mı?`);
    await dialog.getByRole('button', { name: 'Vazgeç' }).click();
    await expect(dialog).toBeHidden();
    await expect(select).toHaveValue('active');
    expect(await status()).toBe('active');
    await select.selectOption('suspended');
    await dialog.getByRole('button', { name: 'Askıya al' }).click();
    await expect(page.getByText('Organizasyon durumu güncellendi.').first()).toBeVisible();
    await expect(select).toHaveValue('suspended');
    expect(await status()).toBe('suspended');
  });
}
