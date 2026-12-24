/**
 * KARAYS tanıtım sayfası paket karşılaştırması ve özellik rozetleri: tek kaynak `src/platform/features/catalog.ts`.
 *
 *   KP-01  karşılaştırma satırları PLAN_FEATURE_MATRIX'ten türer (her hücre matrisle aynı; elle yazılmış tablo yok)
 *   KP-02  matris değişirse tablo da değişir (sabitlenmiş çıktı değil: sahte matrisle denenir)
 *   KP-03  sitede yalnız var olan ve canlıda çalışan haklar gösterilir (işaret / modülü olmayan / gönderimi kapalı anahtar yok)
 *   KP-04  özellik kartı rozetleri katalogdan: Match, Akıllı Sunum, görevler, satış analitiği Profesyonel + Kurumsal; ekip analitiği yalnız Kurumsal
 *   KP-05  özel alan adı kodda her pakette (sahip kararı, FU-01); sayfa bunu "her pakette" diye gösterir
 *   KP-06  bileşen ve içerik dosyaları katalog etiketlerini / paket hücrelerini elle kopyalamaz; fiyat rakamı yok
 *   KP-07  SSS: tasarım kilidi kodla aynı (kilitli ve serbest alanlar), portal aktarımı yok, dışa aktarma gerçek varlıklarla
 *   KP-08  hukuki vaat yok ("verileriniz silinmez" gibi); paket kartları ve tablo yalnız plans.ts'ten
 *
 * Kaynak: PR #73 (claude/karays-tanitim-duzeltme) yaklaşımı; 17.12.2026 APEX tanıtım sayfasına uyarlandı (bento.tsx yerine page.tsx).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FEATURE_ENFORCEMENT, FEATURE_KEYS, FEATURE_LABELS, PLAN_FEATURE_MATRIX, PLAN_IDS } from '@/platform/features/catalog';
import * as PLANS from '@/components/karay/plans';
import { tanitimIcerigi } from '@/components/karay/content';
const { CARD_PLAN_KEYS, PLAN_NAMES, isShownOnSite, planComparison, planPhrase, plansWith } = PLANS;
import { ROLES as ROLE_IDS } from '@/platform/auth/permissions';
import { trCevirici } from '@/i18n/cekirdek';
import { KARAY_PAKET } from '@/i18n/tr/karay/paket';
import { KARAY_TANITIM } from '@/i18n/tr/karay/tanitim';
import { ROLLER } from '@/i18n/tr/panel/roller';
import { LOCKED_DESIGN_KEYS } from '@/modules/onboarding/setup-state';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
// Metinler sözlükte (i18n/tr/karay/tanitim.ts); içerik dizileri sayfadaki gibi kurulur
const sozluk = Object.values(KARAY_TANITIM.tr);
const icerik = tanitimIcerigi(trCevirici(KARAY_TANITIM), trCevirici(KARAY_PAKET), trCevirici(ROLLER));
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/[^\n]*/g, '$1');

