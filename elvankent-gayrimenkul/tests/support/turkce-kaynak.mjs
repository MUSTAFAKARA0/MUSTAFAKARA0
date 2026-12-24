/**
 * Kaynak metni denetleyen testler için: dosyadaki sözlük çağrıları Türkçe metinle yazılmış gibi okunur.
 *   aria-label={t('kapat')} → aria-label="Kapat" · >{t('kapat')}< → >Kapat< · t('kapat') → 'Kapat'
 * Böylece metin sözlüğe taşınınca testin beklediği Türkçe metin ve yeri AYNEN denetlenmeye devam eder. Sözlükte olmayan anahtar hatadır.
 */
import { readFileSync } from 'node:fs';

const KOK = new URL('../../', import.meta.url);

export async function turkceKaynak(yol) {
  let kaynak = readFileSync(new URL(yol, KOK), 'utf8');
  const moduller = {};
  for (const [, ad, dosya] of kaynak.matchAll(/import \{ (\w+) \} from ['"][@#]\/?(?:i18n\/)?tr\/([\w/-]+)['"];/g)) moduller[ad] = (await import(`@/i18n/tr/${dosya}`))[ad];
  // Çevirici değişkeni → modül(ler): const t = useT(M) · [t, u] = [useT(M), useT(N)] · t: T<typeof M.tr>
  const adlar = Object.create(null); // yalın nesne: `x.toString("…")` çevirici sayılmasın
  const ekle = (degisken, modul) => moduller[modul] && (adlar[degisken] ??= new Set()).add(modul);
  for (const [, d, m] of kaynak.matchAll(/(?:const )(\w+) = (?:await )?(?:useT|getT|panelT|cevir)\((\w+)\)/g)) ekle(d, m);
  for (const [, d, m] of kaynak.matchAll(/(\w+): T<typeof (\w+)\.tr>/g)) ekle(d, m);
  for (const [, sol, sag] of kaynak.matchAll(/const \[([\w, ]+)\] = \[((?:(?:useT|getT|cevir)\(\w+\)(?:, )?)+)\]/g)) {
    const m = [...sag.matchAll(/\((\w+)\)/g)].map((x) => x[1]);
    sol.split(', ').forEach((d, i) => ekle(d, m[i]));
  }
  const metin = (degisken, anahtar) => {
    const v = [...(adlar[degisken] ?? [])].map((m) => moduller[m].tr[anahtar]).find((x) => x !== undefined);
    if (adlar[degisken] && v === undefined) throw new Error(`${yol}: ${degisken}('${anahtar}') sözlükte yok`);
    return typeof v === 'string' ? v : undefined;
  };
  // Doğrudan okunan metin: cevir(M)('anahtar') · M.tr.anahtar
  kaynak = kaynak.replace(/\b(?:cevir\((\w+)\)\('([\w.-]+)'\)|([A-Z]\w+)\.tr\.(\w+))/g, (tam, m1, k1, m2, k2) => {
    const m = moduller[m1 ?? m2];
    if (!m) return tam;
    const v = m.tr[k1 ?? k2];
    if (v === undefined) throw new Error(`${yol}: ${tam} sözlükte yok`);
    return typeof v === 'string' ? `'${v}'` : tam;
  });
  const degistir = (re, yaz) => {
    kaynak = kaynak.replace(re, (tam, d, k) => {
      const v = metin(d, k);
      return v === undefined ? tam : yaz(v);
    });
  };
  degistir(/=\{(\w+)\(['"]([\w.-]+)['"]\)\}/g, (v) => `="${v}"`);
  degistir(/(?<!\$)\{(\w+)\(['"]([\w.-]+)['"]\)\}/g, (v) => v);
  degistir(/\b(\w+)\(['"]([\w.-]+)['"]\)/g, (v) => `'${v}'`);
  return kaynak;
}
