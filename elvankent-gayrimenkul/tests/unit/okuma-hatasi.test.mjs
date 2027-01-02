// Okuma hatası "kayıt yok" gibi görünmez: kaynaktaki her okumanın hatası alınır; okunamayan kayıt hata ekranına düşer.
process.env.NEXT_PUBLIC_SUPABASE_URL ||= 'http://sahte.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||= 'anon';

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { postgrestFake, uuid } from '../support/postgrest-fake.mjs';
import { READ_RPCS } from '../../src/lib/supabase/read-deadline.ts';
import { ReadError, readOrThrow } from '../../src/lib/supabase/read.ts';
import { toActionFailure } from '../../src/platform/actions.ts';
import { scanEmptied, scanReads } from './okuma-hatasi-tarama.mjs';

const ctxOf = (supabase) => ({ supabase, org: { id: uuid(1), slug: 'ofis' }, user: { id: uuid(2) }, can: () => true, hasFeature: () => true, canUseFeature: () => true });
const DOWN = () => ({ status: 500, body: { code: '57014', message: 'canceling statement due to statement timeout' } });

/** Tarama sonucu izleyemiyor (sorgu bir işlevden dönüyor ya da ortak bir işleve veriliyor); hatanın nerede alındığı elle bakıldı */
const REVIEWED = {
  'app/api/admin/export/[entity]/route.ts': 'loadExportRows hatayı fırlatır',
  'app/api/cron/media-cleanup/route.ts media_stray_cursor': 'sweepStray hatayı sonucuna yazar',
  'modules/content/queries.ts posts': 'publishedPosts yalnız sorguyu kurar; dört kullananı hatayı fırlatır',
  'modules/crm/personal-data.ts': 'bölüm okuyucu hatada dosyayı eksik sayar ve üretmez',
  'modules/properties/admin-queries.ts properties': 'süzgeçli sorgu sonradan beklenir; hata fırlatılır',
  'modules/properties/queries.ts properties': 'baseCardQuery yalnız sorguyu kurar; yabancı para sayısı countForeign içinde',
  'platform/auth/session.ts org_feature_set': 'withFeatures hatada yazmayı kapatır',
  'platform/tenant/tenant.ts organizations': 'koşullu sorgu aynı satırda beklenir; hata fırlatılır',
};

test('kaynaktaki her okumanın hatası alınır', () => {
  const reads = scanReads(fileURLToPath(new URL('../../src', import.meta.url)), READ_RPCS);
  assert.ok(reads.length > 300, `tarama okumaları buluyor (${reads.length})`);
  const at = (r) => `${r.file}:${r.line} ${r.what}`;
  assert.deepEqual(reads.filter((r) => r.result === 'ignored').map(at), [], 'hatası alınmayan okuma: readOrThrow kullanın ya da error değerini ele alın');
  const unknown = reads.filter((r) => r.result === 'unknown');
  const keyOf = (r) => [r.file, `${r.file} ${r.what}`].find((k) => k in REVIEWED);
  assert.deepEqual(unknown.filter((r) => !keyOf(r)).map(at), [], 'izlenemeyen yeni okuma: hatasının alındığına bakıp gerekçesini yazın');
  assert.deepEqual(Object.keys(REVIEWED).filter((k) => !unknown.some((r) => keyOf(r) === k)), [], 'artık gerekmeyen gerekçe');
});

