/**
 * SB-xx · Şifre değişince giden bilgi e-postası. Sunucu eylemi gerçekten çalıştırılır; ağ ve e-posta sağlayıcısı sahtedir.
 *  SB-01 başarı: yanıttan sonra hesabın adresine tek ileti   SB-02 gönderim hatası ve gecikme şifre değişikliğini etkilemez
 *  SB-03 e-posta ayarı yok: istek ve günlük yok               SB-04 başarısız şifre değişikliğinde ileti yok
 *  SB-05 metinde şifre, bağlantı, kod, IP ve kişiye özel bilgi yok
 */
import { beforeEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { deger, eylemOrtami, gunluk } from '../support/eylem-ortami.mjs';

Object.assign(process.env, { EMAIL_PROVIDER: 'resend', RESEND_API_KEY: 'deneme-anahtari', RESEND_API_BASE: 'http://posta.test', EMAIL_FROM: 'KARAYS <bilgi@example.test>' });
const ortam = await eylemOrtami();
const { updatePassword } = await import('@/app/actions/auth');
const { buildPasswordChangedEmail, buildPasswordResetEmail } = await import('@/modules/notifications/auth-emails');
const { serverEnv } = await import('@/lib/server-env');

const ADRES = 'deneme.kisi@example.test';
const SIFRE = 'Yepyeni-Parola-91';
const form = (password = SIFRE, confirm = password) => {
  const fd = new FormData();
  fd.set('password', password);
  fd.set('confirm', confirm);
  return fd;
};
/** Yanıttan sonra çalışan iş (after) */
const sonrasi = async () => {
  for (const is of ortam.sonra) await is();
};
let gonderilen;
let degisen;

function kur(t, { posta = () => Response.json({ id: 'ileti-1' }), authHatasi = null, oturum = true } = {}) {
  ortam.sifirla({ oturum });
  ortam.cevap.profiles = deger([]);
  degisen = [];
  gonderilen = [];
  const { auth } = ortam.ag.supabase;
  const once = auth.getUser;
  auth.getUser = async () => {
    const r = await once();
    if (r.data.user) r.data.user.email = ADRES;
    return r;
  };
  auth.updateUser = async (v) => {
    if (authHatasi) return { data: { user: null }, error: { message: authHatasi } };
    degisen.push(v);
    return { data: {}, error: null };
  };
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    gonderilen.push({ url: String(url), init, govde: JSON.parse(init.body) });
    return posta();
  });
}

describe('şifre değişti bilgisi', () => {
  beforeEach(() => {
    serverEnv.email.provider = 'resend';
  });

  test('SB-01 başarı: ileti yanıttan sonra, yalnız hesabın adresine, bir kez gider', async (t) => {
    kur(t);
    assert.deepEqual(await updatePassword({}, form()), { message: 'Şifreniz güncellendi.' });
    assert.equal(degisen.length, 1);
    assert.equal(gonderilen.length, 0, 'yanıttan önce gönderim yok');
    assert.equal(ortam.sonra.length, 1);
    await sonrasi();
    assert.equal(gonderilen.length, 1);
    const [{ url, init, govde }] = gonderilen;
    assert.equal(url, 'http://posta.test/emails');
    assert.ok(init.signal instanceof AbortSignal, 'süre sınırı var');
    assert.deepEqual(govde.to, [ADRES]);
    assert.equal(govde.subject, 'Hesap şifreniz değiştirildi');
    assert.match(init.headers['Idempotency-Key'], /^password-changed\/[0-9a-f-]{36}$/);
    assert.ok(!JSON.stringify(gonderilen).includes(SIFRE), 'şifre hiçbir alanda yok');
  });

  test('SB-02 sağlayıcı reddederse şifre değişikliği başarılı kalır; günlükte adres maskeli', async (t) => {
    kur(t, { posta: () => Response.json({ name: 'validation_error', message: `gecersiz ${ADRES}` }, { status: 422 }) });
    const satirlar = gunluk(t);
    assert.deepEqual(await updatePassword({}, form()), { message: 'Şifreniz güncellendi.' });
    await sonrasi();
    assert.equal(gonderilen.length, 1);
    assert.equal(satirlar.length, 1);
    assert.match(satirlar[0], /\[password-changed\] email failed.*d\*\*\*@example\.test.*HTTP 422/);
    assert.ok(!satirlar[0].includes(ADRES) && !satirlar[0].includes(SIFRE));
  });

  test('SB-02 sağlayıcı geç kalır ya da hiç ulaşılamazsa: yanıt beklemez, deneme sayısı sınırlı, istisna yok', async (t) => {
    let birak;
    const bekleyen = new Promise((r) => (birak = r));
    kur(t, {
      posta: async () => {
        await bekleyen;
        throw new DOMException('süre doldu', 'TimeoutError');
      },
    });
    const satirlar = gunluk(t);
    assert.deepEqual(await updatePassword({}, form()), { message: 'Şifreniz güncellendi.' }, 'gönderim sürerken yanıt döner');
    const is = sonrasi();
    birak();
    await is;
    assert.equal(gonderilen.length, 2, 'bir yeniden deneme');
    assert.match(satirlar.join('\n'), /TimeoutError/);
    assert.ok(!satirlar.join('\n').includes(ADRES));
  });

  test('SB-03 e-posta ayarı yoksa şifre yine değişir; istek ve hata kaydı yok', async (t) => {
    kur(t);
    serverEnv.email.provider = 'none';
    const satirlar = gunluk(t);
    assert.deepEqual(await updatePassword({}, form()), { message: 'Şifreniz güncellendi.' });
    await sonrasi();
    assert.equal(degisen.length, 1);
    assert.deepEqual([gonderilen, satirlar], [[], []]);
  });

  test('SB-04 başarısız denemede ileti yok: zayıf, eşleşmeyen, reddedilen şifre ve kapalı oturum', async (t) => {
    for (const [ayar, fd] of [
      [{}, form('kisa')],
      [{}, form(SIFRE, 'Baska-Parola-91')],
      [{ authHatasi: 'New password should be different from the old password.' }, form()],
      [{ oturum: false }, form()],
    ]) {
      kur(t, ayar);
      const r = await updatePassword({}, fd);
      assert.ok(r.error && !r.message, JSON.stringify(r));
      assert.equal(ortam.sonra.length, 0);
      await sonrasi();
      assert.equal(gonderilen.length, 0);
      assert.equal(degisen.length, 0);
    }
  });

  test('SB-05 metin: bağlantı, kod, IP ve adres yok; başvuru yolu yazılı', () => {
    const { subject, text, html } = buildPasswordChangedEmail();
    for (const metin of [subject, text, html]) {
      assert.doesNotMatch(metin, /https?:|www\.|href|<a[\s>]|mailto:|token|@/i);
      assert.doesNotMatch(metin.replace(/<[^>]*>/g, ' ').replace(/&#39;/g, "'"), /\d/, 'rakam yok: kod, IP, saat');
    }
    assert.match(text, /Siz yapmadıysanız .*ofis yöneticinize ya da KARAYS'a başvurun/);
    // Aynı gövdeyi kullanan sıfırlama iletisinde düğme durur
    assert.match(buildPasswordResetEmail({ link: 'https://ofis.test/a', platform: false }).html, /<a href="https:\/\/ofis\.test\/a"[^>]*>Şifremi yenile<\/a>/);
  });
});
