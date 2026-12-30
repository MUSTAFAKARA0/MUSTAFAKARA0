/**
 * IA-xx · İş akışı envanteri (.github/workflows): bütün dosyalar taranır, adı ne olursa olsun.
 *
 *   IA-01  Klasörde yalnız sürekli kullanılan yedi iş akışı vardır; istek dosyaları da yalnız bilinenlerdir.
 *   IA-02  Canlı veritabanına yazan iş akışı yok: adres yalnız yedek ve salt okunur denetim işlerinde, yalnız bilinen betiklerle;
 *          onay ortamları, sır yazımı ve komutlar sınırlı. Tarayıcı, eski biçimler geri gelirse düşer (örneklerle sınanır).
 *   IA-03  Ana denetim (elvankent-ci.yml) tip, lint, birim, derleme, npm audit ve güvenlik testlerini bastırmadan koşar.
 *   IA-04  Bütün iş akışlarındaki run betikleri bash sözdizimine uygun.
 *   IA-05  Kod indiren adım geçici GitHub kimliğini diskte bırakmaz.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

const root = new URL('../../', import.meta.url).pathname;
const dir = path.join(root, '../.github/workflows');
const code = (t) => t.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
const wfs = Object.fromEntries(readdirSync(dir).sort().map((f) => [f, readFileSync(path.join(dir, f), 'utf8')]));

const KALAN = [
  'elvankent-backup.yml', 'elvankent-ci.yml', 'elvankent-kesinti-izleme.yml', 'elvankent-ki23-canli-denetim.yml',
  'elvankent-r2-diagnose.yml', 'elvankent-restore-drill.yml', 'elvankent-yedek-izleme.yml',
];
/** Canlı veritabanı adresini alan işler → çalıştırabildikleri betikler (ikisi de yalnız okur) */
const DB_ISLERI = {
  'elvankent-backup.yml/backup': ['backup-db.sh', 'rclone-log-summary.sh'],
  'elvankent-ki23-canli-denetim.yml/denetim': ['ki23-canli-denetim.sh', 'ki23-tetik-kontrol.sh'],
};
const DB_SORGU = `psql "$SUPABASE_DB_URL" -X -q -At -c 'show server_version_num'`;
const ORTAMLAR = ['ki23-canli-denetim', 'restore-drill', 'uretim-yedek'];
const SIRLAR = /^(SUPABASE_DB_URL|SUPABASE_S3_(ENDPOINT|REGION|ACCESS_KEY_ID|SECRET_ACCESS_KEY)|BACKUP_S3_(ENDPOINT|REGION|ACCESS_KEY_ID|SECRET_ACCESS_KEY)|RESTORE_S3_(ACCESS_KEY_ID|SECRET_ACCESS_KEY))$/;
const YASAK = [
  [/o5[a-z]?-uygula\.sh|o5-tek-kullanim\.sh/, 'tek seferlik uygulama betiği'],
  [/supabase\s+(--\S+\s+)*(link|db\s+push|migration\s+(up|repair))\b|--linked\b|--db-url\b/, 'uzak veritabanına geçiş komutu'],
  [/SUPABASE_ACCESS_TOKEN|api\.supabase\.com/, 'yönetim arayüzü erişimi'],
  [/^\s*pull_request_target\s*:/m, 'pull_request_target'],
  [/^\s*workflow_call\s*:|uses:\s*\.\/\.github\/workflows\//m, 'yeniden kullanılabilir iş akışı'],
  [/continue-on-error/, 'hata yutma'],
  [/:\s*write(-all)?\b/, 'yazma izni'],
];

/** Kural dışı her şeyin listesi; boş liste = temiz */
function ihlaller(akislar) {
  const out = [];
  for (const [f, ham] of Object.entries(akislar)) {
    const c = code(ham);
    if (!KALAN.includes(f)) out.push(`${f}: bilinmeyen iş akışı`);
    for (const [re, ad] of YASAK) if (re.test(c)) out.push(`${f}: ${ad}`);
    for (const l of c.split('\n')) {
      if (/\$\{\{[^}]*\bsecrets\b/.test(l) || /^\s*secrets\s*:/.test(l)) {
        const ad = l.match(/^\s+[A-Z0-9_]+: \$\{\{ secrets\.([A-Z0-9_]+) \}\}$/)?.[1];
        if (!ad || !SIRLAR.test(ad)) out.push(`${f}: sır yazımı ${l.trim()}`);
      }
      const ortam = l.match(/^\s*(?:"|')?environment(?:"|')?\s*:\s*(.*)$/);
      if (ortam && !ORTAMLAR.includes(ortam[1])) out.push(`${f}: ortam ${ortam[1] || '(blok)'}`);
    }
    const ji = c.indexOf('\njobs:\n');
    if (ji < 0) { out.push(`${f}: jobs bulunamadı`); continue; }
    if (/\bsecrets\./.test(c.slice(0, ji))) out.push(`${f}: sır iş düzeyinin dışında`);
    for (const parca of c.slice(ji + 7).split(/\n(?= {2}[A-Za-z0-9_-]+:\s*\n)/)) {
      if (!/SUPABASE_DB_URL/.test(parca)) continue;
      const is = `${f}/${parca.match(/^ {2}([A-Za-z0-9_-]+):/)?.[1]}`;
      const izinli = DB_ISLERI[is];
      if (!izinli) { out.push(`${is}: canlı veritabanı adresi`); continue; }
      for (const m of parca.matchAll(/([A-Za-z0-9_.-]+\.(?:sh|mjs|js|py|sql))\b/g)) {
        if (!izinli.includes(m[1]) && m[1] !== 'apt.postgresql.org.sh') out.push(`${is}: betik ${m[1]}`);
      }
      // Adresle doğrudan psql: yalnız sürüm sorgusu
      for (const l of parca.replaceAll(DB_SORGU, '').split('\n')) {
        if (/\b(psql|pg_restore)\b[^\n]*(_DB_URL|postgres(ql)?:|-f\b|-c\b|-d\b|<)/.test(l)) out.push(`${is}: doğrudan veritabanı komutu`);
      }
    }
  }
  return out;
}

describe('IA-01 klasörde yalnız sürekli kullanılan iş akışları', () => {
  test('dosya listesi tam olarak bu yedi dosya', () => {
    assert.deepEqual(Object.keys(wfs), KALAN);
  });
  test('istek dosyaları: yalnız bilinenler; iş akışlarının izlediği her istek dosyası var', () => {
    const istek = readdirSync(path.join(root, 'ops-requests')).sort();
    assert.deepEqual(istek, ['ki23-canli-denetim.request', 'r2-diagnose.request', 'restore-drill.request']);
    const izlenen = Object.values(wfs).flatMap((w) => [...code(w).matchAll(/ops-requests\/([a-z0-9-]+\.request)/g)].map((m) => m[1]));
    assert.deepEqual([...new Set(izlenen)].sort(), ['ki23-canli-denetim.request', 'restore-drill.request']);
  });
});

describe('IA-02 canlı veritabanına yazan iş akışı yok', () => {
  test('bütün iş akışları kurallara uyar', () => {
    assert.deepEqual(ihlaller(wfs), []);
  });
  test('tarayıcı boşa çalışmıyor: iki okuyan iş de gerçekten bulunur', () => {
    for (const is of Object.keys(DB_ISLERI)) {
      const [f, ad] = is.split('/');
      assert.match(code(wfs[f]), new RegExp(`\\n {2}${ad}:\\n[\\s\\S]*secrets\\.SUPABASE_DB_URL`), is);
    }
  });

  const is = (govde, ust = '') => `name: x\n\non:\n  push:\n${ust}\njobs:\n  uygula:\n    runs-on: ubuntu-24.04\n${govde}`;
  const sir = '    env:\n      DB: ${{ secrets.SUPABASE_DB_URL }}\n';
  const ORNEK = [
    ['eski ad ve biçim', 'elvankent-o5a-uygula.yml', is(`    environment: o5a-uygula\n${sir}    steps:\n      - run: bash scripts/o5a-uygula.sh\n`), [/bilinmeyen/, /uygulama betiği/, /ortam o5a-uygula/, /canlı veritabanı adresi/]],
    ['başka ad ve .yaml uzantısı', 'yeni.yaml', is(`${sir}    steps:\n      - run: psql "$DB" -f x.sql\n`), [/bilinmeyen/, /canlı veritabanı adresi/]],
    ['sır başka adla', 'elvankent-ci.yml', is('    env:\n      DB: ${{ secrets.CANLI_DB }}\n'), [/sır yazımı/]],
    ['sır köşeli ayraçla', 'elvankent-ci.yml', is("    env:\n      DB: ${{ secrets['SUPABASE_DB_URL'] }}\n"), [/sır yazımı/]],
    ['bütün sırlar', 'elvankent-ci.yml', is('    env:\n      S: ${{ toJSON(secrets) }}\n'), [/sır yazımı/]],
    ['blok biçiminde ortam', 'elvankent-ci.yml', is('    environment:\n      name: o5a-uygula\n'), [/ortam \(blok\)/]],
    ['geçiş komutu', 'elvankent-ci.yml', is('    steps:\n      - run: supabase db push --linked\n'), [/geçiş komutu/]],
    ['çağrılan iş akışı', 'elvankent-ci.yml', is('    uses: ./.github/workflows/x.yml\n    secrets: inherit\n'), [/yeniden kullanılabilir/, /sır yazımı/]],
    ['yazma izni', 'elvankent-ci.yml', is('    permissions:\n      contents: write\n'), [/yazma izni/]],
    ['hata yutan adım', 'elvankent-ci.yml', is('    steps:\n      - run: npm audit\n        continue-on-error: true\n'), [/hata yutma/]],
    ['var olan iş akışında yeni iş', 'elvankent-backup.yml', wfs['elvankent-backup.yml'] + `\n  ek:\n    runs-on: ubuntu-24.04\n${sir}`, [/backup\.yml\/ek: canlı veritabanı adresi/]],
    ['yedek işinde ek betik', 'elvankent-backup.yml', wfs['elvankent-backup.yml'].replace('bash elvankent-gayrimenkul/scripts/backup-db.sh', 'bash elvankent-gayrimenkul/scripts/baska.sh'), [/betik baska\.sh/]],
    ['yedek işinde doğrudan SQL', 'elvankent-backup.yml', wfs['elvankent-backup.yml'].replace("-c 'show server_version_num'", "-c 'drop table x'"), [/doğrudan veritabanı komutu/]],
    ['denetim işinde SQL dosyası', 'elvankent-ki23-canli-denetim.yml', wfs['elvankent-ki23-canli-denetim.yml'].replace('run: bash scripts/ki23-canli-denetim.sh', 'run: psql "$DENETIM_DB_URL" -f supabase/ops/x/03_apply.sql'), [/betik 03_apply\.sql/, /doğrudan veritabanı komutu/]],
  ];
  for (const [ad, f, metin, beklenen] of ORNEK) {
    test(`tarayıcı yakalar: ${ad}`, () => {
      const v = ihlaller({ [f]: metin });
      for (const re of beklenen) assert.ok(v.some((x) => re.test(x)), `${re} beklenirdi: ${JSON.stringify(v)}`);
    });
  }
});

describe('IA-03 ana denetim adımları bastırılmadan koşar', () => {
  const ci = code(wfs['elvankent-ci.yml']);
  const is = (ad) => ci.split(/\n(?= {2}[a-z][a-z0-9-]*:\n)/).find((p) => p.startsWith(`  ${ad}:\n`)) ?? '';
  test('quality: tip, lint, birim, derleme ve npm audit', () => {
    const satir = is('quality').split('\n').map((l) => l.trim().replace(/^- /, ''));
    for (const k of ['npm ci', 'npm run typecheck', 'npm run lint', 'npm run test:unit', 'npm run build', 'npm audit --omit=dev --audit-level=high']) {
      assert.ok(satir.includes(`run: ${k}`), k);
    }
    assert.equal(ci.match(/npm audit/g).length, 1, 'npm audit yalnız bu biçimde');
  });
  test('database: güvenlik testleri (npm test) koşar, hata kodu korunur, atlanan test reddedilir', () => {
    assert.match(is('database'), /run: npm test > "\$RUNNER_TEMP\/npm-test\.log" 2>&1 \|\| s=\$\?;[^\n]*\[ "\$\{s:-0\}" -eq 0 \] \|\| exit "\$s"; node scripts\/assert-no-skipped-tests\.mjs/);
  });
  test('ci yalnız okuma izniyle çalışır, sır kullanmaz', () => {
    assert.match(ci, /\npermissions:\n {2}contents: read\n/);
    assert.doesNotMatch(ci, /secrets\.|git push/);
  });
});

describe('IA-04 run betikleri', () => {
  test('bash -n (bütün iş akışları)', () => {
    let sayi = 0;
    for (const [name, text] of Object.entries(wfs)) {
      const lines = text.split('\n');
      for (let i = 0; i < lines.length; i += 1) {
        if (!/^\s*(?:- )?run: \|$/.test(lines[i])) continue;
        const body = [];
        let indent = null;
        for (let j = i + 1; j < lines.length; j += 1) {
          if (lines[j].trim() === '') { body.push(''); continue; }
          const ind = lines[j].match(/^\s*/)[0].length;
          if (indent === null) indent = ind;
          if (ind < indent) break;
          body.push(lines[j].slice(indent));
        }
        const r = spawnSync('bash', ['-n'], { input: body.join('\n'), encoding: 'utf8' });
        assert.equal(r.status, 0, `${name}:${i + 1} ${r.stderr}`);
        sayi += 1;
      }
    }
    assert.ok(sayi >= 10, `betik bulundu: ${sayi}`);
  });
});

describe('IA-05 kod indirme adımları', () => {
  // elvankent-backup.yml kendi değişikliğinde düzeltilir
  for (const [f, metin] of Object.entries(wfs).filter(([ad]) => ad !== 'elvankent-backup.yml')) {
    test(`${f}: her indirme adımında persist-credentials: false`, () => {
      const adimlar = code(metin).split(/\n(?= {6}- )/).filter((a) => /uses: actions\/checkout@/.test(a));
      for (const a of adimlar) assert.match(a, /\n {10}persist-credentials: false(\n|$)/, a);
    });
  }
});