/** Hatada boş değere dönen okumalar: ekranda "kayıt yok" yazmadığı elle bakıldı. Yeni satır eklemeden önce readOrThrow düşünün */
const REVIEWED_EMPTIED = {
  'platform/auth/account-link.ts openSessionUser': 'geçersiz ya da süresi dolmuş oturum: oturum yok demektir; Auth sunucusuna ulaşılamaması ayrı döner',
  'app/actions/media.ts originalExists': 'yeni yükleme adresi istenir; depodaki dosya bir kez yazılır',
  'app/admin/(panel)/abonelik/page.tsx SubscriptionPage': 'yalnız eksik tablo: özellik listesi çıkmaz',
  'app/admin/(panel)/layout.tsx PanelLayout': 'rozet ve abonelik şeridi çıkmaz, panel açılır',
  'app/admin/(panel)/page.tsx DashboardPage': '"Özet yüklenemedi" yazar; kurulum listesi çıkmaz',
  'app/api/cron/media-cleanup/route.ts GET': 'hata ayrıca bildirilir ve yanıta yazılır',
  'app/api/cron/morning-digest/route.ts GET': 'özet gönderilmez, hata kayda geçer',
  'app/platform/(konsol)/odemeler/page.tsx PlatformPaymentsPage': 'ödeme modu kartı "Okunamadı" yazar',
  'app/platform/(konsol)/page.tsx OverviewBody': 'yalnız eksik tablo: kart kayıt henüz yok yazar',
  'app/platform/(konsol)/talepler/page.tsx KarayLeadsPage': 'boş liste yerine "Talepler yüklenemedi" yazar',
  'components/platform/org-payments.tsx OrgPaymentsPanel': 'iade listesi yerine okunamadı uyarısı çıkar',
  'modules/billing/online-status.ts readOnlinePaymentsFlag': 'çevrimiçi ödeme kapalı sayılır',
  'modules/billing/open-ended.ts listOpenEndedOrgIds': 'çağıran satırdaki alanlara döner, kayda yazılır',
  'modules/crm/admin-queries.ts getCollectionActivity': 'yalnız eksik tablo: bölüm çıkmaz',
  'modules/crm/calendar.ts loadCalendar': 'sonuçtaki error alanı takvimde uyarı gösterir',
  'modules/crm/match-events.ts getMatchNewCount': 'kart çıkmaz, kayda yazılır',
  'modules/crm/match-events.ts getMatchMarks': 'düğmeler çıkmaz, kayda yazılır',
  'modules/crm/notifications.ts loadNotifications': 'aynı işlev birkaç satır sonra ok: false döner',
  'modules/crm/notifications.ts unreadCount': 'rozet sayısı: okunamayan bildirim sayılmaz',
  'modules/crm/today.ts getTodayData': 'bölüm "yüklenemedi" yazar; ekip bölümü çıkmaz',
  'modules/karay/profile.ts': 'şirket sayfası sabit bilgilerle açılır',
  'modules/media/finalize.ts finalizeMedia': 'yazma; hata sonuçta ayrıca döner',
  'modules/media/finalize.ts markMediaFailed': 'yazma; hata sonuçta ayrıca döner',
  'modules/media/server.ts listFilesRecursive': 'false eksik liste demektir; çağıran silmeyi durdurur',
  'modules/platform/design-access.ts disabledFamilies': 'yalnız eksik tablo: özellik kapalı görünür',
  'modules/platform/design-access.ts grantedFamilies': 'yalnız eksik tablo: özellik kapalı görünür',
  'modules/platform/design-access.ts selectableFamilies': 'yalnız eksik işlev: özellik kapalı görünür',
  'modules/platform/public-contact.ts': 'iletişim satırı çıkmaz',
  'modules/properties/admin-queries.ts listAdminProperties': 'yabancı para notu çıkmaz',
  'modules/properties/listing-import.ts explainMissing': 'ilanlar yazıldı; eksik sayısı kullanıcıya uyarı olarak döner',
  'modules/properties/queries.ts countForeign': 'yabancı para notu çıkmaz, kayda yazılır',
  'modules/properties/queries.ts getSimilarProperties': 'benzer ilan bölümü çıkmaz, kayda yazılır',
  'platform/audit-write.ts writeSecurityEvent': 'yazma; false yazılmadı demektir',
  'platform/auth/session.ts': 'geçersiz oturum girişe gider; bağlantı hatası önceki satırda fırlatılır',
  'platform/sign-in-throttle.ts countFailures': 'null sayılamadı demektir, kayda yazılır',
  'platform/tenant/tenant.ts loadTenant': 'yalnız eksik işlev: varsayılan görünüm',
};

test('okuma hatasını boş değere çeviren her yerin gerekçesi var', () => {
  const found = scanEmptied(fileURLToPath(new URL('../../src', import.meta.url)));
  const keyOf = (r) => `${r.file} ${r.fn}`.trim();
  assert.deepEqual(found.filter((r) => !(keyOf(r) in REVIEWED_EMPTIED)).map((r) => `${r.file}:${r.line} ${r.text}`), [], 'okuma hatası boş sonuç gibi görünür: readOrThrow kullanın ya da gerekçesini yazın');
  assert.deepEqual(Object.keys(REVIEWED_EMPTIED).filter((k) => !found.some((r) => keyOf(r) === k)), [], 'artık gerekmeyen gerekçe');
});

const { getMapPoints } = await import('@/modules/properties/queries');
const { withSessionReader } = await import('@/site-config/site-reader');

