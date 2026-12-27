// G-1 / G-2 / G-3 — yetki düzeltmelerinin durağan denetimi (davranış testleri: tests/security/task-visibility,
// task-assignment ve member-admin-guard). Burada: ortak yardımcının üç yerde de kullanıldığı, eski satır içi koşulların
// kalmadığı ve P2-C1 fonksiyonlarının yalnız hedeflenen bölümlerinin değiştiği doğrulanır.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { allOfficesClosed, noAccessMessage } from '@/platform/auth/no-access';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const fnOf = (sql, name) => {
  const i = sql.indexOf(`create or replace function public.${name}(`);
  assert.ok(i >= 0, `${name} bulunamadı`);
  return sql.slice(i, sql.indexOf('\n$$;\n', i) + 5);
};
const lines = (s) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('--'));
/** `next` içinde olup `prev` içinde olmayan satırlar ve tersi */
const delta = (prev, next) => {
  const a = lines(prev);
  const b = lines(next);
  return { added: b.filter((l) => !a.includes(l)), removed: a.filter((l) => !b.includes(l)) };
};

const ts = read('supabase/pending/20270308000001_task_scope.sql');
const p2c1 = read('supabase/pending/20261229000001_tasks_today.sql');
const mg = read('supabase/pending/20270315000001_member_admin_guard.sql');
const CALL = /public\.crm_task_visible\((o|r)\.organization_id, \1\.assigned_to, \1\.created_by, \1\.customer_id\)/;

