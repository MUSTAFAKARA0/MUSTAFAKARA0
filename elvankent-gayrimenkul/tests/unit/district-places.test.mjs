/** İlçe mahallelerinin yüklenmesi: hata sonsuz "yükleniyor" bırakmaz, yeniden denenir; her ilçe bir kez istenir. */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { createDistrictPlaces } from '@/modules/properties/district-places';

const settle = () => new Promise((r) => setTimeout(r, 0));

describe('ilçe mahalleleri', () => {
  test('DP-01 yükleniyor → hazır; aynı ilçe ikinci kez istenmez', async () => {
    const asked = [];
    const store = createDistrictPlaces(async (id) => (asked.push(id), [{ id: 1 }]));
    let ticks = 0;
    const stop = store.subscribe(() => ticks++);
    assert.equal(store.get(7), undefined);
    store.request(7);
    store.request(7);
    assert.deepEqual(store.get(7), { status: 'loading', items: [] });
    await settle();
    assert.deepEqual(store.get(7), { status: 'ready', items: [{ id: 1 }] });
    store.request(7);
    assert.deepEqual(asked, [7]);
    assert.equal(ticks, 2);
    stop();
    store.request(8);
    assert.equal(ticks, 2);
  });

  test('DP-02 hata "yükleniyor"da kalmaz (eşzamanlı fırlatılan dahil); yeniden denenince yüklenir', async () => {
    for (const fail of [() => Promise.reject(new Error('ağ')), () => { throw new Error('ağ'); }]) {
      let broken = true;
      const store = createDistrictPlaces((id) => (broken ? fail() : Promise.resolve([id])));
      store.request(7);
      await settle();
      assert.deepEqual(store.get(7), { status: 'error', items: [] });
      broken = false;
      store.request(7);
      assert.equal(store.get(7).status, 'loading');
      await settle();
      assert.deepEqual(store.get(7), { status: 'ready', items: [7] });
    }
  });

  test('DP-03 geciken eski ilçe yanıtı yeni ilçenin listesine karışmaz; boş ilçe hata değildir', async () => {
    const pending = {};
    const store = createDistrictPlaces((id) => new Promise((resolve) => (pending[id] = resolve)));
    store.request(1);
    store.request(2);
    await settle();
    pending[2]([]);
    await settle();
    pending[1](['eski']);
    await settle();
    assert.deepEqual(store.get(2), { status: 'ready', items: [] });
    assert.deepEqual(store.get(1).items, ['eski']);
  });
});