describe('KP paket karşılaştırması', () => {
  test('KP-01 her satır ve hücre PLAN_FEATURE_MATRIX ile aynı', () => {
    const rows = planComparison();
    assert.ok(rows.length >= 10, `${rows.length} satır`);
    for (const row of rows) {
      assert.equal(row.label, FEATURE_LABELS[row.key], row.key);
      for (const plan of PLAN_IDS) assert.equal(row.plans[plan], PLAN_FEATURE_MATRIX[plan].includes(row.key), `${row.key} / ${plan}`);
    }
    const shown = FEATURE_KEYS.filter(isShownOnSite);
    assert.deepEqual([...rows.map((r) => r.key)].sort(), [...shown].sort(), 'gösterilen her anahtar tabloda, fazlası yok');
    // Sıra: önce her pakette olanlar, sonra Profesyonel, sonra Kurumsal
    const first = rows.map((r) => PLAN_IDS.findIndex((p) => r.plans[p]));
    assert.deepEqual(
      first,
      [...first].sort((a, b) => a - b),
    );
  });

  test('KP-02 matris değişirse tablo değişir (çıktı sabitlenmemiş)', () => {
    const fake = { ...PLAN_FEATURE_MATRIX, profesyonel: PLAN_FEATURE_MATRIX.profesyonel.filter((k) => k !== 'match.core') };
    const row = planComparison(fake).find((r) => r.key === 'match.core');
    assert.deepEqual(row.plans, { baslangic: false, profesyonel: false, kurumsal: true });
    assert.deepEqual(plansWith(['match.core'], fake), ['kurumsal']);
  });

  test('KP-03 işaret, modülü olmayan ve gönderimi kapalı anahtar sitede yok', () => {
    const keys = planComparison().map((r) => r.key);
    for (const k of FEATURE_KEYS) {
      if (FEATURE_ENFORCEMENT[k] === 'marker' || FEATURE_ENFORCEMENT[k] === 'module_pending') assert.ok(!keys.includes(k), k);
    }
    assert.ok(!keys.includes('org.demo'));
    assert.ok(!keys.includes('notify.morning_digest'), 'sabah özeti gönderimi canlıda kapalı (MORNING_DIGEST_ENABLED)');
    // Y-1 (PR #85): canlı olmayan her anahtar (NOT_LIVE) tabloda ve kartlarda yok
    for (const k of PLANS.NOT_LIVE) assert.ok(!keys.includes(k), k);
    // Talep Radar 17.12.2026'da canlıya alındı: Profesyonel ve Kurumsal altında görünür
    const radar = planComparison().find((r) => r.key === 'analytics.demand');
    assert.ok(radar, 'Talep Radar tabloda');
    assert.deepEqual(radar.plans, { baslangic: false, profesyonel: true, kurumsal: true });
  });

  test('KP-04 kart rozetleri katalogdan', () => {
    assert.deepEqual(plansWith(CARD_PLAN_KEYS.match), ['profesyonel', 'kurumsal']);
    assert.deepEqual(plansWith(CARD_PLAN_KEYS.sunum), ['profesyonel', 'kurumsal']);
    assert.deepEqual(plansWith(CARD_PLAN_KEYS.gorev), ['profesyonel', 'kurumsal']);
    assert.deepEqual(plansWith(CARD_PLAN_KEYS.satis), ['profesyonel', 'kurumsal']);
    assert.deepEqual(plansWith(CARD_PLAN_KEYS.ekip), ['kurumsal']);
    assert.deepEqual(plansWith(CARD_PLAN_KEYS.crm), [...PLAN_IDS], 'CRM kartı yalnız her pakette olanı anlatır');
    for (const [card, keys] of Object.entries(CARD_PLAN_KEYS)) for (const k of keys) assert.ok(isShownOnSite(k), `${card}: ${k}`);
    assert.equal(planPhrase(['match.core']), 'Profesyonel ve Kurumsal');
    assert.equal(planPhrase(['reports.team']), 'Kurumsal');
    assert.equal(planPhrase(['crm.leads']), 'Tüm paketler');
    assert.deepEqual(
      PLAN_IDS.map((p) => PLAN_NAMES[p]),
      ['Başlangıç', 'Profesyonel', 'Kurumsal'],
    );
  });

  test('KP-05 özel alan adı her pakette (kod); sayfa "Kurumsal\'a özel" demez', () => {
    assert.deepEqual(plansWith(['domain.custom']), [...PLAN_IDS]);
    for (const metin of [...sozluk, strip(read('src/components/karay/content.ts'))]) assert.doesNotMatch(metin, /alan ad[ıi][^'`]*(yalnız|sadece)[^'`]*Kurumsal/i);
  });

  test('KP-06 elle kopyalanmış etiket / hücre ve fiyat rakamı yok', () => {
    const files = ['src/components/karay/plan-table.tsx', 'src/components/karay/content.ts', 'src/app/karay/page.tsx', 'src/i18n/tr/karay/tanitim.ts'].map((f) => [f, strip(read(f))]);
    for (const [f, src] of files) {
      // Paket adları ve paket kümeleri yalnız plans.ts'ten (PLAN_NAMES / planPhrase / plansWith); dosyada elle yazılmaz
      for (const name of ['Başlangıç', 'Profesyonel', 'Kurumsal'])
        assert.doesNotMatch(src, new RegExp(`['\`>][^'\`<]*\\b${name}\\b`), `${f}: "${name}" elle yazılmış`);
      assert.doesNotMatch(src, /\d[\d.,]*\s*(₺|TL\b)|₺\s*\d|\/\s*ay\b/i, `${f}: fiyat`);
    }
    const table = files[0][1];
    // Tablo satır etiketlerini katalogdan okur
    for (const k of FEATURE_KEYS) assert.ok(!table.includes(FEATURE_LABELS[k]), `plan-table.tsx: "${FEATURE_LABELS[k]}" katalogdan okunmalı`);
    assert.match(table, /planComparison\(undefined, etiketHaritasi\(OZELLIKLER, 'ozellik', getT\(OZELLIKLER\)\)\)/);
    assert.match(table, /PLAN_NAMES = planNames\(t\)/);
    assert.doesNotMatch(table, /baslangic:\s*(true|false)/);
  });

  test('KP-07 SSS ürünle çelişmez', () => {
    assert.ok(icerik.FAQ.length >= 8, `${icerik.FAQ.length} soru`);
    const faq = icerik.FAQ.map((f) => `${f.q}\n${f.a}`).join('\n');
    // Eski çelişki: "Evet. N tema ... ayarlanabilir" (kodda kurulumdan sonra tema/aile/palet/yazı tipi kilitli: A10)
    assert.doesNotMatch(faq, /Evet\.\s*\d+ tema/);
    assert.deepEqual(
      [...LOCKED_DESIGN_KEYS].sort(),
      ['brand.accent_color', 'brand.primary_color', 'colors', 'style.origin.family', 'theme', 'typography'].sort(),
      'kilit kapsamı değişti: SSS metnini güncelleyin',
    );
    assert.match(faq, /kurulumda bir kez seçilir/);
    for (const free of ['logo', 'menü', 'SEO']) assert.ok(faq.includes(free), `serbest alan: ${free}`);
    for (const locked of ['tema', 'yazı tipi', 'ana ve vurgu rengi']) assert.ok(faq.includes(locked), `kilitli alan: ${locked}`);
    assert.match(faq, /ilan portallar/i);
    assert.match(faq, /otomatik aktarma yok/i);
    // Dışa aktarma: route'taki gerçek varlıklar ve biçimler
    const route = read('src/app/api/admin/export/[entity]/route.ts');
    assert.match(route, /type Entity = 'ilanlar' \| 'musteriler' \| 'talepler'/);
    assert.match(route, /'json' : 'csv'/);
    assert.match(faq, /ilanlarınızı, müşterilerinizi ve taleplerinizi/);
    assert.match(faq, /CSV veya JSON/);
    assert.doesNotMatch(faq, /Hepsiemlak|Emlakjet|Sahibinden/i, 'rakip / portal markası adı yok');
  });

  test('KP-08 hukuki vaat yok; paket bölümü katalogdan', () => {
    for (const metin of [...sozluk, strip(read('src/components/karay/content.ts'))]) assert.doesNotMatch(metin, /silinmez|asla silin|kalıcı olarak saklan|garanti ed/i);
    const page = strip(read('src/app/karay/page.tsx'));
    assert.match(page, /<PlanCards \/>/);
    assert.match(page, /<PlanTable \/>/);
    assert.match(page, /id="paketler"/);
  });

  test('KP-09 izin listesi: katalogdaki her anahtar sayfa için açıkça sınıflanmış; yeni anahtar sessizce sayfaya düşmez', () => {
    const { LIVE_ON_SITE, NOT_LIVE } = PLANS;
    assert.ok(Array.isArray(LIVE_ON_SITE) && Array.isArray(NOT_LIVE), 'plans.ts LIVE_ON_SITE ve NOT_LIVE dışa aktarır');
    for (const k of FEATURE_KEYS) {
      const e = FEATURE_ENFORCEMENT[k];
      const classified = LIVE_ON_SITE.includes(k) || NOT_LIVE.includes(k) || e === 'marker' || e === 'module_pending';
      assert.ok(classified, `${k}: sayfada gösterilip gösterilmeyeceği plans.ts'te açıkça yazılmalı (LIVE_ON_SITE ya da NOT_LIVE)`);
      assert.ok(!(LIVE_ON_SITE.includes(k) && NOT_LIVE.includes(k)), `${k}: iki listede birden`);
      // Sayfada görünen her anahtar izin listesinde olmalı (liste dışı anahtar, zorlaması ne olursa olsun görünmez)
      if (isShownOnSite(k)) assert.ok(LIVE_ON_SITE.includes(k), `${k} izin listesinde değil ama görünüyor`);
    }
    // db_rpc ile zorlanan her anahtar ya kasıtlı olarak sayfada ya da NOT_LIVE'da
    for (const k of FEATURE_KEYS.filter((x) => FEATURE_ENFORCEMENT[x] === 'db_rpc')) assert.ok(LIVE_ON_SITE.includes(k) || NOT_LIVE.includes(k), k);
    assert.ok(LIVE_ON_SITE.includes('analytics.demand') && !NOT_LIVE.includes('analytics.demand'));
    // Liste dışı (bilinmeyen) bir anahtar hiçbir zaman gösterilmez
    assert.equal(isShownOnSite('yeni.ozellik'), false);
  });

  test('KP-10 modül rozeti katalogla birebir: paket dışı kısmı olan kart bunu rozetinde söyler (D-2)', () => {
    // Kart metni bir paket adı içeriyorsa (özelliğin bir kısmı üst pakette), kartta "more" rozet eki olmalı
    const cards = icerik.MODULES;
    assert.ok(cards.length >= 10, `${cards.length} kart`);
    const mixed = cards.filter((c) => Object.values(PLAN_NAMES).some((ad) => c.text.includes(ad)));
    assert.ok(mixed.length >= 4, 'paket adı anan kartlar bulundu');
    for (const c of mixed) if (!c.plan) assert.ok(c.more, `${c.key}: kart metni üst paketi anıyor ama rozet "Tüm paketler" diyor`);
    for (const c of mixed) if (c.more) assert.ok(c.text.includes(planPhrase(c.more.keys)), `${c.key}: metindeki paketler rozettekiyle aynı`);
    assert.deepEqual(icerik.ROLES.length, ROLE_IDS.length);
    const page = strip(read('src/app/karay/page.tsx'));
    assert.match(page, /m\.more/);
  });
});
