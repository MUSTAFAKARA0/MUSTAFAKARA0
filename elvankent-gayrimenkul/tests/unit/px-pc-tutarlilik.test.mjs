/**
 * OP22 H · PC (yetki temizliği) ve PX (elle dönem uzatma) için statik tutarlılık denetimleri (veritabanı gerekmez).
 *
 *   PCT-01  PC geri dönüş listesi (05) tam 195 yetkiyi geri verir: 127 TRUNCATE/REFERENCES/TRIGGER + 8 platform tablosu
 *           + 60 sıra; README'deki sayılarla aynı
 *   PCT-02  sayı kapıları tutarlı: 01, 03 ve 05 önceki durumu '127 / 12 / 60', 04 sonrası '0 / 4 / 0' bekler;
 *           12 − 8 = 4 (platform yöneticisinin authenticated SELECT/UPDATE'i kalır); 03'teki dört revoke = pending
 *   PCT-03  uygulama kodu kaldırılan yetkilere dayanmaz: platform_leads'e istemciden ekleme/silme yok, TRUNCATE yok,
 *           anonim istemciyle platform_* erişimi yok
 *   PXT-01  PX yalnız authenticated'a açılır; service_role/anon/public kapalı; security definer + boş search_path;
 *           olay kimliği sunucuda üretilir (istemci parametresi yok); yetki denetimi ilk adım
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(path.join(root, p), 'utf8');
const PC = 'supabase/ops/privilege_cleanup/';

/** "grant a, b on table x, y to rol;" satırlarını (rol, tür, yetki, nesne) dörtlülerine açar */
function grants(sql) {
  const out = [];
  for (const m of sql.matchAll(/^grant (.+?) on (table|sequence) (.+?) to (\w+);$/gm)) {
    for (const p of m[1].split(',').map((x) => x.trim())) {
      for (const o of m[3].split(',').map((x) => x.trim())) out.push({ rol: m[4], tur: m[2], yetki: p, nesne: o });
    }
  }
  return out;
}

describe('PC yetki temizliği: sayılar', () => {
  const rb = grants(read(`${PC}05_rollback.sql`));
  const platform = rb.filter((g) => g.tur === 'table' && ['select', 'insert', 'update', 'delete'].includes(g.yetki));

  test('PCT-01 05 tam 195 yetki: 127 + 8 + 60; tekrar yok; README ile aynı', () => {
    const key = (g) => `${g.rol}|${g.tur}|${g.yetki}|${g.nesne}`;
    assert.equal(new Set(rb.map(key)).size, rb.length, 'aynı yetki iki kez verilmiyor');
    const a = rb.filter((g) => g.tur === 'table' && ['truncate', 'references', 'trigger'].includes(g.yetki));
    const c = rb.filter((g) => g.tur === 'sequence');
    assert.equal(a.length, 127);
    assert.equal(platform.length, 8);
    assert.equal(c.length, 60);
    assert.equal(rb.length, 195);
    assert.deepEqual([...new Set(platform.map((g) => g.nesne))].sort(), ['public.platform_leads', 'public.platform_settings']);
    assert.ok(c.every((g) => g.rol === 'anon' && ['usage', 'select', 'update'].includes(g.yetki)));
    assert.equal(new Set(c.map((g) => g.nesne)).size, 20, '20 sıra');
    // authenticated: yalnız platform_leads INSERT / DELETE (SELECT / UPDATE platform yöneticisi için kalır)
    assert.deepEqual(platform.filter((g) => g.rol === 'authenticated').map((g) => g.yetki).sort(), ['delete', 'insert']);
    const readme = read(`${PC}README.md`);
    assert.match(readme, /toplam 195 yetki/);
    assert.match(readme, /\(127\)/);
    assert.match(readme, /\(60\)/);
    assert.match(readme, /6 \+ 2/);
  });

  test('PCT-02 sayı kapıları: önce 127 / 12 / 60 (01, 03, 05), sonra 0 / 4 / 0 (04); 03 revoke = pending', () => {
    for (const f of ['01_preflight.sql', '03_apply.sql', '05_rollback.sql']) {
      assert.ok(read(PC + f).includes("'127 / 12 / 60'"), `${f}: önceki durum kapısı`);
    }
    assert.ok(read(`${PC}04_postflight.sql`).includes("'0 / 4 / 0'"));
    // 12 = anon'un platform tablolarındaki 6'sı + authenticated'ın 2'si (kalkar) + authenticated'ın SELECT/UPDATE 4'ü (kalır)
    assert.equal(platform.filter((g) => g.rol === 'anon').length, 6);
    assert.equal(12 - platform.length, 4);
    const revokes = (s) => [...s.matchAll(/^revoke .+ from (anon|authenticated|anon, authenticated);$/gm)].map((m) => m[0]);
    const pending = read('supabase/pending/20270329000001_privilege_cleanup.sql');
    assert.equal(revokes(pending).length, 4);
    assert.deepEqual(revokes(read(`${PC}03_apply.sql`)), revokes(pending));
  });
});

