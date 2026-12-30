/**
 * Elle daraltılmış tip dosyasını (src/types/supabase.ts) şemadan üretilen tiplerle karşılaştırır. Saf: veritabanına bağlanmaz.
 *
 * Fark sayılır:
 *   - dosyada olup şemada olmayan tablo, sütun, fonksiyon, parametre ya da enum değeri (ve tersi)
 *   - temel türü farklı olan sütun, parametre ya da dönüş
 *   - şemada boş olabilen sütunun dosyada boş olamaz yazılması; zorunlu olanın isteğe bağlı yazılması
 * Fark sayılmaz (dosya bilerek daha dar ya da daha açıktır):
 *   - parametre ve dönüşte "| null": veritabanı kataloğu bunu bildirmez
 *   - enum sütununun string, numeric parametrenin string yazılması; bilinmeyen dönüş
 *   - yazmaya kapalı tablo (Insert/Update: Record<string, never>)
 * Bilerek dışarıda kalanlar `disarida` listesindedir; şemada artık olmayan ya da dosyaya eklenmiş ad listede kalırsa o da farktır.
 */
import ts from 'typescript';

const duz = (t) => t.replace(/'/g, '"').replace(/\s+/g, ' ');

/** Tür düğümü → { secenek: Set<string>, bos: boolean } */
function tur(node, sf) {
  const parts = ts.isUnionTypeNode(node) ? [...node.types] : [node];
  const text = parts.map((p) => duz(p.getText(sf)));
  return { secenek: new Set(text.filter((t) => t !== 'null' && t !== 'undefined')), bos: text.includes('null') };
}
const uyeler = (node) => new Map(node.members.map((m) => [m.name.text, m]));
const alanlar = (node, sf) =>
  node && ts.isTypeLiteralNode(node) ? new Map(node.members.map((m) => [m.name.text, { ...tur(m.type, sf), istege: Boolean(m.questionToken) }])) : null;

export function coz(text) {
  const sf = ts.createSourceFile('t.ts', text, ts.ScriptTarget.Latest, true);
  const db = sf.statements.find((s) => ts.isTypeAliasDeclaration(s) && s.name.text === 'Database');
  const pub = uyeler(uyeler(db.type).get('public').type);
  const bolum = (ad) => uyeler(pub.get(ad).type);
  const tables = new Map();
  for (const [ad, m] of bolum('Tables')) {
    const t = uyeler(m.type);
    tables.set(ad, { Row: alanlar(t.get('Row').type, sf), Insert: alanlar(t.get('Insert').type, sf), Update: alanlar(t.get('Update').type, sf) });
  }
  const functions = new Map();
  for (const [ad, m] of bolum('Functions')) {
    const f = uyeler(m.type);
    const ret = f.get('Returns').type;
    const dizi = ts.isArrayTypeNode(ret);
    const ic = dizi ? ret.elementType : ret;
    functions.set(ad, { args: alanlar(f.get('Args').type, sf) ?? new Map(), dizi, satir: alanlar(ic, sf), deger: tur(ret, sf) });
  }
  const enums = new Map([...bolum('Enums')].map(([ad, m]) => [ad, tur(m.type, sf).secenek]));
  return { tables, functions, enums };
}

const esit = (a, b) => a.size === b.size && [...a].every((x) => b.has(x));
const enumMu = (s) => s.size === 1 && /\["Enums"\]/.test([...s][0]);
function turUyar(dosya, sema, parametre = false) {
  if (esit(dosya, sema) || dosya.has('unknown') || sema.has('unknown')) return true;
  if (enumMu(sema) && esit(dosya, new Set(['string']))) return true;
  return parametre && sema.has('number') && [...dosya].every((t) => t === 'string' || t === 'number');
}
const yaz = (t) => [...t.secenek, ...(t.bos ? ['null'] : [])].join(' | ');

export function farklar(dosyaMetni, semaMetni, disarida) {
  const d = coz(dosyaMetni);
  const s = coz(semaMetni);
  const out = [];
  const kullanilan = new Set();
  const kapali = (tip, ad) => {
    if (!(disarida[tip] ?? []).includes(ad)) return false;
    kullanilan.add(`${tip}:${ad}`);
    return true;
  };
  /** İki ad kümesi: yalnız birinde olanlar; ortak adlar döner */
  const ortak = (a, b, ne, tip) => {
    for (const ad of a.keys()) if (!b.has(ad)) out.push(`${ne(ad)}: şemada yok`);
    for (const ad of b.keys()) if (!a.has(ad) && !kapali(tip, ne(ad).split(' ').pop())) out.push(`${ne(ad)}: tip dosyasında yok`);
    return [...a.keys()].filter((ad) => b.has(ad));
  };

  for (const ad of ortak(d.tables, s.tables, (x) => `tablo ${x}`, 'tablolar')) {
    const [dt, st] = [d.tables.get(ad), s.tables.get(ad)];
    for (const c of ortak(dt.Row, st.Row, (x) => `sütun ${ad}.${x}`, 'sutunlar')) {
      const [a, b] = [dt.Row.get(c), st.Row.get(c)];
      if (!turUyar(a.secenek, b.secenek) || (b.bos && !a.bos)) out.push(`sütun ${ad}.${c}: dosyada ${yaz(a)}, şemada ${yaz(b)}`);
    }
    for (const kip of ['Insert', 'Update']) {
      if (!dt[kip]) continue;
      for (const [c, a] of dt[kip]) {
        const b = st[kip].get(c);
        if (!b) out.push(`${kip} ${ad}.${c}: şemada yok`);
        else if (!turUyar(a.secenek, b.secenek) || (a.bos && !b.bos)) out.push(`${kip} ${ad}.${c}: dosyada ${yaz(a)}, şemada ${yaz(b)}`);
      }
      for (const [c, b] of st[kip]) {
        if (b.istege || (dt[kip].has(c) && !dt[kip].get(c).istege)) continue;
        if (!kapali('tetikleyiciDoldurur', `${ad}.${c}`)) out.push(`${kip} ${ad}.${c}: şemada zorunlu, dosyada değil`);
      }
    }
  }

  for (const ad of ortak(d.functions, s.functions, (x) => `fonksiyon ${x}`, 'fonksiyonlar')) {
    const [df, sf] = [d.functions.get(ad), s.functions.get(ad)];
    for (const c of ortak(df.args, sf.args, (x) => `parametre ${ad}.${x}`, 'parametreler')) {
      const [a, b] = [df.args.get(c), sf.args.get(c)];
      if (!turUyar(a.secenek, b.secenek, true)) out.push(`parametre ${ad}.${c}: dosyada ${yaz(a)}, şemada ${yaz(b)}`);
      if (a.istege && !b.istege) out.push(`parametre ${ad}.${c}: şemada zorunlu, dosyada değil`);
    }
    if (df.satir && sf.satir) {
      if (df.dizi !== sf.dizi) out.push(`dönüş ${ad}: dizi / tek değer farkı`);
      for (const c of ortak(df.satir, sf.satir, (x) => `dönüş ${ad}.${x}`, 'donusler')) {
        const [a, b] = [df.satir.get(c), sf.satir.get(c)];
        if (!turUyar(a.secenek, b.secenek)) out.push(`dönüş ${ad}.${c}: dosyada ${yaz(a)}, şemada ${yaz(b)}`);
      }
    } else if (!turUyar(df.deger.secenek, sf.deger.secenek)) out.push(`dönüş ${ad}: dosyada ${yaz(df.deger)}, şemada ${yaz(sf.deger)}`);
  }

  for (const ad of ortak(d.enums, s.enums, (x) => `enum ${x}`, 'enumlar')) {
    if (!esit(d.enums.get(ad), s.enums.get(ad))) out.push(`enum ${ad}: dosyada ${[...d.enums.get(ad)].join(', ')}; şemada ${[...s.enums.get(ad)].join(', ')}`);
  }
  for (const [tip, adlar] of Object.entries(disarida)) for (const ad of adlar) if (!kullanilan.has(`${tip}:${ad}`)) out.push(`dışarıda listesi ${tip} › ${ad}: artık gereksiz`);
  return out;
}
