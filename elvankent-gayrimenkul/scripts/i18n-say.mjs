#!/usr/bin/env node
/**
 * Kullanıcıya görünen sabit metin sayacı (TypeScript AST).
 *
 *   node scripts/i18n-say.mjs .                          özet tablo (modül × dosya × metin)
 *   node scripts/i18n-say.mjs . --json cikti.json        bütün bulgular (dosya, satır, tür, metin, modül)
 *   node scripts/i18n-say.mjs . --dosya                  dosya bazında sayılar
 *   node scripts/i18n-say.mjs . --yasak yol1 yol2 …      "taşınan modülde yeni sabit metin yasak" kontrolü:
 *                                                      verilen dosya/klasörlerde bulgu varsa çıkış kodu 1
 *   node scripts/i18n-say.mjs . --kayip once.json        taşıma denetimi: "once.json"daki (--json çıktısı) metinlerden artık
 *                                                      kaynakta HİÇ bulunmayanlar (sözlük dahil aranır); varsa çıkış 1
 *   node scripts/i18n-say.mjs . --kalan istisna.json    sözlük dışında kalan HER metin istisna listesinde mi (src/i18n/tasinan/istisnalar.json);
 *                                                      listede olmayan dosya ya da listedeki sayının aşılması çıkış 1
 *   node scripts/i18n-say.mjs . --belirsiz               emin olunamayan (Türkçe imi taşımayan) metinler
 *
 * Sayım birimi: kaynakta bir kez yazılan metin parçası (JSX metni, dize ya da şablon). Aynı metnin iki yerde
 * yazılması iki sayılır; tekil metin sayısı ayrıca verilir. Bir satırda `${}` ile bölünen şablon TEK sayılır.
 *
 * İstisna: satırda ya da önceki satırda `i18n-disi: <neden>` yorumu varsa bulgu sayılmaz.
 * typescript, proje kökündeki node_modules'tan okunur; hiçbir dosya yazılmaz (--json dışında).
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const args = process.argv.slice(2);
const root = path.resolve(args[0] && !args[0].startsWith('--') ? args.shift() : '.');
const ts = createRequire(path.join(root, 'package.json'))('typescript');
const SRC = path.join(root, 'src');

// ------------------------------------------------------------------ Modüller (ilk eşleşen kazanır)
const MODULES = [
  ['sözlük (kaynak)', /^i18n\//],
  // KARAYS tanıtım sayfası (yasal metinleri çevrilmez)
  ['karays.com', /^(app\/karay(-en)?\/|components\/karay\/|modules\/karay\/(?!profile)|app\/actions\/karay\.ts|lib\/karay-lead)/],
  ['e-postalar', /^modules\/(notifications\/|platform\/invitations\/email|crm\/notifications)|^app\/api\/cron\/morning-digest/],
  ['sunum', /^(components\/presentation\/|modules\/presentations\/|app\/api\/sunum\/|app\/t\/\[tenant\]\/(s|koleksiyon)\/|app\/admin\/\(panel\)\/koleksiyonlar|components\/admin\/crm\/(collection-form|regenerate-link|copy-link))/],
  // konsol
  ['konsol: ofis listesi + yeni ofis', /^(app\/platform\/\(konsol\)\/(siteler\/page|siteler\/yeni|organizasyonlar\/(page|yeni)|page|layout)|app\/platform\/(giris|layout)|components\/platform\/(site-wizard|org-table|platform-nav|nav-toggle|status-badge|konsol-skeleton|office-map|site\/site-row-menu)|components\/panel\/platform-auth-card|app\/actions\/(site-create|platform)\.ts|modules\/platform\/(org-schema|provisioning|customers|sites|customer-status|queries))/],
  ['konsol: geri kalan', /^(app\/platform\/|components\/platform\/|app\/actions\/(karay-admin|platform-monitoring|billing|site-builder)|modules\/(platform|karay)\/|app\/api\/platform|modules\/billing\/(payment-admin|manual-extension|plan-assign|plan-change|term-rules|webhook|provider))/],
  // Tema/desen adları ve katalog metinleri yalnız panel ve konsolda görünür (ziyaretçi görmez)
  ['panel: geri kalan', /^(theme-engine\/|components\/patterns\/(registry|surfaces|contracts)\.ts|site-preview\/|site-factory\/)/],
  // ofis sitesi
  ['ofis sitesi', /^(app\/t\/|components\/(site|layout|home|patterns|property|search|forms|gallery|content)\/|components\/common\/(cookie|empty-state|page-header|breadcrumbs|pagination|error-view|root-not-found|maps)|site-config\/(nav|pages|defaults)|modules\/(properties\/(routes|filters|search-options|price-drop|queries|taxonomy|constants)|seo\/|content\/(default-pages|hours|queries|markdown))|app\/actions\/public\.ts|app\/api\/(track|tiles|site-preview)|platform\/tenant\/)/],
  // panel
  ['panel: giriş/menü/Bugün', /^(app\/admin\/(giris|sifremi-unuttum|sifre-yenile|davet|dogrulama|erisim-yok|yetkisiz|kurulum|auth|layout|not-found)|app\/admin\/\(panel\)\/(bugun|page|layout|error)|components\/admin\/(admin-shell|nav-config|notification-bell|theme-toggle|onboarding-checklist|subscription-strip|setup-|mfa)|components\/panel\/(auth|login|password|reset|activation|section-nav|breadcrumbs)|app\/actions\/(auth|invitation|mfa|setup)|modules\/(crm\/today|onboarding|billing\/subscription-strip)|platform\/auth\/|app\/api\/admin\/bildirimler)/],
  ['panel: takvim/randevu/görev', /^(app\/admin\/\(panel\)\/(takvim|randevular|gorevler)|app\/actions\/admin-(calendar|tasks|digest)|components\/admin\/crm\/(calendar|appointment|task-|new-task)|components\/admin\/morning-digest|modules\/crm\/(calendar|task)|app\/api\/admin\/gorev)/],
  ['panel: talepler', /^(app\/admin\/\(panel\)\/(talepler|satis)|components\/admin\/crm\/(lead-|new-lead|pipeline|stage|transfer|agent-scope)|modules\/crm\/(pipeline|constants|assignment|admin-queries|validation)|app\/actions\/admin-(crm|pipeline)|lib\/lead-details)/],
  ['panel: müşteriler+match', /^(app\/admin\/\(panel\)\/(musteriler|eslesmeler)|components\/admin\/crm\/|components\/crm\/|modules\/crm\/(customers|match|criteria|personal-data|region-filter)|app\/actions\/admin-(customers|criteria|match)|app\/api\/admin\/musteriler)/],
  ['panel: ilanlar', /^(app\/admin\/\((panel|print)\)\/ilanlar|components\/admin\/(editor|listings|media)|modules\/(properties|media)\/|app\/actions\/(admin-properties|media|locations)|app\/api\/admin\/properties)/],
  ['panel: geri kalan', /^(app\/admin\/|components\/(admin|site-editor|domains)\/|app\/actions\/|app\/api\/admin|modules\/|site-editor\/|site-factory\/|site-preview\/|site-config\/|app\/site-onizleme|app\/api\/)/],
  ['ortak', /.*/],
];
const moduleOf = (rel) => MODULES.find(([, re]) => re.test(rel))[0];