describe('PC yetki temizliği: uygulama kodu kaldırılan yetkilere dayanmaz', () => {
  const files = [];
  const walk = (d) => {
    for (const f of readdirSync(path.join(root, d))) {
      const p = `${d}/${f}`;
      if (statSync(path.join(root, p)).isDirectory()) walk(p);
      else if (/\.(ts|tsx|mjs|js)$/.test(f) && !p.startsWith('src/types/')) files.push(p);
    }
  };
  walk('src');

  test('PCT-03 platform_leads ekleme/silme, TRUNCATE ve anonim istemciyle platform_* erişimi yok', () => {
    assert.ok(files.length > 100, `taranan dosya: ${files.length}`);
    for (const f of files) {
      const s = read(f);
      // Oturum istemcisinde bu yetki yoktur; tek yazım, süper yönetici denetiminden sonra sunucu istemcisiyle silmedir (talep silme)
      const yazim = [...s.matchAll(/([\w.]+)\s*\.from\(['"]platform_leads['"]\)\s*\.(insert|delete|upsert)\(/g)].map((m) => `${m[1]} ${m[2]}`);
      const beklenen = f.endsWith('src/app/actions/karay-admin.ts') ? ['service delete'] : [];
      assert.deepEqual(yazim, beklenen, `${f}: platform_leads yazımı`);
      if (beklenen.length) {
        const eylem = s.slice(s.indexOf('function deleteKarayLead('), s.indexOf(".from('platform_leads').delete("));
        assert.match(eylem, /await requireSuperAdmin\(\)[^]*const service = createServiceClient\(\)/, 'önce yetki, sonra sunucu istemcisi');
      }
      assert.doesNotMatch(s, /\btruncate\s+(table\s+)?public\./i, `${f}: TRUNCATE`);
      if (/createAnonClient|createPublicClient/.test(s)) {
        assert.doesNotMatch(s, /from\(['"]platform_(leads|settings)['"]\)/, `${f}: anonim istemciyle platform tablosu`);
      }
    }
    // Ziyaretçi KARAYS formu fonksiyonla çalışır (PC'nin dayandığı yol)
    assert.match(read('src/app/actions/karay.ts'), /submit_platform_lead/);
  });
});

describe('PX elle dönem uzatma: yetki ve gövde', () => {
  const px = read('supabase/pending/20270607000001_payment_manual_extension.sql');

  test('PXT-01 yalnız authenticated çalıştırır; tanımlayıcı, boş search_path; olay kimliği sunucuda; yetki ilk adım', () => {
    assert.match(px, /security definer\nset search_path = ''/);
    assert.match(px, /revoke all on function public\.platform_extend_subscription\(uuid, timestamptz, text\) from public, anon, authenticated, service_role;/);
    const grantsTo = [...px.matchAll(/^grant execute on function public\.platform_extend_subscription\([^)]*\) to (\w+);$/gm)].map((m) => m[1]);
    assert.deepEqual(grantsTo, ['authenticated']);
    assert.match(px, /if not \(coalesce\(\(select public\.is_super_admin\(\)\), false\) and \(select public\.session_aal\(\)\) = 'aal2'\) then/);
    // İmzada olay kimliği parametresi yok; kimlik gen_random_uuid ile üretilir
    assert.match(px, /create or replace function public\.platform_extend_subscription\(\n {2}p_org uuid,\n {2}p_period_end timestamptz,\n {2}p_note text default null\n\)/);
    assert.match(px, /v_event_id := 'manual-ext-' \|\| gen_random_uuid\(\)::text;/);
    const body = px.slice(px.indexOf('as $$'));
    const i = (s) => body.indexOf(s);
    assert.ok(i("'forbidden'") > 0 && i("'forbidden'") < i("'not_found'") && i("'not_found'") < i('pg_advisory_xact_lock'), 'sıra: yetki → kurum → kilit');
  });
});
