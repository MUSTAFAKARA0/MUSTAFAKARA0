/**
 * Kaynaktaki veritabanı okumalarını (from(…).select ve okuyan işlevler) sözdizimi ağacında bulur; sonucundaki `error`
 * bilgisinin alınıp alınmadığını söyler. Yazmalar kapsam dışıdır. Kullanan: okuma-hatasi.test.mjs.
 *
 *   ok       hata alınıyor (error okunuyor ya da readOrThrow'a veriliyor)
 *   ignored  hata alınmıyor: okuma hatası "kayıt yok" gibi görünür
 *   unknown  sonuç izlenemedi
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

const WRITES = new Set(['insert', 'update', 'upsert', 'delete']);

function sources(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !e.name.endsWith('.d.ts') ? [join(dir, e.name)] : [],
  );
}

/** a.b().c() zincirinin en dıştaki çağrısı ve zincirdeki yöntem adları (`then` zincirden sayılmaz) */
function chainOf(start) {
  const methods = [];
  let node = start;
  for (;;) {
    const access = node.parent;
    const called = ts.isPropertyAccessExpression(access) && access.expression === node && access.name.text !== 'then' && ts.isCallExpression(access.parent) && access.parent.expression === access;
    if (!called) return { node, methods };
    methods.push(access.name.text);
    node = access.parent;
  }
}

const transparent = (n) => ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n) || ts.isSatisfiesExpression(n);

/** Sarmalayan ayraç, tür dönüşümü ve `await` atlanır; `await` görüldü mü */
function unwrap(node) {
  let n = node;
  let awaited = false;
  while (transparent(n.parent) || ts.isAwaitExpression(n.parent) || (ts.isConditionalExpression(n.parent) && n.parent.condition !== n)) {
    n = n.parent;
    awaited ||= ts.isAwaitExpression(n);
  }
  return { n, awaited };
}

const takesError = (pattern) => pattern.elements.some((e) => e.dotDotDotToken || (e.propertyName ?? e.name).getText() === 'error');

function scopeOf(node) {
  let scope = node.parent;
  while (scope.parent && !ts.isFunctionLike(scope)) scope = scope.parent;
  return scope;
}

/** Kapsamda `name` değişkeninin değer olarak geçtiği yerler */
function usages(name, scope) {
  const out = [];
  const visit = (n) => {
    if (ts.isIdentifier(n) && n.text === name) {
      const p = n.parent;
      const label =
        (ts.isPropertyAccessExpression(p) && p.name === n) || ((ts.isPropertyAssignment(p) || ts.isVariableDeclaration(p) || ts.isBindingElement(p) || ts.isParameter(p) || ts.isPropertySignature(p)) && p.name === n);
      if (!label) out.push(n);
    }
    ts.forEachChild(n, visit);
  };
  visit(scope);
  return out;
}

const mentionsError = (scope) => /\.error\b|\{[^{}]*\berror\b[^{}]*\}/.test(scope.getText());

/** `x.error` yalnız koduna bakmak için mi okunuyor (`x.error?.code`, `x.error && EKSIK.includes(x.error.code)`): öteki hatalar görülmez */
function codeOnly(access) {
  const p = access.parent;
  if (ts.isPropertyAccessExpression(p)) return p.name.text === 'code';
  return ts.isBinaryExpression(p) && p.left === access && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && ts.isCallExpression(p.right) && /\.code\b/.test(p.right.getText());
}

/** Sonucun kendisi değişkende: hata okunuyor mu, ya da sonuç bütünüyle bir işleve veriliyor mu */
function resultChecked(name, scope) {
  return usages(name, scope).some((u) => {
    const p = u.parent;
    if (ts.isPropertyAccessExpression(p)) return p.name.text === 'error' && !codeOnly(p);
    if (ts.isVariableDeclaration(p)) return ts.isObjectBindingPattern(p.name) && takesError(p.name);
    if (ts.isForOfStatement(p) || ts.isArrayLiteralExpression(p)) return mentionsError(scope);
    return true;
  });
}