describe('G-1 görev görünürlüğü: tek yardımcı', () => {
  test("AZ-01 kural tek yerde: alt sorgusuz ve SET'siz (politikanın içine açılır), NULL dönmez, ziyaretçiye kapalı", () => {
    const rule = fnOf(ts, 'crm_task_visible_for');
    const body = rule.slice(rule.indexOf('as $$'));
    assert.match(rule, /language sql\nstable\nsecurity invoker\nas \$\$/);
    assert.doesNotMatch(rule, /\bset search_path\b/, 'SET içe açmayı engeller');
    assert.doesNotMatch(body.replace(/^\s*select coalesce\(/m, ''), /\bselect\b/, 'alt sorgu içe açmayı engeller');
    assert.match(body, /select coalesce\(/);
    assert.match(body, /, false\);\n\$\$;/);
    assert.match(body, /p_uid in \(p_assigned, p_created\)/);
    assert.match(body, /p_customer is null or public\.crm_customer_visible\(p_customer\)/);
    // Gövdedeki bütün fonksiyon adları şema nitelikli (search_path'e bağlı değil)
    for (const m of body.matchAll(/([a-z_.]+)\(/g)) assert.match(m[1], /^(coalesce|any|in|or|and|public\.crm_customer_visible)$/, m[1]);
    const entry = fnOf(ts, 'crm_task_visible');
    assert.match(entry, /security invoker\nset search_path = ''/);
    assert.match(
      entry,
      /select public\.crm_task_visible_for\(p_org, p_assigned, p_created, p_customer, \(select auth\.uid\(\)\),\n\s+array\(select public\.crm_all_org_ids\(\)\), array\(select public\.crm_pool_org_ids\(\)\)\);/,
    );
    for (const sig of ['crm_task_visible\\(uuid, uuid, uuid, uuid\\)', 'crm_task_visible_for\\(uuid, uuid, uuid, uuid, uuid, uuid\\[\\], uuid\\[\\]\\)']) {
      assert.match(ts, new RegExp(`revoke all on function public\\.${sig} from public, anon;`));
      assert.match(ts, new RegExp(`grant execute on function public\\.${sig} to authenticated;`));
    }
  });
  test('AZ-02 okuma politikası kuralı doğrudan, iki yazma fonksiyonu girişiyle çağırır; satır içi eski koşul kalmaz', () => {
    const policy = ts.slice(ts.indexOf('create policy tasks_read'), ts.indexOf(');\n', ts.indexOf('create policy tasks_read')));
    assert.match(
      policy,
      /and public\.crm_task_visible_for\(organization_id, assigned_to, created_by, customer_id, \(select auth\.uid\(\)\),\n\s+\(select array\(select public\.crm_all_org_ids\(\)\)\), \(select array\(select public\.crm_pool_org_ids\(\)\)\)\)/,
    );
    assert.match(policy, /user_org_ids\('leads\.read'\)/);
    assert.match(policy, /crm_task_org_ids\(false\)/);
    for (const name of ['crm_save_task', 'crm_set_task_status']) {
      const fn = fnOf(ts, name);
      assert.match(fn, CALL, name);
      assert.doesNotMatch(fn, /assigned_to = v_uid or [or]\.created_by = v_uid/, `${name}: satır içi görünürlük koşulu`);
      assert.doesNotMatch(fn, /crm_pool_org_ids/, `${name}: satır içi görünürlük koşulu`);
    }
  });
  test('AZ-03 crm_set_task_status: P2-C1 tanımından yalnız görünürlük koşulu değişti', () => {
    const d = delta(fnOf(p2c1, 'crm_set_task_status'), fnOf(ts, 'crm_set_task_status'));
    assert.equal(d.added.length, 1);
    assert.match(d.added[0], CALL);
    assert.equal(d.removed.length, 2);
    for (const l of d.removed) assert.match(l, /crm_all_org_ids|crm_pool_org_ids/);
  });
});

describe('G-2 görev sorumlusu: yalnız sahip / yönetici', () => {
  test('AZ-04 crm_save_task: P2-C1 tanımından yalnız görünürlük ve atama bölümleri değişti', () => {
    const d = delta(fnOf(p2c1, 'crm_save_task'), fnOf(ts, 'crm_save_task'));
    for (const l of d.removed) assert.match(l, /v_all|crm_pool_org_ids|forbidden_assignment|Görevi yalnız kendinize/, `beklenmeyen silinen satır: ${l}`);
    for (const l of d.added) {
      assert.match(l, /v_mgr|crm_task_visible|forbidden_assignment|assigned_to|p_id is null then|hint = 'Görev sorumlusunu/, `beklenmeyen eklenen satır: ${l}`);
    }
    assert.ok(d.added.length <= 9, `eklenen satır: ${d.added.length}`);
  });
  test('AZ-05 atama kuralı yönetici kümesine bağlı; danışman yalnız kendine açar ya da sorumlusuz görevi kendine alır', () => {
    const fn = fnOf(ts, 'crm_save_task');
    assert.match(fn, /v_mgr := v_org in \(select public\.crm_manager_org_ids\(\)\);/);
    assert.match(fn, /if not v_mgr then\n\s+if p_id is null then\n\s+if r\.assigned_to is distinct from v_uid then/);
    assert.match(fn, /elsif r\.assigned_to is distinct from o\.assigned_to and not \(o\.assigned_to is null and r\.assigned_to = v_uid\) then/);
    assert.doesNotMatch(fn, /if not v_all and \(r\.assigned_to/);
  });
  test('AZ-06 panel: sorumlu seçimi "atayabilir" hakkına, sorumluya göre süzme "tümünü görür" hakkına bağlı', () => {
    assert.match(read('src/modules/crm/tasks.ts'), /assignOthers: mode\.canAssign, seesAll: mode\.seesAll/);
    assert.match(read('src/app/admin/(panel)/gorevler/page.tsx'), /access\.seesAll \? \(\[\['atanmamis'/);
  });
});

describe('G-3 yönetici başka yöneticiyi yönetemez', () => {
  test('AZ-07 tetikleyici: güncelleme ve silmeden önce, satır başına; fonksiyon definer, boş search_path, istemciye kapalı', () => {
    const fn = fnOf(mg, 'organization_members_admin_guard');
    assert.match(fn, /security definer\nset search_path = ''/);
    assert.match(mg, /revoke all on function public\.organization_members_admin_guard\(\) from public, anon, authenticated, service_role;/);
    assert.match(
      mg,
      /create trigger organization_members_admin_guard\n\s+before update or delete on public\.organization_members\n\s+for each row execute function/,
    );
  });
  test('AZ-08 kural: yalnız başka bir yöneticinin satırı; sahip, sistem ve süper yönetici serbest; rol, durum ve silme kapsanır', () => {
    const fn = fnOf(mg, 'organization_members_admin_guard');
    assert.match(fn, /if v_actor is null or public\.is_super_admin\(\) then/);
    assert.match(fn, /if old\.role <> 'admin' or old\.user_id = v_actor then/);
    assert.match(fn, /m\.status = 'active' and m\.role = 'owner'/);
    assert.match(
      fn,
      /if tg_op = 'DELETE' or new\.role is distinct from old\.role or new\.status is distinct from old\.status then\n\s+raise exception 'admin_peer_forbidden' using errcode = '42501'/,
    );
  });
  test('AZ-09 sunucu eylemleri: rol, durum ve çıkarma işlemlerinde aynı kural (anlaşılır ileti için)', () => {
    const src = read('src/app/actions/admin-users.ts');
    assert.match(
      src,
      /function assertPeerAdminRules\(ctx: OrgContext, targetRole: OrgRole\) \{\n\s+if \(targetRole === 'admin' && ctx\.role === 'admin'\) throw new ForbiddenError/,
    );
    for (const name of ['updateMemberRole', 'setMemberStatus', 'removeMember']) {
      const i = src.indexOf(`export async function ${name}(`);
      const body = src.slice(i, src.indexOf('\nexport async function ', i + 1));
      assert.match(body, /assertPeerAdminRules\(ctx, member\.role\);/, name);
      assert.ok(body.indexOf('assertPeerAdminRules') < body.indexOf(".from('organization_members')"), `${name}: denetim yazmadan önce`);
    }
  });
});

describe('erişimi olmayan kişiye açıklama', () => {
  test('AZ-10 yalnız bütün üyelikleri kapalı ofisteyse "kapalı" denir; kesin değilse bütün olasılıklar yazılır', () => {
    for (const kapali of [['suspended'], ['cancelled'], ['suspended', 'cancelled']]) {
      assert.equal(allOfficesClosed(kapali), true);
      assert.match(noAccessMessage(kapali), /ofisin hesabı şu anda kapalı/);
    }
    for (const belirsiz of [[], ['active'], ['suspended', 'active'], [null], ['suspended', undefined]]) {
      assert.equal(allOfficesClosed(belirsiz), false, JSON.stringify(belirsiz));
      assert.match(noAccessMessage(belirsiz), /bağlı değil, üyeliğiniz devre dışı bırakılmış ya da ofis kapatılmış olabilir/);
    }
  });
  test('AZ-11 giriş: açıklama ancak şifre doğrulandıktan ve oturum kapatıldıktan sonra döner; erişim yok sayfası aynı kuralı kullanır', () => {
    const src = read('src/app/actions/auth.ts');
    const giris = src.slice(src.indexOf('export async function signIn('), src.indexOf('export async function signOut('));
    assert.equal(giris.split('noAccessMessage(').length, 2);
    const sira = ["'E-posta veya şifre hatalı.'", ".eq('user_id', data.user.id)", "reason: 'no_membership'", 'noAccessMessage('].map((x) => giris.indexOf(x));
    assert.ok(sira.every((x, i) => x > (sira[i - 1] ?? 0)), sira.join());
    assert.match(giris, /reason: 'no_membership' \}, ipHash \}\);\n\s+await supabase\.auth\.signOut\(\);/);
    assert.match(read('src/app/admin/erisim-yok/page.tsx'), /allOfficesClosed\(/);
  });
});