// ------------------------------------------------------------------ Metin mi, kod değeri mi?
const TR = /[çğıöşüÇĞİÖŞÜâîû]/;
// Türkçe harf taşımayan ama açıkça Türkçe olan sözcükler (tek başına ya da cümle içinde)
const TR_WORDS =
  /\b(ve|veya|ile|bir|bu|yok|var|yeni|ilan|ilanlar|ilanlara|talep|talepler|kaydet|sil|iptal|kapat|ekle|devam|tamam|evet|telefon|adres|ofis|panel|menu|ara|ay|site|oda|daire|arsa|villa|konut|ticari|fiyat|konum|harita|randevu|sunum|takvim|bekleyen|son|ilk|sonraki|sahibi|yetki|yetkili|hesap|kullan\w*|girin|deneyin|yaz\w*|sayfa\w*|g[iö]nder\w*|tarih|saat|not|notlar|durum|liste|filtre|filtreler|temizle|detay|gizle|arayin|bilgi\w*|marka|renk\w*|blog|rehber|hizmet\w*|kapal\w*|mahalle\w*|toplam|adet|metin|dosya|belge|resim|video|kapak|taslak|yay[iı]n\w*|adet|anahtar|paket|deneme|abone\w*|fatura|kart|kurumsal|profesyonel|danisman|editor|bodrum|zemin|bahce|teras|balkon|asansor|otopark|esyali|krediye|uygun|satilik|kiralik|hepsi|her|en|az|gun|hafta|yil|dakika|olarak|gelen|giden|onay|onayla|reddet|kabul|tercihler|analitik|zorunlu|gorev|gorevler|merhaba)\b/i;