function target(name, from) {
  if (ts.isObjectBindingPattern(name)) return takesError(name) ? 'ok' : 'ignored';
  if (ts.isIdentifier(name)) return resultChecked(name.text, scopeOf(from)) ? 'ok' : 'ignored';
  return 'unknown';
}

/** Sorgu değişkende kuruluyor (let q = …; const base = () => …): beklendiği yerlere bakılır */
function deferred(name, from, isCall) {
  const results = usages(name, scopeOf(from))
    .map((u) => (isCall ? (ts.isCallExpression(u.parent) && u.parent.expression === u ? u.parent : null) : u))
    .filter((u) => u && !(ts.isBinaryExpression(u.parent) && u.parent.left === u))
    .map((u) => chainOf(u).node)
    .filter((u) => {
      const { n } = unwrap(u);
      return !(ts.isBinaryExpression(n.parent) && n.parent.left.getText() === name);
    })
    .map((u) => consumer(u));
  const known = results.filter((r) => r !== 'unknown');
  return known.length === 0 ? 'unknown' : known.includes('ignored') ? 'ignored' : 'ok';
}

function consumer(node) {
  const { n, awaited } = unwrap(node);
  const p = n.parent;
  if (ts.isCallExpression(p) && p.arguments.includes(n)) {
    if (/^(readOrThrow|section)$/.test(p.expression.getText())) return 'ok';
    return 'unknown';
  }
  if (ts.isVariableDeclaration(p)) {
    if (!awaited && ts.isIdentifier(p.name)) return deferred(p.name.text, p, false);
    return target(p.name, p);
  }
  if (ts.isPropertyAccessExpression(p) && p.expression === n) {
    if (p.name.text === 'then') return mentionsError(p.parent) ? 'ok' : 'ignored';
    return p.name.text === 'error' ? 'ok' : ['data', 'count'].includes(p.name.text) ? 'ignored' : 'unknown';
  }
  const fn = ts.isArrowFunction(p) ? p : ts.isReturnStatement(p) ? scopeOf(p) : null;
  if (fn && ts.isArrowFunction(fn)) {
    const outer = fn.parent;
    // fetchAll sayfaların hatasını kendi sonucunda döndürür
    if (ts.isCallExpression(outer) && /^(fetchAll|loadExportRows)\b/.test(outer.expression.getText())) return outer.expression.getText() === 'loadExportRows' ? 'ok' : consumer(outer);
    // Sağlık denetimleri hatayı bölümün "error" durumuna çevirir
    const check = ts.isPropertyAssignment(outer) ? outer.parent.parent : outer;
    if (ts.isCallExpression(check) && /^runChecks?$/.test(check.expression.getText())) return 'ok';
    if (ts.isVariableDeclaration(outer) && ts.isIdentifier(outer.name)) return deferred(outer.name.text, outer, true);
    if (ts.isCallExpression(outer) && /\.map$/.test(outer.expression.getText())) return mentionsError(scopeOf(outer)) ? 'ok' : 'ignored';
    if (ts.isParenthesizedExpression(outer) && ts.isCallExpression(outer.parent)) return consumer(outer.parent);
  }
  if (ts.isArrayLiteralExpression(p) && ts.isCallExpression(p.parent) && /^Promise\.all$/.test(p.parent.expression.getText())) {
    const decl = unwrap(p.parent).n.parent;
    if (!ts.isVariableDeclaration(decl)) return 'unknown';
    if (!ts.isArrayBindingPattern(decl.name)) return target(decl.name, decl);
    const el = decl.name.elements[p.elements.indexOf(n)];
    return el && ts.isBindingElement(el) ? target(el.name, decl) : 'ignored';
  }
  return 'unknown';
}

