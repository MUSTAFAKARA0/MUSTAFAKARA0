/**
 * P4-2 · Akıllı Sunum: saf yardımcılar ve kaynak düzeyi güvenlik sözleşmeleri.
 *   PS-01  anahtar üretimi: 1.000 adet, 43 karakter, tekrar yok          PS-08  önizleme / bot kullanıcı ajanları
 *   PS-09  sayfa kabuğu sunucuda anahtar işlemez, olay yazmaz            PS-20  hata raporunda anahtar yok (yol maskesi)
 *   PS-21  ölçüm olaylarında sunum sayfası yok                           PS-22  yönlendirme / bağlantı başlığına anahtar yazılmaz
 *   PD-09..11 (uygulama tarafı) Türkiye takvim günü
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  TOKEN_RE,
  appointmentFieldError,
  contactKeyOf,
  isAutomated,
  istanbulDay,
  maskPresentationPath,
  presentationBody,
  stateOfStatus,
  tokenFromLegacyPath,
  visitorKeyOf,
} from '@/modules/presentations/core';
import { cleanPath } from '@/modules/monitoring/report';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
/** Yorumlar çıkarılmış kaynak (yorumdaki açıklama sözcükleri denetimi yanıltmasın) */
const code = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const SECRET = 'a'.repeat(64);
const CHROME = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36';
const TOKEN = randomBytes(32).toString('base64url');

