// Adsız düğme ve bağlantı kalmasın: yalnız simge içeren düğme / bağlantı ekran okuyucuda "düğme" diye okunur.
// Bütün src/**/*.tsx dosyaları ayrıştırılır; ziyaret edilmesi zor ekranlar da denetlenir. Çalışan sayfadaki denetim:
// tests/e2e/a11y-axe.spec.ts ve tests/e2e/ekran-okuyucu.spec.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const KOK = fileURLToPath(new URL('../../', import.meta.url));
const TIKLANAN = /^(button|a|Link|NextLink|IntentLink|Button|ActionButton|DialogTrigger|PopoverTrigger|DropdownMenuTrigger)$/;
const AD_VEREN = /^(aria-label|aria-labelledby|title|alt|label|dangerouslySetInnerHTML)$/;

const etiket = (n) => (ts.isJsxElement(n) ? n.openingElement : n);
const ozellikler = (n) => etiket(n).attributes.properties;
const metinliOzellik = (n) =>
  ozellikler(n).some((p) => ts.isJsxAttribute(p) && AD_VEREN.test(p.name.getText()) && !(p.initializer && ts.isStringLiteral(p.initializer) && !p.initializer.text.trim()));

/** Öğenin içinde okunacak bir ad olabilir mi: yazı, değişken ya da adlı alt öğe (koşullu dallara da bakılır) */
function adVar(n) {
  if (ts.isJsxText(n)) return n.text.trim() !== '';
  if (ts.isJsxExpression(n)) return n.expression ? ifadeAdli(n.expression) : false;
  if (ts.isJsxFragment(n)) return n.children.some(adVar);
  if (ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) {
    const gizli = ozellikler(n).some((p) => ts.isJsxAttribute(p) && p.name.getText() === 'aria-hidden' && !/false/.test(p.initializer?.getText() ?? ''));
    if (gizli) return false;
    return metinliOzellik(n) || (ts.isJsxElement(n) && n.children.some(adVar));
  }
  return false;
}
function ifadeAdli(e) {
  if (ts.isParenthesizedExpression(e)) return ifadeAdli(e.expression);
  if (ts.isConditionalExpression(e)) return ifadeAdli(e.whenTrue) && ifadeAdli(e.whenFalse);
  if (ts.isBinaryExpression(e) && e.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) return false;
  if (ts.isJsxElement(e) || ts.isJsxSelfClosingElement(e) || ts.isJsxFragment(e)) return adVar(e);
  if (ts.isStringLiteral(e)) return e.text.trim() !== '';
  return e.kind !== ts.SyntaxKind.NullKeyword;
}

/** Adsız düğme / bağlantıların satırları */
function adsizlar(kaynak, dosya = 'x.tsx') {
  const sf = ts.createSourceFile(dosya, kaynak, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const bulunan = [];
  const gez = (n, ustAdli) => {
    let adli = ustAdli;
    if ((ts.isJsxElement(n) || ts.isJsxSelfClosingElement(n)) && TIKLANAN.test(etiket(n).tagName.getText())) {
      const oz = ozellikler(n);
      const ad = (a) => oz.find((p) => ts.isJsxAttribute(p) && p.name.getText() === a);
      // Yayılan özellikler (sarmalayıcı bileşen) adı çağırandan alır; ekran okuyucudan gizlenen ayrıca denetlenmez
      const disarida = oz.some(ts.isJsxSpreadAttribute) || ad('aria-hidden') || ad('children');
      // Adını <label htmlFor> ile alan düğme (role="switch" gibi)
      const id = ad('id')?.initializer?.getText();
      const kendisi = metinliOzellik(n) || Boolean(id && kaynak.includes(`htmlFor=${id}`));
      const icerik = ts.isJsxElement(n) && n.children.some(adVar);
      // asChild: ad içteki düğmeden ya da dıştaki sarmalayıcıdan gelir; içteki öğe ayrıca denetlenir
      if (ad('asChild')) adli = adli || kendisi;
      else if (!ustAdli && !disarida && !kendisi && !icerik) bulunan.push(sf.getLineAndCharacterOfPosition(n.getStart()).line + 1);
      else adli = false;
    } else if (ts.isJsxElement(n)) adli = false;
    ts.forEachChild(n, (c) => gez(c, adli));
  };
  gez(sf, false);
  return bulunan;
}

test('denetim adsız düğmeyi yakalar, adlı olanı geçirir', () => {
  const say = (jsx) => adsizlar(`const X = () => <>${jsx}</>;`).length;
  for (const kotu of ['<button><X /></button>', '<Link href="/a"><Icon aria-hidden /></Link>', '<Button aria-label=""><X /></Button>', '<button>{acik && <span>Aç</span>}</button>', '<button><span aria-hidden>×</span></button>', '<Button asChild><a href="/a"><X /></a></Button>', '<button>{acik ? <X /> : <Y />}</button>']) {
    assert.equal(say(kotu), 1, kotu);
  }
  for (const iyi of ['<button aria-label="Kapat"><X /></button>', '<button><X /> Kapat</button>', '<button>{ad}</button>', '<Button asChild aria-label="Aç"><a href="/a"><X /></a></Button>', '<button><X /><span className="sr-only">Kapat</span></button>', '<Link href="/a"><img alt="Logo" /></Link>', '<button {...props} />', '<><label htmlFor={x}>Ad</label><button id={x}><i /></button></>', "<button>{acik ? 'Kapat' : 'Aç'}</button>"]) {
    assert.equal(say(iyi), 0, iyi);
  }
});

test('kaynak kodda adsız düğme ya da bağlantı yok', () => {
  const dosyalar = readdirSync(path.join(KOK, 'src'), { recursive: true }).map(String).filter((f) => f.endsWith('.tsx'));
  assert.ok(dosyalar.length > 200);
  const bulunan = dosyalar.flatMap((f) => adsizlar(readFileSync(path.join(KOK, 'src', f), 'utf8'), f).map((satir) => `src/${f}:${satir}`));
  assert.deepEqual(bulunan, [], `Adsız düğme / bağlantı (aria-label ya da görünür yazı ekleyin):\n  ${bulunan.join('\n  ')}`);
});
