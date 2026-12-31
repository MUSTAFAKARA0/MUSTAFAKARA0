/**
 * P5-1 · Talep Radar — uygulama tarafı (birim). Veritabanı davranışı tests/security/demand-radar.test.mjs (TR / TD).
 *
 *   TU-01  bant etiketleri ve yarı açık sınır (4.000.000 → [4M, 6M)); TS bant dizileri pending migration ile BİREBİR
 *   TU-02  hücre metni: bastırılmış → "<5 · yetersiz veri"; 0 gerçek sıfır; oran metni (arz yok / bastırılmış)
 *   TU-03  hata sınıflandırma (not_installed / feature_unavailable / forbidden / subscription_suspended / invalid_filter /
 *          invalid_range / failed) ve sunucu modülü yalnız okuma, müşteri verisi yok
 *   TU-04  katalog matrisi: analytics.demand yalnız Profesyonel + Kurumsal, veritabanı kapısıyla (db_rpc)
 *   TU-05  pending dosya sözleşmesi: bütün Radar fonksiyonları invoker, boş search_path; etkin küme Match cr kümesiyle aynı
 *   TU-05b gizlilik: üst kartlar ve dönem toplamları k-anonim hücre; istatistikte n yok; gerçek bölüntülere ikincil bastırma;
 *          eğilim indeksi ve silinmiş müşteri hariç
 *   TU-05c inceleme N1 / N2 / N4: bölüntü dışı hücrelerde kriter sayısı yok; konum kovaları çift; eğilim kova sınırına
 *          genişler, en az 28 gün, as_of gün başı; istatistik müşteri başına tek değer
 *   TU-06  telefon parçaları: her fonksiyonun yetkisi (revoke / grant) kendi parçasında; sıra denetimi; ≤ 12 KB; 05 sözleşmesi
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import {
  BUDGET_BANDS_TRY,
  M2_BANDS,
  RADAR_K,
  RADAR_SUPPRESSED_TEXT,
  RADAR_TREND_MIN_DAYS,
  bandIndex,
  bandLabel,
  cellText,
  ratioText,
  roomLabel,
} from '@/modules/crm/radar-shared';
import { FEATURE_ENFORCEMENT, FEATURE_KEYS, FEATURE_LABELS, PLAN_FEATURE_MATRIX } from '@/platform/features/catalog';

const root = new URL('../../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');
const pending = read('supabase/pending/20270510000001_demand_radar.sql');
const fnBody = (name) => {
  const i = pending.indexOf(`create or replace function public.${name}(`);
  assert.ok(i >= 0, name);
  return pending.slice(i, pending.indexOf('\n$$;', i));
};
const sqlArray = (src) => src.split(',').map((x) => Number(x.trim()));

describe('TU-01 bantlar', () => {
  test('yarı açık sınır: sınır değer üst banda', () => {
    const s = BUDGET_BANDS_TRY.sale;
    assert.equal(bandIndex(s, 4_000_000), 2, '4.000.000 → [4M, 6M)');
    assert.equal(bandIndex(s, 3_999_999.99), 1);
    assert.equal(bandIndex(s, 0), 0, 'alt sınır 0 geçerli');
    assert.equal(bandIndex(s, 20_000_000), 5, '20M → üstü açık son bant');
    assert.equal(bandIndex(s, 900_000_000), 5);
    assert.equal(bandIndex(s, -1), -1);
    assert.equal(bandIndex(s, Number.NaN), -1);
    assert.equal(bandIndex(BUDGET_BANDS_TRY.rent, 15_000), 1, 'kiralık 15B → [15B, 25B)');
    assert.equal(bandIndex(M2_BANDS, 100), 2);
  });
  test('etiketler', () => {
    const s = BUDGET_BANDS_TRY.sale;
    const labels = s.map((lo, i) => bandLabel(lo, s[i + 1] ?? null));
    assert.deepEqual(labels, ['< 2 M', '2 M – 4 M', '4 M – 6 M', '6 M – 10 M', '10 M – 20 M', '20 M ve üzeri']);
    const r = BUDGET_BANDS_TRY.rent;
    assert.deepEqual(
      r.map((lo, i) => bandLabel(lo, r[i + 1] ?? null)),
      ['< 15 B', '15 B – 25 B', '25 B – 40 B', '40 B – 60 B', '60 B ve üzeri'],
    );
    assert.equal(bandLabel(100, 150, 'm2'), '100 m² – 150 m²');
    assert.equal(bandLabel(300, null, 'm2'), '300 m² ve üzeri');
    assert.equal(bandLabel(0, 2_500_000), '< 2,5 M');
    assert.deepEqual([roomLabel(0), roomLabel(3), roomLabel(10)], ['Stüdyo', '3+1', '10+']);
  });
  test('TS bant dizileri veritabanı ile birebir (OD-7)', () => {
    const radar = fnBody('crm_radar');
    const sale = radar.match(/when f\.listing_type = 'sale' then array\[([^\]]+)\]::numeric\[\]/)[1];
    const rent = radar.match(/else array\[([^\]]+)\]::numeric\[\] end;/)[1];
    const m2 = radar.match(/v_m2 numeric\[\] := array\[([^\]]+)\];/)[1];
    assert.deepEqual(sqlArray(sale), [...BUDGET_BANDS_TRY.sale]);
    assert.deepEqual(sqlArray(rent), [...BUDGET_BANDS_TRY.rent]);
    assert.deepEqual(sqlArray(m2), [...M2_BANDS]);
    // Yarı açık: alt ≤ değer < üst
    assert.match(fnBody('_crm_radar_bands'), /v\.x >= b\.lo and \(b\.hi is null or v\.x < b\.hi\)/);
    assert.match(radar, /when f\.currency <> 'TRY' then array\[0\]::numeric\[\]/, 'bantlar yalnız TRY; diğerinde tek açık bant');
  });
});

describe('TU-02 hücre metni', () => {
  test('bastırılmış, sıfır, sayı', () => {
    assert.equal(RADAR_K, 5);
    assert.equal(RADAR_SUPPRESSED_TEXT, '<5 · yetersiz veri');
    assert.equal(cellText({ customers: null, criteria: null, suppressed: true }), '<5 · yetersiz veri');
    assert.equal(cellText({ customers: 0, criteria: 0, suppressed: false }), '0', 'gerçek sıfır gösterilir');
    assert.equal(cellText({ customers: 1250, criteria: 1300, suppressed: false }), '1.250');
    assert.equal(cellText(null), '<5 · yetersiz veri', 'eksik hücre sayı uydurmaz');
    assert.equal(ratioText({ demand_supply: null, no_supply: true, suppressed: false }), 'Portföyde ilan yok');
    assert.equal(ratioText({ demand_supply: null, no_supply: false, suppressed: true }), '—');
    assert.equal(ratioText({ demand_supply: 2.5, no_supply: false, suppressed: false }), '2,5');
  });
  test('veritabanı hücre kuralı: 1–4 bastırılır, 0 gösterilir', () => {
    const cell = fnBody('_crm_radar_cell');
    assert.match(cell, /coalesce\(p_customers, 0\) between 1 and 4/);
    assert.match(cell, /'customers', null, 'criteria', null, 'suppressed', true/);
    assert.match(cell, /\nimmutable\n/);
  });
});

describe('TU-03 sunucu modülü', () => {
  test('hata sınıflandırma', async () => {
    // server-only modülü birim testinde yüklenmez; aynı kural metinden denetlenir
    const src = read('src/modules/crm/radar.ts');
    assert.match(src, /^import 'server-only';/);
    for (const k of ['not_installed', 'feature_unavailable', 'forbidden', 'subscription_suspended', 'invalid_filter', 'invalid_range', 'failed']) {
      assert.ok(src.includes(`'${k}'`), k);
    }
    // Askı / süzgeç / aralık, forbidden'dan ÖNCE sınıflanır (hepsinin ayrı ekranı var)
    const order = ['feature_unavailable', 'subscription_suspended', 'invalid_filter', 'invalid_range', "code === '42501'"].map((k) =>
      src.indexOf(k, src.indexOf('export function classifyRadarError')),
    );
    assert.deepEqual(
      [...order].sort((a, b) => a - b),
      order,
    );
    assert.match(src, /code === 'PGRST202' \|\| code === '42883'\) return 'not_installed'/);
  });
  test('yalnız okur; müşteri tablosu ve süzgeç günlüğe yazılmaz', () => {
    const src = read('src/modules/crm/radar.ts');
    assert.doesNotMatch(src, /\.from\(|\.insert\(|\.update\(|\.delete\(/);
    assert.deepEqual(
      [...src.matchAll(/rpc\('(\w+)'/g)].map((m) => m[1]),
      ['crm_radar', 'crm_radar_trend', 'crm_radar_gap', 'crm_radar_customers', 'crm_radar_customers'],
    );
    for (const m of src.matchAll(/console\.error\(([^)]*)\)/g)) assert.doesNotMatch(m[1], /filters|data/, 'günlükte süzgeç / sonuç yok');
    const shared = read('src/modules/crm/radar-shared.ts');
    assert.doesNotMatch(shared, /server-only|supabase/, 'saf modül');
  });
});

describe('TU-04 katalog', () => {
  test('analytics.demand: Profesyonel + Kurumsal, db_rpc', () => {
    assert.ok(FEATURE_KEYS.includes('analytics.demand'));
    assert.equal(FEATURE_LABELS['analytics.demand'], 'Talep Radar: bölgesel talep analizi');
    assert.ok(!PLAN_FEATURE_MATRIX.baslangic.includes('analytics.demand'), 'Başlangıç yok (OD-1)');
    for (const plan of ['profesyonel', 'kurumsal']) assert.ok(PLAN_FEATURE_MATRIX[plan].includes('analytics.demand'), plan);
    assert.equal(FEATURE_ENFORCEMENT['analytics.demand'], 'db_rpc');
    assert.match(pending, /\('analytics\.demand', 'Talep Radar: bölgesel talep analizi', 'plan'\)/);
    assert.match(pending, /\('profesyonel', 'analytics\.demand'\), \('kurumsal', 'analytics\.demand'\)/);
    assert.match(fnBody('_crm_radar_gate'), /f\.feature_key = 'analytics\.demand'/);
  });
});

describe('TU-05 pending sözleşmesi', () => {
  const fns = [
    '_crm_radar_gate',
    '_crm_radar_cell',
    '_crm_radar_count',
    '_crm_radar_bands',
    '_crm_radar_items',
    '_crm_radar_stats',
    '_crm_radar_secondary',
    '_crm_radar_partition',
    '_crm_radar_filters',
    '_crm_radar_active',
    'crm_radar',
    'crm_radar_trend',
  ];
  const pure = [
    '_crm_radar_cell',
    '_crm_radar_count',
    '_crm_radar_bands',
    '_crm_radar_items',
    '_crm_radar_stats',
    '_crm_radar_secondary',
    '_crm_radar_partition',
  ];
  test('definer yok, boş search_path, yetkiler', () => {
    assert.doesNotMatch(pending.replace(/^--.*$/gm, ''), /security definer/i);
    for (const f of fns) {
      const body = fnBody(f);
      assert.match(body, /\nset search_path = ''\n/, `${f}: search_path`);
      assert.match(body, pure.includes(f) ? /\nimmutable\n/ : /\nstable\n/, `${f}: oynaklık`);
      assert.match(pending, new RegExp(`revoke all on function public\\.${f}\\([^)]*\\) from public, anon;`), `${f}: revoke`);
      assert.match(pending, new RegExp(`grant execute on function public\\.${f}\\([^)]*\\) to authenticated;`), `${f}: grant`);
    }
    // Her giriş noktası ve iç küme fonksiyonu kapıdan geçer
    for (const f of ['_crm_radar_active', 'crm_radar', 'crm_radar_trend']) assert.match(fnBody(f), /perform public\._crm_radar_gate\(p_org\);/, f);
    assert.match(fnBody('crm_radar_trend'), /public\._crm_an_window\(p_org, p_from, p_to, p_as_of, 'analytics\.demand'\)/);
  });
  test('etkin küme (R-ETKIN) Match cr kümesiyle aynı koşullar', () => {
    const me = read('supabase/pending/20270222000001_match_events.sql');
    const cr = (src) => src.slice(src.indexOf('with cr as ('), src.indexOf('),', src.indexOf('with cr as (')));
    const norm = (s) => s.replace(/\s+/g, ' ').trim();
    const match = norm(cr(me)).replace(' and (p_criteria is null or c.id = p_criteria)', '');
    const radar = norm(cr(fnBody('_crm_radar_active')));
    assert.ok(radar.startsWith(match), `Radar cr kümesi Match koşullarıyla başlamalı:\n${match}\n${radar}`);
  });
  test('çıktıda kişisel veri yok (kaynak düzeyi)', () => {
    for (const f of ['crm_radar', 'crm_radar_trend']) {
      const body = fnBody(f);
      assert.doesNotMatch(body, /'(customer_id|criteria_id|full_name|phone|email|title|notes)'/, f);
      assert.doesNotMatch(body, /\bfull_name\b|\bphone\b|\bemail\b|\.title\b|\.notes\b/, f);
    }
  });
});

describe('TU-05b gizlilik sözleşmesi (inceleme H1, H2, M1, M2, M3)', () => {
  test('üst kartlar ve dönem toplamları hücre; istatistik tekil müşteriye göre', () => {
    const radar = fnBody('crm_radar');
    assert.match(radar, /'totals', \(select public\._crm_radar_cell\(count\(distinct s\.customer_id\), count\(\*\)\) from s\)/);
    assert.match(radar, /'on_hold', \(select public\._crm_radar_cell\(/);
    assert.doesNotMatch(radar, /on_hold_customers|_crm_an_stat/);
    const trend = fnBody('crm_radar_trend');
    for (const k of ['new', 'fulfilled', 'cancelled']) assert.ok(trend.includes(`'${k}', (select public._crm_radar_count(`), k);
    assert.doesNotMatch(trend, /_crm_radar_cell\(/, 'eğilimde kriter sayısı yok');
    assert.doesNotMatch(trend, /new_customers|fulfilled_criteria/);
    const stats = fnBody('_crm_radar_stats');
    assert.match(stats, /when count\(distinct v\.c\) >= 5 then round\(percentile_cont\(0\.5\)/);
    assert.match(stats, /when count\(distinct v\.c\) >= 10 then round\(percentile_cont\(0\.9\)/);
    assert.doesNotMatch(stats, /'n'/);
  });
  test('ikincil bastırma bölüntülere uygulanır; çoklu seçim listelerine uygulanmaz', () => {
    const radar = fnBody('crm_radar');
    for (const k of ['budget', 'm2', 'sources'])
      assert.ok(radar.includes(`jsonb_set(r, '{profile,${k}}', public._crm_radar_partition(r #> '{profile,${k}}'))`), k);
    for (const k of ['rooms', 'property_types', 'features']) assert.ok(!radar.includes(`_crm_radar_partition(r #> '{profile,${k}}')`), k);
    assert.match(fnBody('crm_radar_trend'), /foreach m in array array\['new', 'fulfilled', 'cancelled'\] loop/);
    assert.match(pending, /Çoklu seçim\n-- +listeleri \(oda, tür, özellik\) ve bölgeler bölüntü değildir/);
  });
  test('eğilim: indeks, pencere koşulu indeks sırasında, silinmiş müşteri hariç', () => {
    assert.match(
      pending,
      /create index if not exists search_criteria_events_org_action_idx on public\.search_criteria_events \(organization_id, action, created_at\);/,
    );
    assert.match(pending, /--   drop index if exists public\.search_criteria_events_org_action_idx;/);
    const trend = fnBody('crm_radar_trend');
    assert.match(trend, /e\.organization_id = p_org and e\.action in \('created', 'status'\) and e\.created_at >= v_start and e\.created_at < v_end/);
    assert.match(trend, /and cu\.deleted_at is null/);
    assert.doesNotMatch(trend, /cu\.anonymized_at is null/, 'anonimleştirilmiş geçmişte kalır (OD-14)');
  });
});

describe('TU-06 telefon parçaları ve geri dönüş', () => {
  const dir = 'supabase/ops/demand_radar/';
  const parts = readdirSync(new URL(dir, root))
    .filter((f) => /^03_parca_\d+\.sql$/.test(f))
    .sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
  test('her fonksiyonun revoke / grant ifadesi kendi parçasında; parçalar ≤ 12 KB; sıra denetimi', () => {
    assert.ok(parts.length >= 2);
    const seen = new Set();
    parts.forEach((f, i) => {
      const sql = read(dir + f);
      assert.ok(Buffer.byteLength(sql) <= 12 * 1024, `${f}: ${Buffer.byteLength(sql)} bayt`);
      for (const m of sql.matchAll(/create or replace function public\.(\w+)\(/g)) {
        const name = m[1];
        seen.add(name);
        const rv = sql.indexOf(`revoke all on function public.${name}(`);
        assert.ok(rv > m.index, `${f}: ${name} revoke aynı parçada, oluşturmadan sonra`);
        assert.ok(sql.includes(`grant execute on function public.${name}(`), `${f}: ${name} grant aynı parçada`);
      }
      if (i > 0) assert.match(sql, new RegExp(`önce PARÇA ${i} çalıştırılmalı`), `${f}: sıra`);
    });
    assert.equal(seen.size, 12, 'bütün fonksiyonlar parçalarda');
  });
  test('05: başka pakette analytics.demand varsa DURUR; yalnız iki paket satırını siler; sonda kontrol', () => {
    const rb = read(dir + '05_rollback.sql');
    assert.match(rb, /plan_id not in \('profesyonel', 'kurumsal'\)\) then\n\s+raise exception 'DUR:/);
    assert.match(rb, /delete from public\.plan_features where feature_key = 'analytics\.demand' and plan_id in \('profesyonel', 'kurumsal'\);/);
    assert.match(rb, /drop index if exists public\.search_criteria_events_org_action_idx;/);
    assert.match(rb, /do \$kontrol\$[\s\S]*to_regclass\('public\.search_criteria_events_org_action_idx'\) is not null[\s\S]*raise exception 'KONTROL:/);
    assert.ok(rb.indexOf('do $kontrol$') > rb.indexOf('drop function if exists public._crm_radar_gate(uuid);'));
  });
});

describe('TU-05c inceleme N1 / N2 / N4', () => {
  test('bölüntü dışı hücreler yalnız müşteri sayısı; konum kovaları çift', () => {
    const radar = fnBody('crm_radar');
    assert.match(fnBody('_crm_radar_count'), /jsonb_build_object\('customers', null, 'suppressed', true\)/);
    assert.doesNotMatch(fnBody('_crm_radar_count'), /criteria/);
    assert.match(fnBody('_crm_radar_items'), /public\._crm_radar_count\(t\.cu\)/);
    assert.match(radar, /'no_supply', g\.supply = 0\) \|\| public\._crm_radar_count\(g\.cu\)/, 'bölgeler');
    assert.match(radar, /\|\| public\._crm_radar_count\(u\.cu\)/, 'üst bölge');
    for (const k of ['location_any', 'location_unknown']) assert.ok(radar.includes(`'${k}', (select public._crm_radar_count(`), k);
    assert.equal((radar.match(/'(any|unspecified)', \(select public\._crm_radar_count\(/g) ?? []).length, 4, 'tür ve oda any / unspecified');
    assert.ok(radar.includes(`r := jsonb_set(r, '{buckets}', public._crm_radar_partition(r -> 'buckets'));`));
    assert.match(fnBody('_crm_radar_secondary'), /case when c\.x \? 'criteria' then/, 'yalnız müşteri sayılı hücreye kriter anahtarı eklenmez');
    assert.match(
      fnBody('_crm_radar_partition'),
      /jsonb_array_elements\(case when jsonb_typeof\(e\.value\) = 'array' then e\.value else '\[\]'::jsonb end\)/,
      'N4',
    );
    assert.match(
      radar,
      /select x\.customer_id as c, max\(x\.budget_max\) as v from bud x where x\.kind = 'max' and x\.currency = f\.currency group by 1/,
      'müşteri başına tek değer',
    );
  });
  test('eğilim: kova sınırına genişleme, en az 28 gün, yalnız tamamlanmış kovalar', () => {
    const trend = fnBody('crm_radar_trend');
    assert.equal(RADAR_TREND_MIN_DAYS, 28);
    assert.match(trend, /v_from := date_trunc\(v_unit, p_from::timestamp\)::date;/);
    assert.match(trend, /v_to := \(date_trunc\(v_unit, p_to::timestamp\) \+ v_step\)::date - 1;/);
    assert.match(trend, new RegExp(`if v_to - v_from \\+ 1 < ${RADAR_TREND_MIN_DAYS} then\\n\\s+raise exception 'invalid_range'`));
    assert.match(trend, /v_cur := date_trunc\(v_unit, public\.crm_local_date\(p_as_of\)::timestamp\)::date;/);
    assert.match(trend, /v_end := least\(\(v_to \+ 1\)::timestamp at time zone 'Europe\/Istanbul', v_cur::timestamp at time zone 'Europe\/Istanbul'\);/);
    assert.match(trend, /where g < v_cur/, 'as_of kovası ve sonrası raporlanmaz');
    assert.match(trend, /'complete_until', \(v_end at time zone 'Europe\/Istanbul'\)::date - 1/);
    assert.doesNotMatch(trend, /w\.w_start|w\.w_end/, 'pencere genişletilmiş sınırlardan');
    assert.match(pending, /Kabul edilen artıklar/);
  });
});

describe('TU-07 arşivlenmiş müşteri kuralı (customers.archived_at)', () => {
  const dir = 'supabase/ops/demand_radar/';
  const sha = (s) => createHash('md5').update(s.replace(/\s+/g, ' ').trim()).digest('hex');
  const bodyOf = (src, name) => {
    const i = src.indexOf(`create or replace function public.${name}(`);
    assert.ok(i >= 0, name);
    const a = src.indexOf('$$', i);
    return src.slice(a + 2, src.indexOf('$$', a + 2));
  };
  const files = ['03_apply.sql', ...readdirSync(new URL(dir, root)).filter((f) => /^03_parca_\d+\.sql$/.test(f))];
  test('etkin küme, beklemede kümesi ve eğilim arşivli müşteriyi dışlar; mevcut dışlamalar yerinde', () => {
    assert.match(fnBody('_crm_radar_active'), /cu\.deleted_at is null and cu\.anonymized_at is null and cu\.merged_into is null and cu\.archived_at is null/);
    // beklemede kartı (crm_radar içinde) da aynı kural
    assert.match(fnBody('crm_radar'), /cu\.deleted_at is null and cu\.anonymized_at is null and cu\.merged_into is null and cu\.archived_at is null/);
    assert.match(fnBody('crm_radar_trend'), /and cu\.deleted_at is null and cu\.archived_at is null/);
    assert.doesNotMatch(fnBody('crm_radar_trend'), /cu\.anonymized_at is null/, 'anonimleştirilmiş geçmişte kalır (OD-14)');
  });
  test('runbook gövdeleri bekleyen dosyayla aynı kuralı taşır', () => {
    for (const f of files) {
      const sql = read(dir + f);
      for (const name of ['_crm_radar_active', 'crm_radar', 'crm_radar_trend']) {
        if (!sql.includes(`create or replace function public.${name}(`)) continue;
        assert.equal(sha(bodyOf(sql, name)), sha(bodyOf(pending, name)), `${f}: ${name} gövdesi bekleyen dosyayla aynı`);
      }
    }
  });
  test('gövde özetleri (03, 03_parca_4, 04) bekleyen gövdelerin md5 değeridir', () => {
    const want = {
      'public.crm_radar(uuid,jsonb)': sha(bodyOf(pending, 'crm_radar')),
      'public.crm_radar_trend(uuid,date,date,timestamp with time zone,jsonb)': sha(bodyOf(pending, 'crm_radar_trend')),
      'public._crm_radar_active(uuid,public.listing_type,public.property_category,boolean)': sha(bodyOf(pending, '_crm_radar_active')),
    };
    for (const f of ['03_apply.sql', '03_parca_4.sql', '04_postflight.sql']) {
      const sql = read(dir + f);
      for (const [sig, md5] of Object.entries(want)) {
        const m = sql.match(new RegExp(`to_regprocedure\\('${sig.replace(/[().]/g, '\\$&')}'\\)\\)\\s+is not distinct from '([0-9a-f]{32})'`));
        assert.ok(m, `${f}: ${sig} özeti`);
        assert.equal(m[1], md5, `${f}: ${sig}`);
      }
    }
  });
  test('DRG aynı kümeyi kullanır (gövdesinde ayrı müşteri süzgeci yok); README kuralı yazar', () => {
    const gap = read('supabase/pending/20270517000001_demand_radar_gap.sql');
    assert.match(gap, /_crm_radar_active\(p_org, f\.listing_type, f\.category, f\.mine\)/);
    assert.match(gap, /ARŞİV KURALI/);
    assert.match(read(dir + 'README.md'), /Arşiv kuralı:.*archived_at is not null/s);
    assert.match(read('supabase/ops/demand_radar_gap/README.md'), /Arşiv kuralı \(DR'den gelir\)/);
  });
});