describe('P4-2 sunum yardımcıları', () => {
  test('PS-30 randevu isteği: formdaki sıraya göre ilk hatalı alan ve iletisi', () => {
    const base = { action: 'appointment', token: TOKEN, requestId: '11111111-1111-4111-8111-111111111111', propertyId: null, fullName: 'Deneme Kişi', phone: '0555 600 41 41', email: '', message: '', kvkk: true };
    const first = (over) => {
      const body = { ...base, ...over };
      return appointmentFieldError(presentationBody.safeParse(body).error.issues, body);
    };
    const contact = { field: 'phone', message: 'Size ulaşabilmemiz için telefon veya e-posta girin.' };
    assert.equal(presentationBody.safeParse(base).success, true);
    assert.deepEqual(first({ fullName: ' ', phone: '', kvkk: false }), { field: 'fullName', message: 'Adınızı ve soyadınızı yazın.' });
    assert.deepEqual(first({ phone: '' }), contact);
    assert.deepEqual(first({ phone: ' ', kvkk: false }), contact, 'iletişim bilgisi de onay da eksik: önce telefon');
    assert.deepEqual(first({ phone: '123', email: 'x', kvkk: false }), { field: 'phone', message: 'Geçerli bir telefon numarası yazın.' });
    assert.deepEqual(first({ email: 'x' }), { field: 'email', message: 'Geçerli bir e-posta yazın.' });
    assert.deepEqual(first({ phone: '', email: 'x' }), { field: 'email', message: 'Geçerli bir e-posta yazın.' });
    assert.deepEqual(first({ kvkk: false }), { field: 'kvkk', message: 'Devam etmek için KVKK aydınlatma metnini okuduğunuzu işaretleyin.' });
    assert.equal(appointmentFieldError([], base), null);
    assert.match(read('src/app/api/sunum/route.ts'), /status: 'invalid_form', message: first\?\.message \?\? 'Bilgileri kontrol edin\.', \.\.\.\(first && \{ field: first\.field \}\)/, 'yanıt geriye uyumlu: durum ve ileti aynı, alan eklenir');
  });

  test('PS-01 anahtar: 256 bit, 43 karakter, 1.000 üretimde tekrar yok; kaynakta randomBytes(32)', () => {
    const seen = new Set();
    for (let i = 0; i < 1000; i += 1) {
      const t = randomBytes(32).toString('base64url');
      assert.equal(t.length, 43);
      assert.match(t, TOKEN_RE);
      seen.add(t);
    }
    assert.equal(seen.size, 1000);
    assert.match(read('src/app/actions/admin-crm.ts'), /const newCollectionToken = \(\) => randomBytes\(32\)\.toString\('base64url'\);/);
    for (const bad of ['', 'kisa', 'a'.repeat(31), 'a'.repeat(65), `${'a'.repeat(40)}/`, `${'a'.repeat(40)} `, `${'a'.repeat(40)}#`])
      assert.doesNotMatch(bad, TOKEN_RE);
  });

  test('PD-09..11 Türkiye takvim günü: 20:59:59.9Z aynı gün, 21:00:00.1Z ertesi gün; ay ve yıl dönümü', () => {
    assert.equal(istanbulDay(new Date('2027-03-31T20:59:59.900Z')), '2027-03-31');
    assert.equal(istanbulDay(new Date('2027-03-31T21:00:00.100Z')), '2027-04-01');
    assert.equal(istanbulDay(new Date('2027-12-31T21:00:00.100Z')), '2028-01-01');
    assert.equal(istanbulDay(new Date('2028-02-28T21:00:00.000Z')), '2028-02-29');
  });

  test('ziyaretçi özeti: 32 baytlık HMAC; gün, IP, tarayıcı ve gizli anahtara bağlı; ham IP içermez', () => {
    const k = visitorKeyOf(SECRET, '198.51.100.7', CHROME, '2027-03-31');
    assert.match(k, /^\\x[0-9a-f]{64}$/);
    assert.equal(k, visitorKeyOf(SECRET, '198.51.100.7', CHROME, '2027-03-31'));
    assert.notEqual(k, visitorKeyOf(SECRET, '198.51.100.7', CHROME, '2027-04-01'), 'ertesi gün ilişkilendirilemez');
    assert.notEqual(k, visitorKeyOf(SECRET, '198.51.100.8', CHROME, '2027-03-31'));
    assert.notEqual(k, visitorKeyOf('b'.repeat(64), '198.51.100.7', CHROME, '2027-03-31'), 'gizli anahtar olmadan türetilemez');
    assert.ok(!k.includes('198.51.100.7'));
  });

  test('kişi özeti: telefon biçimi fark etmez; telefon yoksa e-posta; ikisi de yoksa null', () => {
    const a = contactKeyOf(SECRET, '0555 600 00 01', '');
    assert.match(a, /^\\x[0-9a-f]{64}$/);
    assert.equal(a, contactKeyOf(SECRET, '+90 (555) 600-0001', 'baska@example.test'));
    assert.notEqual(a, contactKeyOf(SECRET, '0555 600 00 02', ''));
    assert.equal(contactKeyOf(SECRET, '', ' Kisi@Example.Test '), contactKeyOf(SECRET, null, 'kisi@example.test'));
    assert.equal(contactKeyOf(SECRET, '', ''), null);
    assert.equal(contactKeyOf(SECRET, '12345', ''), null);
  });

  test('PS-08 bağlantı önizlemeleri ve basit botlar ayıklanır; gerçek tarayıcı geçer (kesin insan doğrulaması değildir)', () => {
    for (const ua of [
      'WhatsApp/2.23.20.0 A',
      'facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)',
      'TelegramBot (like TwitterBot)',
      'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)',
      'Twitterbot/1.0',
      'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      'LinkedInBot/1.0',
      'Discordbot/2.0',
      'curl/8.5.0',
      'python-requests/2.31.0',
      'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/140.0.0.0 Safari/537.36',
      '',
      null,
      'kisa',
    ]) {
      assert.equal(isAutomated(ua, null), true, String(ua));
    }
    assert.equal(isAutomated(CHROME, null), false);
    // Uygulama içi tarayıcılar ve adında "bot" geçen cihazlar gerçek kullanıcıdır (bağlantılar çoğunlukla WhatsApp'tan açılır)
    for (const ua of [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.0 (iPhone14,5; iOS 17_5)',
      'Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/470.0.0.0;]',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [LinkedInApp]/9.30.1',
      'Mozilla/5.0 (Linux; Android 13; CUBOT_X70) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36 Telegram-Android/11.2.0',
    ]) {
      assert.equal(isAutomated(ua, null), false, ua);
    }
    assert.equal(
      isAutomated(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1',
        null,
      ),
      false,
    );
    for (const purpose of ['prefetch', 'prefetch;prerender', 'preview']) assert.equal(isAutomated(CHROME, purpose), true, purpose);
  });

  test('istek gövdesi: anahtar biçimi, tepki ve randevu alanları doğrulanır', () => {
    const ok = (b) => presentationBody.safeParse(b).success;
    const pid = '11111111-1111-4111-8111-111111111111';
    assert.ok(ok({ action: 'get', token: TOKEN }));
    assert.ok(!ok({ action: 'get', token: 'kisa' }));
    assert.ok(!ok({ action: 'sil', token: TOKEN }));
    assert.ok(ok({ action: 'feedback', token: TOKEN, propertyId: pid, reaction: 'clear' }));
    assert.ok(!ok({ action: 'feedback', token: TOKEN, propertyId: pid, reaction: 'nefret' }));
    assert.ok(!ok({ action: 'view', token: TOKEN, propertyId: 'x' }));
    const appt = {
      action: 'appointment',
      token: TOKEN,
      requestId: pid,
      propertyId: null,
      fullName: 'Sentetik Kişi',
      phone: '0555 600 00 01',
      email: '',
      message: '',
      kvkk: true,
    };
    assert.ok(ok(appt));
    assert.ok(!ok({ ...appt, kvkk: false }), 'KVKK onayı zorunlu');
    assert.ok(!ok({ ...appt, phone: '', email: '' }), 'telefon ya da e-posta zorunlu');
    assert.ok(ok({ ...appt, phone: '', email: 'kisi@example.test' }));
    assert.ok(!ok({ ...appt, phone: '123' }));
    assert.ok(!ok({ ...appt, requestId: 'x' }));
    assert.ok(!ok({ ...appt, message: 'a'.repeat(1001) }));
  });

  test('ilan durumu eşlemesi veritabanıyla aynı', () => {
    assert.deepEqual(['published', 'sold', 'rented', 'draft', 'pending', 'archived'].map(stateOfStatus), [
      'active',
      'sold',
      'rented',
      'unavailable',
      'unavailable',
      'unavailable',
    ]);
    assert.match(
      read('supabase/pending/20270301000001_presentations.sql'),
      /case p\.status when 'published' then 'active' when 'sold' then 'sold' when 'rented' then 'rented'\s+else 'unavailable' end/,
    );
  });

  test('PS-20 hata raporu yolu: eski biçimli bağlantıdaki anahtar maskelenir; parça zaten raporlanmaz', () => {
    assert.equal(tokenFromLegacyPath(`/koleksiyon/${TOKEN}`), TOKEN);
    assert.equal(tokenFromLegacyPath('/koleksiyon/kisa'), null);
    assert.equal(tokenFromLegacyPath(`/ilan/${TOKEN}`), null);
    assert.equal(maskPresentationPath(`/koleksiyon/${TOKEN}`), '/koleksiyon/[gizli]');
    assert.equal(cleanPath(`/koleksiyon/${TOKEN}?x=1`), '/koleksiyon/[gizli]');
    assert.equal(cleanPath(`/t/ofis/koleksiyon/${TOKEN}`), '/t/ofis/koleksiyon/[gizli]');
    assert.equal(cleanPath(`/s#${TOKEN}`), '/s');
    assert.equal(cleanPath('/ilan/ornek-ilan'), '/ilan/ornek-ilan');
  });
});