/** @param {string} root @param {ReadonlySet<string>} readRpcs yalnız okuyan işlevler */
export function scanReads(root, readRpcs) {
  const out = [];
  for (const file of sources(root)) {
    const text = readFileSync(file, 'utf8');
    if (!/\.(from|rpc)\(/.test(text)) continue;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (n) => {
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression)) {
        const kind = n.expression.name.text;
        const arg = n.arguments[0];
        const what = arg && ts.isStringLiteralLike(arg) ? arg.text : (arg?.getText().slice(0, 40) ?? '');
        const { node, methods } = chainOf(n);
        const read = kind === 'from' ? methods[0] === 'select' : kind === 'rpc' && (readRpcs.has(what) || !ts.isStringLiteralLike(arg));
        if (read && !methods.some((m) => WRITES.has(m)))
          out.push({ file: relative(root, file), line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1, what, result: consumer(node), start: node.getStart(), end: node.getEnd() });
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return out;
}

const EMPTY_WORDS = new Set(['null', 'undefined', '[]', '{}', '0', 'false', "''"]);

/** Boş sayılan değer: null, [], 0, new Set(), empty() ya da böyle bir alanı olan nesne */
function emptyValue(node) {
  let n = node;
  while (transparent(n)) n = n.expression;
  if (EMPTY_WORDS.has(n.getText().replace(/\s/g, ''))) return true;
  if (ts.isNewExpression(n)) return !n.arguments?.length;
  if (ts.isCallExpression(n)) return n.arguments.length === 0 && ts.isIdentifier(n.expression) && /^(empty|none)/i.test(n.expression.text);
  if (ts.isIdentifier(n)) return /^(empty|none)$/i.test(n.text);
  // Hatayı söyleyen nesne ({ ok: false }, { error: … }) boş sayılmaz
  return ts.isObjectLiteralExpression(n) && !n.properties.some((p) => /^(ok|error|failed|status)$/.test(p.name?.getText() ?? '')) && n.properties.some((p) => ts.isPropertyAssignment(p) && emptyValue(p.initializer));
}

/** Koşul hatanın türüne bakmadan "hata var" (true) ya da "hata yok" (false) diyor mu; başka koşulsa null */
function anyError(node) {
  let n = node;
  while (transparent(n)) n = n.expression;
  if (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.ExclamationToken) {
    const inner = anyError(n.operand);
    return inner === null ? null : !inner;
  }
  if (ts.isBinaryExpression(n) && [ts.SyntaxKind.BarBarToken, ts.SyntaxKind.AmpersandAmpersandToken].includes(n.operatorToken.kind)) return anyError(n.left) ?? anyError(n.right);
  const name = ts.isPropertyAccessExpression(n) ? n.name.text : ts.isIdentifier(n) ? n.text : '';
  return /^(error|\w+Error)$/.test(name) ? true : null;
}

/** Hata dalının döndürdüğü değer; dal eksik nesneyi ayırıp öteki hatayı fırlatıyorsa boş değer yalnız eksik nesne içindir */
const returned = (statement) => {
  if (statement && /\bthrow\b/.test(statement.getText())) return null;
  const only = statement && ts.isBlock(statement) ? statement.statements.at(-1) : statement;
  return only && ts.isReturnStatement(only) ? only.expression : null;
};

/** Hata alınıp boş değere çevrilen yerler: `if (error) return []`, `error ? null : data`. Ekranda "kayıt yok" ile karışabilir. */
export function scanEmptied(root) {
  const out = [];
  for (const file of sources(root)) {
    const text = readFileSync(file, 'utf8');
    if (!/\.(from|rpc)\(/.test(text)) continue;
    const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const visit = (n, fn) => {
      const name = ts.isFunctionDeclaration(n) ? (n.name?.text ?? fn) : fn;
      let onError = null;
      if (ts.isIfStatement(n)) {
        const any = anyError(n.expression);
        onError = any === null ? null : returned(any ? n.thenStatement : n.elseStatement);
      } else if (ts.isConditionalExpression(n)) {
        const any = anyError(n.condition);
        onError = any === null ? null : any ? n.whenTrue : n.whenFalse;
      }
      if (onError && emptyValue(onError)) out.push({ file: relative(root, file), line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1, fn: name, text: n.getText().slice(0, 120) });
      ts.forEachChild(n, (c) => visit(c, name));
    };
    visit(sf, '');
  }
  return out;
}
