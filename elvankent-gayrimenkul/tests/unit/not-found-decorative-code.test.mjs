/**
 * NFD-xx · Ziyaretçi 404 görünümü (src/components/common/error-view.tsx): büyük, soluk "404" süstür.
 * Kusur: süs, sayfada gerçek metin düğümüydü; axe color-contrast (WCAG 2.1 AA 1.4.3) soluk rengini yetersiz buluyordu.
 * Kural: soluk (saydamlıklı) renkte GERÇEK metin bulunmaz; süs yalnız CSS içeriğidir (data-code → ::before) ve
 * ekran okuyucudan gizlidir. Bileşen derlenip çağrılır, dönen öğe ağacı dolaşılır (kaynak metni aranmaz).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import ts from 'typescript';

const source = readFileSync(new URL('../../src/components/common/error-view.tsx', import.meta.url), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
const element = (type, props) => ({ type, props });
const mod = { exports: {} };
// Alt bileşenler (Link, Button, simgeler) yalnız ad olarak kalır; ağaçları burada sınanmaz
const load = (id) => (id === 'react/jsx-runtime' ? { jsx: element, jsxs: element, Fragment: 'fragment' } : new Proxy({ __esModule: true }, { get: (t, k) => (k in t ? t[k] : String(k)) }));
new Function('module', 'exports', 'require', js)(mod, mod.exports, load);

/** Ağaçtaki her öğe ve doğrudan metni */
function walk(node, out = []) {
  if (Array.isArray(node)) node.forEach((n) => walk(n, out));
  else if (node && typeof node === 'object') {
    const kids = [node.props?.children].flat(Infinity);
    out.push({
      props: node.props ?? {},
      className: node.props?.className ?? '',
      text: kids
        .filter((k) => typeof k === 'string' || typeof k === 'number')
        .join('')
        .trim(),
    });
    walk(kids, out);
  }
  return out;
}
const nodes = walk(mod.exports.NotFoundView({}));
const faint = nodes.filter((n) => /(^|\s)text-[a-z-]+\/\d+(\s|$)/.test(n.className));

describe('404 görünümü: süs kodu', () => {
  test('NFD-01 soluk renkli öğede gerçek metin yok', () => {
    assert.deepEqual(
      faint.filter((n) => n.text).map((n) => n.text),
      [],
    );
  });
  test('NFD-02 süs korunur: "404" CSS içeriği olarak çizilir ve ekran okuyucudan gizlidir', () => {
    assert.equal(faint.length, 1);
    const [code] = faint;
    assert.equal(code.props['data-code'], '404');
    assert.match(code.className, /(^|\s)before:content-\[attr\(data-code\)\](\s|$)/);
    assert.equal(code.props['aria-hidden'], true);
  });
  test('NFD-03 bilgi süse bağlı değil: başlık ve açıklama gerçek metin', () => {
    const texts = nodes.map((n) => n.text);
    assert.ok(texts.includes('Aradığınız sayfa bulunamadı.'));
    assert.ok(texts.some((t) => t.startsWith('Sayfa taşınmış')));
  });
  test('NFD-04 ilan cümlesi yalnız ilan adresinde: genel görünümde ilan geçmez, ilan 404’ü kendi metnini verir', () => {
    assert.ok(!nodes.some((n) => /gayrimenkul|ilan yayından/i.test(n.text)), 'genel 404 ilandan söz etmez');
    const app = new URL('../../src/app/', import.meta.url);
    const users = readdirSync(app, { recursive: true }).filter((f) => /not-found\.tsx$/.test(f) && readFileSync(new URL(f, app), 'utf8').includes('Aradığınız gayrimenkul bulunamadı.'));
    assert.deepEqual(users, ['t/[tenant]/ilan/[slug]/not-found.tsx']);
  });
});