const CODEY = [
  /^[a-z0-9_.:/#@$%&=?*+\-[\]{}()|,;<>!~^\\]+$/, // tek parça küçük harfli kod değeri: slug, anahtar, yol, sınıf
  /^(https?:|mailto:|tel:|data:|\/)/,
  /^[A-Z0-9_]{2,}$/, // SABIT_AD
  /^[\d\s.,:/+\-–—×%·•…()|#]*$/,
];
const isTailwind = (s) => /(^|\s)(flex|grid|text-|bg-|px-|py-|mt-|mb-|w-|h-|size-|rounded|border|absolute|relative|hidden|inline|sm:|md:|lg:|hover:|gap-|items-|font-|kp-|su-)/.test(s) && !TR.test(s);
/** CSS / betik gövdesi (kullanıcı görmez) */
const isCss = (s) => /\/\*[\s\S]*?\*\//.test(s) || /[{;]\s*[-\w]+\s*:[^;{}]+[;}]/.test(s) || /^\s*(try\{|\(function|linear-gradient|radial-gradient|@(page|media|import))/.test(s);
/** Özel ad / marka / kısaltma: dilden bağımsız, sözlüğe girmez */
const PROPER = /^(WhatsApp|Instagram|Facebook|YouTube|LinkedIn|TikTok|X|KARAYS?( Match)?|Karay|SEO|CRM|PDF|CSV|QR|KVKK|MFA|TXT|DNS|CNAME|JPG|PNG|WEBP|AVIF|MB|KB|OpenStreetMap|Google|Vercel|Supabase|EUR|USD|TRY|TL|VIP|m²)$/i;
const clean = (s) => s.replace(/\s+/g, ' ').trim();
const hasLetters = (s) => /\p{L}{2,}/u.test(s);

/** 'evet' = Türkçe metin · 'belirsiz' = görünen konumda ama Türkçe imi yok (WhatsApp, SEO, Header…) · null = kod */
function classify(text, visible) {
  const s = clean(text.replace(/<[a-z!/][^>]*>/gi, ' ')); // e-posta şablonlarında HTML etiketleri atılır
  if (!s || !hasLetters(s)) return null;
  if (isCss(s) || isTailwind(s)) return null;
  if (TR.test(s)) return 'evet';
  if (!visible && CODEY.some((re) => re.test(s))) return null;
  if (TR_WORDS.test(s) && (visible || /\s/.test(s) || /^[A-ZÇĞİÖŞÜ]/.test(s))) return 'evet';
  if (!visible) return null;
  if (CODEY.some((re) => re.test(s)) || PROPER.test(s) || (/^[#\w.-]+$/.test(s) && !/^\p{Lu}\p{Ll}/u.test(s))) return null;
  // Görünen konumda, boşluk içeren ya da büyük harfle başlayan metin sözlüğe girer; dosya biçimi / alan adı örnekleri belirsiz
  return /\d.*(MB|px)|\.(com|tr)\b|<|&/.test(s) || visible === 'zayıf' ? 'belirsiz' : 'evet';
}

const VISIBLE_ATTRS = new Set(['title', 'aria-label', 'ariaLabel', 'placeholder', 'alt', 'label', 'description', 'heading', 'eyebrow', 'hint', 'helper', 'help', 'message', 'caption', 'subtitle', 'text', 'aria-description', 'aria-roledescription', 'aria-valuetext', 'confirmLabel', 'cancelLabel', 'emptyLabel', 'submitLabel', 'ctaLabel', 'note', 'summary', 'successMessage', 'pendingLabel', 'error', 'tooltip']);
const HIDDEN_ATTRS = new Set(['className', 'class', 'href', 'src', 'id', 'key', 'name', 'type', 'value', 'htmlFor', 'aria-labelledby', 'rel', 'target', 'style', 'variant', 'size', 'tone', 'action', 'method', 'role', 'd', 'fill', 'viewBox', 'autoComplete', 'inputMode', 'pattern', 'accept', 'data-surface']);
const VISIBLE_KEYS = new Set([...VISIBLE_ATTRS, 'error', 'errors', 'detail', 'details', 'body', 'subject', 'preheader', 'name', 'short_name', 'headline', 'question', 'answer', 'q', 'a', 'reason', 'badge', 'empty', 'warning', 'info', 'success', 'content', 'siteName']);
const NON_UI_CALLS = /^(console\.\w+|require|import|cn|cx|clsx|cva|twMerge|querySelector\w*|getElementById|addEventListener|removeEventListener|matchMedia|createElement|setAttribute|getAttribute|localStorage\.\w+|sessionStorage\.\w+|rpc|from|select|eq|order|in|test|match|replace|replaceAll|split|includes|startsWith|endsWith|join|RegExp|headers\.\w+|searchParams\.\w+|Symbol|NumberFormat|DateTimeFormat|Collator|unstable_cache)$/;

function calleeName(node) {
  const e = node.expression;
  if (ts.isIdentifier(e)) return e.text;
  if (ts.isPropertyAccessExpression(e)) {
    const left = ts.isIdentifier(e.expression) ? e.expression.text : '';
    return left === 'console' || left === 'localStorage' || left === 'sessionStorage' || left === 'headers' || left === 'searchParams' ? `${left}.${e.name.text}` : e.name.text;
  }
  return '';
}

/** Metnin yeri → tür adı ve "görünen konum" bilgisi; null = kesin kod */
function context(node, rel) {
  let p = node.parent;
  let child = node;
  // Sarmalayıcıları atla
  while (p && (ts.isParenthesizedExpression(p) || ts.isConditionalExpression(p) || ts.isAsExpression(p) || ts.isSatisfiesExpression(p) || (ts.isBinaryExpression(p) && [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.PlusToken].includes(p.operatorToken.kind)))) {
    if (ts.isConditionalExpression(p) && p.condition === child) return null;
    child = p;
    p = p.parent;
  }
  if (!p) return { kind: 'diğer', visible: false };
  if (ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isExternalModuleReference(p) || ts.isLiteralTypeNode(p) || ts.isModuleDeclaration(p)) return null;
  if (ts.isBinaryExpression(p)) return null; // karşılaştırma
  if (ts.isCaseClause(p) || ts.isElementAccessExpression(p)) return null;
  if (ts.isPropertyAssignment(p) && p.name === child) return null;
  if (ts.isComputedPropertyName(p)) return null;
  if (ts.isJsxExpression(p)) {
    if (ts.isJsxAttribute(p.parent)) p = p.parent;
    else return { kind: 'JSX metni', visible: true };
  }
  if (ts.isJsxAttribute(p)) {
    const a = p.name.getText();
    if (HIDDEN_ATTRS.has(a) || a.startsWith('data-')) return null;
    const vis = VISIBLE_ATTRS.has(a) || a.startsWith('aria-l');
    return { kind: vis ? 'nitelik' : 'nitelik (özel)', visible: vis };
  }
  if (ts.isTaggedTemplateExpression(p)) return null;
  if (ts.isCallExpression(p) || ts.isNewExpression(p)) {
    const n = calleeName(p);
    if (NON_UI_CALLS.test(n)) return null;
    if (/Error$/.test(n) || /^(fail|refine|min|max|regex|length|setError|setCustomValidity|toast|success|error|warning|info|message)$/.test(n)) return { kind: 'hata/bildirim iletisi', visible: true };
    return { kind: 'işlev bağımsız değişkeni', visible: false };
  }
  if (ts.isPropertyAssignment(p)) {
    const k = p.name.getText().replace(/['"]/g, '');
    if (['className', 'class', 'href', 'path', 'key', 'id', 'slug', 'value', 'type', 'icon', 'tone', 'variant'].includes(k)) return null;
    if (/^modules\/seo|\/og\/|manifest/.test(rel)) return { kind: 'metadata/OG/manifest', visible: 'zayıf' };
    if (k === 'message' || k === 'error' || k === 'hint') return { kind: 'hata/bildirim iletisi', visible: true };
    return { kind: 'etiket haritası/nesne alanı', visible: VISIBLE_KEYS.has(k) && (/^(name|a|q|text|content)$/.test(k) ? 'zayıf' : true) };
  }
  if (ts.isArrayLiteralExpression(p)) return { kind: 'dizi öğesi', visible: false };
  if (ts.isReturnStatement(p) || ts.isArrowFunction(p)) return { kind: 'dönüş değeri', visible: false };
  if (ts.isVariableDeclaration(p) || ts.isParameter(p) || ts.isBindingElement(p) || ts.isPropertyDeclaration(p)) return { kind: 'sabit/değişken', visible: false };
  if (ts.isTemplateSpan(p)) return { kind: 'şablon içi', visible: false };
  return { kind: 'diğer', visible: false };
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const f = path.join(dir, name);
    if (statSync(f).isDirectory()) walk(f, out);
    else if (/\.(tsx?|css)$/.test(name) && !name.endsWith('.d.ts')) out.push(f);
  }
  return out;
}

const SKIP = /^(types\/|instrumentation)/;
/** Yalnız günlüğe ya da geliştiriciye giden metin: throw new Error (ActionError / kullanıcı iletisi değil) */
function developerOnly(node) {
  for (let p = node.parent, i = 0; p && i < 6; p = p.parent, i++) {
    if (ts.isNewExpression(p) && ts.isIdentifier(p.expression) && p.expression.text === 'Error') return true;
    if (ts.isCallExpression(p) && calleeName(p).startsWith('console.')) return true;
    if (ts.isJsxElement(p) || ts.isFunctionLike(p)) return false;
  }
  return false;
}

/** i18n-disi işaretli metinler: bulgu değildir ama kaynakta durur (--kayip bunları kayıp saymaz) */
const muaf = [];

export function scan() {
  const findings = [];
  for (const file of walk(SRC)) {
    const rel = path.relative(SRC, file).split(path.sep).join('/');
    if (SKIP.test(rel)) continue;
    const code = readFileSync(file, 'utf8');
    const lines = code.split('\n');
    const exempt = (line) => /i18n-disi:/.test(lines[line - 1] ?? '') || /i18n-disi:/.test(lines[line - 2] ?? '');
    const push = (line, kind, text, cls) => {
      if (exempt(line)) return void muaf.push(clean(text));
      findings.push({ file: `src/${rel}`, line, module: moduleOf(rel), kind, text: clean(text), cls });
    };
    if (file.endsWith('.css')) {
      code.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/content:\s*(["'])(.*?)\1/g, (m, _q, t, off) => {
        const cls = classify(t, true);
        if (cls) push(code.slice(0, off).split('\n').length, 'CSS content', t, cls);
        return m;
      });
      continue;
    }
    const sf = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const isMeta = (n) => {
      for (let p = n.parent; p; p = p.parent) {
        if (ts.isFunctionDeclaration(p) && p.name?.text === 'generateMetadata') return true;
        if (ts.isVariableDeclaration(p) && p.name.getText() === 'metadata') return true;
      }
      return false;
    };
    const visit = (node) => {
      if (ts.isTypeNode(node)) return;
      let text = null;
      if (ts.isJsxText(node)) text = node.text;
      else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) text = node.text;
      else if (ts.isTemplateExpression(node)) text = node.head.text + node.templateSpans.map((s) => `{…}${s.literal.text}`).join('');
      if (text !== null) {
        const inDict = rel.startsWith('i18n/');
        const c = inDict ? { kind: 'sözlük', visible: true } : ts.isJsxText(node) ? { kind: 'JSX metni', visible: true } : context(node, rel);
        if (c) {
          const cls = classify(text.replaceAll('{…}', ' '), c.visible);
          if (cls) push(sf.getLineAndCharacterOfPosition(node.getStart()).line + 1, developerOnly(node) ? 'geliştirici/günlük' : isMeta(node) ? 'metadata/OG/manifest' : c.kind, text, cls);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  return findings;
}

const all = scan();
const opt = (n) => args.includes(n);
if (opt('--json')) writeFileSync(args[args.indexOf('--json') + 1], JSON.stringify(all, null, 1));

if (opt('--kayip')) {
  // Yer tutucular eşitlenir: `{…}` (şablon) ile {ad} (sözlük) aynı sayılır
  const norm = (t) => t.replace(/\{(?:…|\w+)\}/g, '{}').replace(/\s+/g, ' ').trim();
  const now = new Set([...all.map((f) => f.text), ...muaf].map(norm));
  const before = JSON.parse(readFileSync(args[args.indexOf('--kayip') + 1], 'utf8'));
  const lost = before.filter((f) => f.cls === 'evet' && f.kind !== 'geliştirici/günlük' && !now.has(norm(f.text)));
  for (const f of lost) console.log(`${f.file}:${f.line}  ${f.text.slice(0, 120)}`);
  console.log(`\n${lost.length} metin kaynakta bulunamadı (birleştirilen cümle parçaları elle doğrulanır).`);
  process.exit(lost.length ? 1 : 0);
}

if (opt('--yasak')) {
  const targets = args.slice(args.indexOf('--yasak') + 1).filter((a) => !a.startsWith('--')).map((t) => t.replace(/\/$/, ''));
  const bad = all.filter((f) => f.cls === 'evet' && f.kind !== 'geliştirici/günlük' && !f.file.startsWith('src/i18n/') && targets.some((t) => f.file === t || f.file.startsWith(`${t}/`)));
  for (const b of bad) console.error(`${b.file}:${b.line}  [${b.kind}]  ${b.text.slice(0, 100)}`);
  console.error(bad.length ? `\n${bad.length} sabit metin sözlük dışında.` : 'Temiz: sözlük dışında sabit metin yok.');
  process.exit(bad.length ? 1 : 0);
}

if (opt('--kalan')) {
  const { bekleyen, istisnalar } = JSON.parse(readFileSync(args[args.indexOf('--kalan') + 1], 'utf8'));
  const sayi = new Map(istisnalar.map((i) => [i.yol, 0]));
  const bad = [];
  for (const f of all.filter((x) => x.cls === 'evet' && x.kind !== 'geliştirici/günlük' && !x.file.startsWith('src/i18n/') && !bekleyen.includes(x.module))) {
    const i = istisnalar.find((x) => f.file === x.yol || f.file.startsWith(`${x.yol}/`));
    if (!i) bad.push(`${f.file}:${f.line}  [${f.kind}]  ${f.text.slice(0, 100)}`);
    else sayi.set(i.yol, sayi.get(i.yol) + 1);
  }
  for (const i of istisnalar) if (sayi.get(i.yol) > i.adet) bad.push(`${i.yol}: istisna ${i.adet} metin, kaynakta ${sayi.get(i.yol)} (yeni metin sözlüğe taşınır ya da nedeniyle listeye yazılır)`);
  for (const b of bad) console.error(b);
  console.error(bad.length ? `\n${bad.length} sorun.` : 'Temiz: sözlük dışındaki her metin istisna listesinde.');
  process.exit(bad.length ? 1 : 0);
}

const ui = all.filter((f) => f.cls === 'evet' && f.kind !== 'geliştirici/günlük');
const pad = (s, n) => String(s).padEnd(n);
const num = (s, n) => String(s).padStart(n);
const words = (l) => l.reduce((n, f) => n + f.text.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length, 0);
if (opt('--dosya')) {
  const by = Map.groupBy(ui, (f) => f.file);
  for (const [f, l] of [...by].sort((a, b) => b[1].length - a[1].length)) console.log(num(l.length, 5), pad(l[0].module, 34), f);
} else if (opt('--belirsiz')) {
  for (const f of all.filter((x) => x.cls === 'belirsiz')) console.log(`${f.file}:${f.line} [${f.kind}] ${f.text.slice(0, 90)}`);
} else {
  console.log(pad('modül', 36), num('dosya', 6), num('metin', 6), num('tekil', 6), num('sözcük', 7), num('belirsiz', 9));
  for (const name of [...new Set(MODULES.map((m) => m[0]))].filter((n) => ui.some((f) => f.module === n))) {
    const l = ui.filter((f) => f.module === name);
    console.log(pad(name, 36), num(new Set(l.map((f) => f.file)).size, 6), num(l.length, 6), num(new Set(l.map((f) => f.text)).size, 6), num(words(l), 7), num(all.filter((f) => f.module === name && f.cls === 'belirsiz').length, 9));
  }
  console.log(pad('TOPLAM', 36), num(new Set(ui.map((f) => f.file)).size, 6), num(ui.length, 6), num(new Set(ui.map((f) => f.text)).size, 6), num(words(ui), 7), num(all.filter((f) => f.cls === 'belirsiz').length, 9));
  console.log('\nTüre göre:');
  for (const [k, l] of [...Map.groupBy(ui, (f) => f.kind)].sort((a, b) => b[1].length - a[1].length)) console.log(num(l.length, 6), k);
  console.log(num(all.filter((f) => f.kind === 'geliştirici/günlük').length, 6), 'geliştirici/günlük (sayıma dahil değil)');
}