describe('P4-2 kaynak sözleşmeleri', () => {
  const shell = read('src/app/t/[tenant]/s/page.tsx');
  const legacy = read('src/app/t/[tenant]/koleksiyon/[token]/page.tsx');
  const api = read('src/app/api/sunum/route.ts');
  const view = read('src/components/presentation/presentation-view.tsx');

  test('PS-09 / PS-22 sayfa kabukları sunucuda anahtarı işlemez: veritabanı çağrısı, yönlendirme ve anahtar okuma yok', () => {
    for (const [name, src] of [
      ['/s', shell],
      ['/koleksiyon/[token]', legacy],
    ]) {
      const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      assert.doesNotMatch(code, /\.rpc\(|createAnonClient|createServiceClient|supabase/, `${name}: veritabanı çağrısı`);
      assert.doesNotMatch(code, /redirect\(|permanentRedirect\(|headers\(\)/, `${name}: yönlendirme / başlık`);
      assert.doesNotMatch(code, /\btoken\b(?!\])/, `${name}: anahtar okunmaz`);
      assert.match(code, /robots: \{ index: false, follow: false, nocache: true \}/);
      assert.match(code, /referrer: 'no-referrer'/);
      assert.match(code, /<noscript>/);
    }
  });

  test('anahtar yalnız POST gövdesinde gider; açılış 2 sn görünürlükten sonra bildirilir; eski yol parçaya çevrilir', () => {
    assert.match(view, /fetch\('\/api\/sunum', \{\s*method: 'POST'/);
    assert.match(view, /referrerPolicy: 'no-referrer'/);
    assert.match(view, /credentials: 'omit'/);
    assert.doesNotMatch(view, /fetch\(`[^`]*\$\{[^}]*token/i, 'anahtar adres satırına yazılmaz');
    assert.match(view, /window\.history\.replaceState\(null, '', `\/s#\$\{legacy\[1\]\}`\)/);
    assert.match(view, /document\.visibilityState !== 'visible'/);
    assert.match(view, /\}, 2000\);/);
    assert.match(view, /kesin insan doğrulaması değildir|Danışman notu/);
  });

  test('uç nokta: yalnız POST; önbellek ve Referer kapalı; kiracı doğrulanır; bot işlenmez; müşteriye ileti gönderen çağrı yok', () => {
    assert.doesNotMatch(api, /export async function GET/);
    assert.match(api, /'Cache-Control': 'private, no-store'/);
    assert.match(api, /'Referrer-Policy': 'no-referrer'/);
    // Kapalı varsayılan: bulunan sunum kurum kimliği taşımıyorsa ya da kurum farklıysa bulunamadı (kimlik yoksa denetim ATLANMAZ)
    assert.ok(
      api.includes("if (raw.status !== 'not_found' && raw.status !== 'rate_limited' && rawOrg !== tenant.id) return reply({ status: 'not_found' });"),
      'okumada kiracı denetimi (kapalı varsayılan)',
    );
    assert.doesNotMatch(api, /'organization_id' in raw && raw\.organization_id !== tenant\.id/, 'kimlik yoksa atlayan eski denetim kalmadı');
    assert.doesNotMatch(api, /own\.organization_id && own\.organization_id !== tenant\.id/, 'kimlik yoksa atlayan eski denetim kalmadı');
    assert.ok(api.indexOf('if (automated) return reply') < api.indexOf("service.rpc('present_get'"), 'bot denetimi veritabanı çağrısından önce');
    // Beğeni, görüntüleme, açılış ve randevu işlemleri de kiracı denetiminden SONRA çalışır
    const guard = api.indexOf(
      "if (own.status !== 'not_found' && own.status !== 'rate_limited' && own.organization_id !== tenant.id) return reply({ status: 'not_found' });",
    );
    assert.ok(guard > 0, 'işlemlerde kiracı denetimi');
    for (const fn of ['present_seen', 'present_view', 'present_feedback', 'present_request_appointment']) {
      assert.ok(guard < api.indexOf(`service.rpc('${fn}'`), `${fn} kiracı denetiminden sonra`);
    }
    assert.doesNotMatch(code(api), /sendEmail|resend|whatsapp|sms/i, 'müşteriye otomatik ileti yok');
    assert.doesNotMatch(api, /console\.(log|error|warn)\([^)]*(token|body)/, 'anahtar günlüğe yazılmaz');
    // Ham IP veritabanına gitmez: yalnız HMAC ve tuzlu özet
    assert.doesNotMatch(api, /x-forwarded-for/);
  });

  test('randevu penceresi: istek 15 sn sonra zaman aşımına uğrar; gönderim sürerken çift gönderim ve kapatma yok; onayda odak iletiye geçer', () => {
    // Zaman aşımı AbortController ile kurulur: AbortSignal.timeout eski tarayıcılarda yoktur ve orada her isteği düşürürdü
    assert.match(view, /const REQUEST_TIMEOUT_MS = 15_000;/);
    assert.match(view, /const controller = new AbortController\(\);\n\s+const timer = setTimeout\(\(\) => controller\.abort\(\), REQUEST_TIMEOUT_MS\);/);
    assert.match(view, /signal: controller\.signal,/);
    assert.match(view, /\} finally \{\n\s+clearTimeout\(timer\);/);
    assert.doesNotMatch(code(view), /AbortSignal\.timeout/);
    assert.match(view, /if \(pending\) return;/);
    assert.match(view, /onClick=\{onClose\} disabled=\{pending\}/);
    assert.match(view, /e\.target === e\.currentTarget && !pending && onClose\(\)/);
    assert.match(view, /if \(done\) doneRef\.current\?\.focus\(\);/);
  });
  test('PS-21 ölçüm: sunum sayfaları Vercel Analytics / Speed Insights olaylarından düşürülür', () => {
    const insights = read('src/components/common/vercel-insights.tsx');
    assert.match(insights, /if \(isPresentationUrl\(\(event as \{ url\?: unknown \} \| null\)\?\.url\)\) return null;/);
    assert.match(insights, /path === '\/s' \|\| path\.startsWith\('\/s\/'\) \|\| path\.startsWith\('\/koleksiyon\/'\)/);
  });

  test('panel bağlantıları yeni biçimde üretilir (/s#anahtar); proxy sunum sayfalarını dizine kapatır', () => {
    assert.match(read('src/app/admin/(panel)/koleksiyonlar/page.tsx'), /officeSiteHref\(tenant\?\.siteAddress, '\/s#'\)/);
    assert.match(read('src/app/admin/(panel)/koleksiyonlar/[id]/page.tsx'), /officeSiteHref\(tenant\?\.siteAddress, '\/s#'\)/);
    assert.match(read('src/components/admin/crm/collection-form.tsx'), /setLink\(officeSiteHref\(siteBase, `\/s#\$\{res\.data\.token\}`\)\)/);
    assert.match(read('src/proxy.ts'), /isUnderPath\(pathname, '\/koleksiyon'\) \|\| pathname === '\/s'/);
  });

  test('gizli anahtar: IP_HASH_SALT yeniden kullanılmaz; anahtar yoksa etkileşim kapalı, sunum salt okunur', () => {
    const server = read('src/modules/presentations/server.ts');
    assert.match(server, /process\.env\.SUNUM_ZIYARETCI_ANAHTARI/);
    assert.doesNotMatch(code(server), /IP_HASH_SALT|ipHashSalt/);
    assert.match(server, /secret\(\)\.length >= 32/);
    assert.match(api, /const interactive = !!service && presentationSecretReady\(\);/);
    assert.match(api, /if \(!interactive\) return reply\(\{ status: 'unavailable' \}\);/);
    assert.match(read('.env.example'), /^SUNUM_ZIYARETCI_ANAHTARI=$/m);
  });
});