describe('liste ve izin okumaları', async () => {
  const { getTaskEvents } = await import('@/modules/crm/tasks');
  const { getCustomerTimeline, getPipelineSummary, summaryTiles } = await import('@/modules/crm/pipeline');
  const { getCollectionActivity } = await import('@/modules/crm/admin-queries');
  const { grantedFamilies, selectableFamilies } = await import('@/modules/platform/design-access');
  const { getOwnerInvitation } = await import('@/modules/platform/invitations/service');
  const { listPlatformSites } = await import('@/modules/platform/queries');
  const { postCounts } = await import('@/modules/content/admin-queries');
  const READS = {
    'görev geçmişi': [(db) => getTaskEvents(ctxOf(db), uuid(5)), []],
    'satış özeti': [(db) => getPipelineSummary(ctxOf(db)), null],
    'seçki etkinliği': [async (db) => (await getCollectionActivity(ctxOf(db), uuid(5))).available, false],
    'ofisin tasarım izinleri': [(db) => grantedFamilies(db, uuid(1)), { available: false, granted: [] }],
    'seçilebilir tasarımlar': [(db) => selectableFamilies(db, uuid(1)), { available: false, families: [] }],
    'sahip daveti': [(db) => getOwnerInvitation({ supabase: db }, uuid(1)), null],
    'harita konumları': [(db) => withSessionReader(uuid(1), db, () => getMapPoints(uuid(1), [uuid(5)]))],
    'site listesi': [(db) => listPlatformSites({ supabase: db })],
    'yazı sayıları': [(db) => postCounts(ctxOf(db))],
  };

  test('geçici hata boş sonuç gibi dönmez; henüz kurulmamış tablo boş sayılır', async () => {
    for (const [name, [read, empty]] of Object.entries(READS)) {
      await assert.rejects(read(postgrestFake(DOWN).supabase), /okunamadı|yüklenemedi/, name);
      if (empty === undefined) continue;
      // Üye listesi eski kurulumda da vardır
      const missing = ({ table }) => (table === 'rpc/list_org_members' ? [] : { status: 404, body: { code: table.startsWith('rpc/') ? 'PGRST202' : 'PGRST205', message: 'not found' } });
      assert.deepEqual(await read(postgrestFake(missing).supabase), empty, name);
    }
  });

  test('paketi bitmiş ofiste satış özeti ve zaman çizelgesinin reddi hata ekranı açmaz; başka ret yine hatadır', async () => {
    const refused = (message) => postgrestFake(() => ({ status: 400, body: { code: 'P0001', message } })).supabase;
    assert.equal(await getPipelineSummary(ctxOf(refused('plan_feature_missing'))), null);
    await assert.rejects(getPipelineSummary(ctxOf(refused('baska_ret'))), /yüklenemedi/);
    assert.equal(await getCustomerTimeline(ctxOf(refused('plan_feature_missing')), uuid(5)), null);
    await assert.rejects(getCustomerTimeline(ctxOf(refused('baska_ret')), uuid(5)), /yüklenemedi/);
  });

  test('satış özeti yokken panoda kazanılan, kaybedilen ve tahmini değer sıfır gibi yazılmaz', () => {
    assert.deepEqual(summaryTiles(null, 7, false), [{ label: 'Açık talep', value: '7' }]);
    assert.deepEqual(summaryTiles(null, 500, true), [{ label: 'Açık talep', value: '500+' }]);
    const tiles = summaryTiles({ stages: [{ stage: 'a', count: 2, value: 0 }], won: { count: 0, value: 0 }, lost: { count: 3, value: 0 }, lostReasons: {} }, 9, false);
    assert.deepEqual(tiles.map((t) => t.value), ['2', '—', '0', '3'], 'özet varsa gerçek sayılar');
  });
});

test('ilanın ada ve parsel bilgisi okunamazsa düzenleme formu boş alanla açılmaz', async () => {
  const { getEditorData } = await import('@/modules/properties/admin-queries');
  const { supabase } = postgrestFake(({ table }) => (table === 'property_parcels' ? DOWN() : [{ id: uuid(5) }]));
  await assert.rejects(getEditorData(ctxOf(supabase), uuid(5)), /Ada ve parsel okunamadı/);
});

describe('müşteri kartı', async () => {
  const { getCustomerDetail, getLeadDetail } = await import('@/modules/crm/admin-queries');

  test('okuma hatası hata ekranına düşer; kayıt yoksa "bulunamadı"', async () => {
    for (const read of [getCustomerDetail, getLeadDetail]) {
      await assert.rejects(read(ctxOf(postgrestFake(DOWN).supabase), uuid(5)), ReadError);
      assert.equal(await read(ctxOf(postgrestFake(() => []).supabase), uuid(5)), null);
    }
  });

  test('kartın bir bölümü okunamazsa bölüm boş gösterilmez', async () => {
    const { supabase } = postgrestFake(({ table }) => (table === 'appointments' ? DOWN() : [{ id: uuid(5), full_name: 'Deneme' }]));
    await assert.rejects(getCustomerDetail(ctxOf(supabase), uuid(5)), /Randevular okunamadı/);
  });
});

test('readOrThrow: kesin olarak olmayan kayıt hata değildir; bekleyen geçiş yalnız istenince boş sayılır', async () => {
  const fail = (code) => Promise.resolve({ data: null, error: { code, message: 'x' } });
  for (const code of ['PGRST116', '22P02']) assert.equal((await readOrThrow('Kayıt', fail(code))).data, null, code);
  await assert.rejects(readOrThrow('Kayıt', fail('42P01')), ReadError);
  assert.equal((await readOrThrow('Kayıt', fail('42P01'), { pendingSchema: true })).data, null);
  await assert.rejects(readOrThrow('Kayıt', fail('57014'), { pendingSchema: true }), ReadError);
});

test('işlem sırasında okuma hatası: açık ileti, iç ayrıntı yok', () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    const res = toActionFailure(new ReadError('Müşteriler', '57014', 'canceling statement'));
    assert.match(res.error, /okunamadı.*tekrar deneyin/);
    assert.doesNotMatch(res.error, /canceling|57014/);
  } finally {
    console.warn = warn;
  }
});
