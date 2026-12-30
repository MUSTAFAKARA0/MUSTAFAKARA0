// Yeni talep e-postası: okuma hatasında bildirim sessizce kaybolmaz.
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://sahte.test';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';
process.env.EMAIL_PROVIDER = 'none';

import { after, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { postgrestFake, uuid } from '../support/postgrest-fake.mjs';

const { leadNotificationRecipients, notifyNewLead } = await import('@/modules/notifications/lead');

const DOWN = { status: 500, body: { code: '57014', message: 'canceling statement due to statement timeout' } };
const LEAD = { id: uuid(9), source: 'contact_form', intent: null, message: null, created_at: '2026-01-05T10:00:00Z', customer: null, property: null, appointments: [] };
const TENANT = { id: uuid(1), name: 'Örnek Ofis', panelBaseUrl: 'https://panel.example.test' };
const realFetch = globalThis.fetch;
const realError = console.error;
console.error = () => {};
after(() => {
  globalThis.fetch = realFetch;
  console.error = realError;
});

/** `down` tabloları okunamaz; yazılan bildirim kayıtlarını döndürür */
function office({ down = [], emails = ['ofis@example.test'], enabled = true } = {}) {
  const rows = {
    organization_notification_settings: [{ notify_new_lead: enabled, emails }],
    organization_settings: [{ email: 'sirket@example.test' }],
    leads: [LEAD],
  };
  const { calls, fetch } = postgrestFake(({ table }) => (down.includes(table) ? DOWN : (rows[table] ?? [])));
  globalThis.fetch = fetch;
  return () => calls.filter((c) => c.table === 'notification_deliveries' && c.method === 'POST').map((c) => JSON.parse(c.body));
}

describe('yeni talep bildirimi', () => {
  test('ofis e-postası okunamasa da ayarlardaki adreslere gider; adres yoksa hata gizlenmez', async () => {
    office({ down: ['organization_settings'] });
    assert.deepEqual((await leadNotificationRecipients(TENANT.id)).emails, ['ofis@example.test']);
    office({ emails: [] });
    assert.deepEqual((await leadNotificationRecipients(TENANT.id)).emails, ['sirket@example.test']);
    office({ emails: [], down: ['organization_settings'] });
    await assert.rejects(leadNotificationRecipients(TENANT.id), /Ofis ayarları okunamadı/);
  });

  test('alıcı ya da talep okunamazsa "başarısız" kaydı kalır; kayıtta veritabanı iletisi yok', async () => {
    for (const [down, recipients] of [['organization_notification_settings', []], ['leads', ['ofis@example.test']]]) {
      const saved = office({ down: [down] });
      await notifyNewLead(TENANT, LEAD.id);
      const [row, ...rest] = saved();
      assert.deepEqual([row?.status, row?.lead_id, row?.recipients, row?.error, rest.length], ['failed', LEAD.id, recipients, 'read_failed', 0], down);
    }
  });

  test('okuma sağlamken tek kayıt yazılır; bildirim kapalıysa gönderilmez', async () => {
    const saved = office({ enabled: false });
    await notifyNewLead(TENANT, LEAD.id);
    assert.deepEqual(saved().map((r) => [r.status, r.error]), [['skipped', 'disabled']]);
  });
});
