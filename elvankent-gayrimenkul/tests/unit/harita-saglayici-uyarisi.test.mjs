// Harita sağlayıcısı seçilip anahtarı girilmezse ücretsiz haritaya dönülür ve kayda tek uyarı düşer.
import { afterEach, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { serverEnv } from '../../src/lib/server-env.ts';

const FILE = '../../src/modules/maps/providers.ts';
let n = 0;
/** "Tek uyarı" durumu modüldedir: her test modülü yeniden yükler */
const load = async (map) => {
  Object.assign(serverEnv.map, { provider: 'osm', apiKey: '', style: '', tileUrl: '', attribution: '' }, map);
  return (await import(`${FILE}?t=${++n}`)).getMapProvider;
};
const warn = console.warn;
let logs;
beforeEach(() => {
  logs = [];
  console.warn = (line) => logs.push(JSON.parse(line));
});
afterEach(() => {
  console.warn = warn;
});

test('ayar eksik: ücretsiz harita sürer, eksik değişkenin adı bir kez yazılır', async () => {
  for (const [map, missing] of [[{ provider: 'maptiler' }, 'MAP_API_KEY'], [{ provider: 'stadia' }, 'MAP_API_KEY'], [{ provider: 'mapbox' }, 'MAP_API_KEY'], [{ provider: 'custom' }, 'MAP_TILE_URL'], [{ provider: 'maptile', apiKey: 'gizli' }, 'MAP_PROVIDER']]) {
    logs.length = 0;
    const get = await load(map);
    assert.deepEqual([get().id, get().id, get().id], ['osm', 'osm', 'osm'], map.provider);
    assert.deepEqual(logs.map((l) => [l.source, l.missing]), [['maps', missing]], map.provider);
    assert.ok(!JSON.stringify(logs).includes('gizli'));
  }
});

test('ayar tam ya da sağlayıcı seçilmemişse uyarı yok', async () => {
  assert.equal((await load({ provider: 'maptiler', apiKey: 'a' }))().id, 'maptiler');
  assert.equal((await load({}))().id, 'osm');
  assert.deepEqual(logs, []);
});
