#!/usr/bin/env node
/**
 * Tek ofisi, dosyalarını ve başka yerde kullanılmayan hesaplarını siler. Kılavuz: docs/operations/ofis-teslim-silme.md
 *
 * Varsayılan KURU ÇALIŞMADIR: sayar, engelleri yazar, hiçbir şeyi değiştirmez.
 *   npm run ofis:sil -- --kisa-ad=<kısa ad> --kimlik=<ofis kimliği> [--paket=<teslim klasörü>]
 *
 * Gerçek silme (geri dönüşü yalnız yedektir):
 *   npm run ofis:sil -- --kisa-ad=… --kimlik=… --paket=… --yedek-no=… --yedek-tarihi=<ISO 8601> --gercekten-sil
 *
 * Kayıtlar ve hesaplar tek işlemde silinir. Aynı işlem, öteki ofislerin bütün satırlarının özetini silmeden önce ve sonra
 * karşılaştırır; tek satır değişmişse her şey geri alınır. Ofisin ödeme kaydı varsa yalnız saklanan ödeme bilgisi aynı işlemde
 * yeniden yazılır (ofis-ortak.mjs › saklananTanimi); süresi dolunca `npm run ofis:saklanan` siler. Geçerli türü "ücretsiz"
 * olan elle uzatma ödeme sayılmaz. Tutarı yazılmamış ve türü seçilmemiş satır (eski uzatma) varsa ne olacağı --tutarsiz-odeme=<sakla|sil> ile seçilir;
 * seçilmeden silinmez. Dosyalar bundan sonra paketteki listeden silinir. Yarıda kalırsa aynı komut kaldığı yerden sürer.
 * Yerel olmayan hedefte ayrıca --canli-onay=<ana makine> gerekir.
 *
 * Ortam: DB_URL, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. `psql` kurulu olmalı.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { ad, ayniKurulum, bayraklar, calistir, DIGER_DENETIMI, digerKosulu, digerOzetSql, DOSYA_KUYRUGU, dosyaOzeti, dosyaSql, Dur, gizle, hedefReddi, hesapBaglari, kapsamiDogrula, katalogOku, metin, OKUMA_BASI, ofisKosulu, ofisOku, OTURUM, ozetSql, paketDogrula, saklananTanimi, silmeIzni, sorgu, teslimKarari, TUTARSIZ_SECIMLERI, tutarsizKosulu, uuidDizisi, uzatmaKosulu, yedekReddi } from './ofis-ortak.mjs';

/** Hesabı bu ofise bağlayan sütunlar; yalnız bu hesaplar silinmeye adaydır */
const HESAP_BAGI = [['organization_members', 'user_id'], ['organization_invitations', 'user_id'], ['organization_member_invites', 'accepted_user_id']];
const maske = (e) => (e ? e.replace(/^(.{1,2})[^@]*/, '$1***') : 'e-postasız');
const sutunVar = (kapsam, t, s) => kapsam.kapsam.some((x) => x.ad === t && x.sutunlar.some((c) => c.ad === s));
const tekJson = async (sql) => (await sorgu(`${OKUMA_BASI}\n${sql}\nrollback;\n`)).map((x) => JSON.parse(x));

/**
 * Ofise bağlı hesaplar ve kalma nedenleri. Başka ofise üyelik ve platform yöneticiliği dışında, başka bir ofisin kaydında izi olan
 * hesap da kalır: silinseydi o kaydın "oluşturan" alanı boşalır, öteki ofisin verisi değişirdi.
 */
function hesapSql(katalog, kapsam, kimlik) {
  const bag = HESAP_BAGI.filter(([t, s]) => sutunVar(kapsam, t, s)).map(([t, s]) => `select t.${ad(s)} as id from public.${ad(t)} t where t.organization_id = ${metin(kimlik)} and t.${ad(s)} is not null`);
  const izler = hesapBaglari(katalog)
    .filter((b) => !(b.tablo === 'organization_members' && b.sutunlar[0] === 'user_id')) // üyelik aşağıda ayrıca sorulur
    .map((b) => {
      const t = kapsam.kapsam.find((x) => x.ad === b.tablo);
      return `exists (select 1 from public.${ad(b.tablo)} t where t.${ad(b.sutunlar[0])} = u.id${t ? ` and ${digerKosulu(kapsam, t, kimlik)}` : ''})`;
    });
  const kabul = HESAP_BAGI.slice(1).filter(([t, s]) => sutunVar(kapsam, t, s)).map(([t, s]) => `exists (select 1 from public.${ad(t)} t where t.${ad(s)} = u.id and t.organization_id = ${metin(kimlik)} and t.status = 'accepted')`);
  return `select u.id, u.email::text as eposta, case
      when exists (select 1 from public.organization_members m where m.user_id = u.id and m.organization_id = ${metin(kimlik)}) then null
      when ${kabul.join(' or ') || 'false'} then 'eski üye' else 'davetli, üye olmamış' end as bag, case
      when exists (select 1 from public.profiles p where p.id = u.id and p.is_super_admin) then 'platform yöneticisi'
      when exists (select 1 from public.organization_members m where m.user_id = u.id and m.organization_id <> ${metin(kimlik)}) then 'başka ofise üye'
      when ${izler.join('\n        or ')} then 'başka ofisin kaydında izi var' end as kalma
    from auth.users u where u.id in (${bag.join(' union ')})`;
}

/** Ofisten çıkarılmış ve ofise hiçbir bağı kalmamış hesaplar (işlem kaydından bulunur): silinmez, elle bakılması için yazılır */
const eskiUyeSql = (kapsam, kimlik) =>
  `select distinct u.id, u.email::text as eposta, case
      when exists (select 1 from public.profiles p where p.id = u.id and p.is_super_admin) then 'eski üye, platform yöneticisi'
      when exists (select 1 from public.organization_members m where m.user_id = u.id) then 'eski üye, bugün başka ofise üye'
      else 'eski üye, ofise bağı kalmamış: elle bakın' end as kalma from public.audit_logs a join auth.users u on u.id::text = a.target_id
    where a.organization_id = ${metin(kimlik)} and a.action = 'member.removed' and ${HESAP_BAGI.filter(([t, s]) => sutunVar(kapsam, t, s)).map(([t, s]) => `not exists (select 1 from public.${ad(t)} t where t.${ad(s)} = u.id and t.organization_id = ${metin(kimlik)})`).join(' and ')}`;

async function durumOku(katalog, kapsam, kimlik, tutarsiz) {
  const engel = [];
  // Sağlayıcı bağı dururken hep durulur: kayıtlı iptal olayı hangi sağlayıcı aboneliğine ait olduğunu taşımaz, "iptal edildi" sayılamaz.
  // Yanlış geçilseydi ofis silinir, sağlayıcı çekmeye sürer, sonraki ödeme eşleşecek abonelik bulamazdı.
  if (sutunVar(kapsam, 'subscriptions', 'provider_subscription_ref')) engel.push(`select 'ödeme sağlayıcısında aboneliği var' as neden from public.subscriptions t where t.organization_id = ${metin(kimlik)} and t.provider_subscription_ref is not null`);
  const saklanan = saklananTanimi(kapsam, kimlik, { tutarsiz });
  const hepsi = saklananTanimi(kapsam, kimlik).find((x) => x.tablo === 'subscription_payment_events'); // seçimden önce: tutarsızlar dâhil
  const uzatma = (tur) => (hepsi ? `(select count(*) from public.subscription_payment_events t where t.organization_id = ${metin(kimlik)} and ${uzatmaKosulu(kapsam, tur)})` : '0');
  const capraz = kapsam.kapsam.filter((t) => t.ad !== DOSYA_KUYRUGU).map((t) => `select ${metin(t.ad)} as tablo where exists (select 1 from public.${ad(t.ad)} t where ${digerKosulu(kapsam, t, kimlik)} and position(${metin(`organizations/${kimlik}/`)} in t::text) > 0)`);
  const [d] = await tekJson(`select json_build_object(
    'ozetler', (select json_object_agg(tablo, json_build_object('n', n, 'h', h)) from (${kapsam.kapsam.map((t) => `select ${metin(t.ad)} as tablo, ${ozetSql(`public.${ad(t.ad)}`, ofisKosulu(kapsam, t.ad, 't', kimlik))}`).join('\n union all ')}) x),
    'hesaplar', (select coalesce(json_agg(x order by x.id), '[]') from (${hesapSql(katalog, kapsam, kimlik)}) x),
    'eskiUyeler', (select coalesce(json_agg(x order by x.id), '[]') from (${eskiUyeSql(kapsam, kimlik)}) x),
    'dosyalar', (select coalesce(json_agg(x.j::json), '[]') from (${dosyaSql(kapsam, kimlik)}) x (j)),
    'saklanan', json_build_object(${saklanan.map((x) => `${metin(x.tablo)}, (select count(*) from public.${ad(x.tablo)} t where ${x.kosul})`).join(', ')}),
    'tutarsiz', ${hepsi ? `(select count(*) from public.subscription_payment_events t where ${hepsi.kosul} and ${tutarsizKosulu(kapsam)})` : '0'},
    'ucretsiz', ${uzatma('free')},
    'havale', ${uzatma('bank_transfer')},
    'muhasebe', (select coalesce(json_agg(distinct x.neden), '[]') from (${engel.join(' union all ') || "select null::text as neden where false"}) x),
    'capraz', (select coalesce(json_agg(x.tablo), '[]') from (${capraz.join('\n union all ')}) x),
    'alanlar', ${sutunVar(kapsam, 'organization_domains', 'hostname') ? `(select coalesce(json_agg(t.hostname), '[]') from public.organization_domains t where t.organization_id = ${metin(kimlik)})` : `'[]'::json`})::jsonb::text;`); // jsonb: sonuç tek satır olur (json_agg satır sonu koyar)
  return d;
}

/** Bugünkü veri paketteki listeyle aynı mı: teslimden sonra eklenen ya da değişen kayıt silinmesin */
function paketFarki(icerik, durum, kapsam) {
  const fark = [];
  const pakette = new Map(icerik.tablolar.map((t) => [t.ad, t]));
  for (const t of kapsam.kapsam) {
    const p = pakette.get(t.ad);
    const b = durum.ozetler[t.ad];
    if (!p) fark.push(`${t.ad}: pakette yok`);
    else if (p.teslim !== teslimKarari(t).dahil) fark.push(`${t.ad}: teslim kuralı değişmiş`);
    else if (p.teslim && p.satir !== b.n) fark.push(`${t.ad}: pakette ${p.satir}, bugün ${b.n} kayıt`);
    else if (p.teslim && p.ozet !== b.h) fark.push(`${t.ad}: sayı aynı ama içerik değişmiş`);
  }
  // eTag ve sürüm depoda varsa karşılaştırılır: aynı boyda değişen dosya da fark sayılır
  const anahtar = (ortak) => (d) => JSON.stringify([ortak ?? d.ortak, d.kova, d.yol, d.boyut, d.etiket ?? null, d.surum ?? null]);
  const [eski, yeni] = [new Set([...icerik.depo_dosyalari.map(anahtar(false)), ...icerik.ortak_dosyalar.map(anahtar(true))]), new Set(durum.dosyalar.map(anahtar()))];
  const degisen = [...eski].filter((x) => !yeni.has(x)).length + [...yeni].filter((x) => !eski.has(x)).length;
  if (degisen) fark.push(`dosyalar: ${degisen} fark (pakette ${eski.size}, bugün ${yeni.size})`);
  return fark;
}

/** Tek işlem: koşullar yeniden denetlenir, silinir, öteki ofislerin özeti karşılaştırılır, sonra kesinleşir */
function silmeSql({ katalog, kapsam, kimlik, kisaAd, icerik, silinecek, saklanan }) {
  const K = `${metin(kimlik)}::uuid`;
  const digerleri = digerOzetSql({ katalog, kapsam, kimlik, silinecek });
  const beklenen = icerik.tablolar.filter((t) => t.teslim).map((t) => `(${metin(t.ad)}, ${Number(t.satir)}::bigint, ${metin(t.ozet)})`);
  const bugun = kapsam.kapsam.filter((t) => teslimKarari(t).dahil).map((t) => `select ${metin(t.ad)}, ${ozetSql(`public.${ad(t.ad)}`, ofisKosulu(kapsam, t.ad, 't', kimlik))}`);
  const saklananAdlari = new Set(saklanan.map((x) => x.tablo));
  const gidecek = kapsam.kapsam.filter((t) => t.tur !== 'dolayli' && t.ad !== DOSYA_KUYRUGU && !saklananAdlari.has(t.ad));
  const kalan = gidecek.map((t) => `select ${metin(t.ad)} as tablo where exists (select 1 from public.${ad(t.ad)} t where ${ofisKosulu(kapsam, t.ad, 't', kimlik)})`);
  const sutunlar = (x) => [...x.kalanlar, ...x.sabitler.map(([c]) => c)];
  const sakla = saklanan.map((x) => `create temp table ${ad(`sakla_${x.tablo}`)} on commit drop as select ${[...x.kalanlar.map((c) => `t.${ad(c)}`), ...x.sabitler.map(([c, ifade]) => `(${ifade}) as ${ad(c)}`)].join(', ')} from public.${ad(x.tablo)} t where ${x.kosul};`);
  // Ofis satırı yeniden yazılınca tetikleyicilerin kurduğu varsayılanlar (aşama, site ayarı, işlem kaydı) hemen silinir; işlem kaydı en sonda
  const sirali = [...gidecek].sort((a, b) => Number(a.ad === 'audit_logs') - Number(b.ad === 'audit_logs'));
  const geriYaz = saklanan.length
    ? [
        ...saklanan.map((x) => `insert into public.${ad(x.tablo)} (${sutunlar(x).map(ad).join(', ')}) select ${sutunlar(x).map(ad).join(', ')} from pg_temp.${ad(`sakla_${x.tablo}`)};`),
        ...sirali.map((t) => `delete from public.${ad(t.ad)} t where ${ofisKosulu(kapsam, t.ad, 't', kimlik)};`),
      ]
    : [];
  const saklananDenetimi = saklanan.map((x) => {
    const s = sutunlar(x).map(ad).join(', ');
    const gercek = `select ${s} from public.${ad(x.tablo)} t where t.${ad(kapsam.kapsam.find((k) => k.ad === x.tablo).sutun)} = ${K}`;
    const beklenen = `select ${s} from pg_temp.${ad(`sakla_${x.tablo}`)}`;
    return `if exists ((${gercek} except all ${beklenen}) union all (${beklenen} except all ${gercek})) then raise exception 'saklanan ödeme bilgisi beklenen değil: ${x.tablo}'; end if;`;
  });
  return `begin isolation level repeatable read;
${OTURUM}
${silmeIzni(kimlik)}
do $$ begin
  perform 1 from public.organizations where id = ${K} and slug = ${metin(kisaAd)} and not is_default and status = 'cancelled' for update;
  if not found then raise exception 'ofis bulunamadı ya da silinemez durumda'; end if;
end $$;
create temp table ofis_ozet (asama text, tablo text, n bigint, h text) on commit drop;
insert into pg_temp.ofis_ozet select 'beklenen', * from (values ${beklenen.join(', ')}) v;
insert into pg_temp.ofis_ozet select 'bugun', * from (${bugun.join('\n union all ')}) v;
insert into pg_temp.ofis_ozet select 'once', * from (${digerleri}) v;
do $$ declare v text; begin
  select string_agg(coalesce(a.tablo, b.tablo), ', ') into v from (select * from pg_temp.ofis_ozet where asama = 'beklenen') a
    full join (select * from pg_temp.ofis_ozet where asama = 'bugun') b on b.tablo = a.tablo where (a.n, a.h) is distinct from (b.n, b.h);
  if v is not null then raise exception 'veri teslimden sonra değişmiş: %', v; end if;
  if (select coalesce(array_agg(h.id order by h.id), '{}') from (${hesapSql(katalog, kapsam, kimlik)}) h where h.kalma is null)
     is distinct from (select coalesce(array_agg(x order by x), '{}') from unnest(${uuidDizisi(silinecek)}) x) then
    raise exception 'silinecek hesapların listesi değişti';
  end if;
end $$;
${sakla.join('\n')}
delete from public.organizations where id = ${K};
delete from auth.users where id = any (${uuidDizisi(silinecek)});
${geriYaz.join('\n')}
set constraints all immediate;
insert into pg_temp.ofis_ozet select 'sonra', * from (${digerleri}) v;
do $$ declare v text; begin
  ${DIGER_DENETIMI}
  select string_agg(x.tablo, ', ') into v from (${kalan.join(' union all ')}) x;
  if v is not null then raise exception 'silinmeyen kayıt kaldı: %', v; end if;
  ${saklananDenetimi.join('\n  ')}
  if exists (select 1 from auth.users where id = any (${uuidDizisi(silinecek)})) then raise exception 'silinmeyen hesap kaldı'; end if;
end $$;
commit;
\\echo ##tamam
`;
}

/** Listedeki dosyaları siler; geriye ne kaldığını veritabanından okur. Yinelenmesi zararsızdır. */
async function dosyalariSil(db, kapsam, kimlik, liste) {
  const onEk = `organizations/${kimlik}/`;
  const eski = liste.filter((d) => !d.yol.startsWith(onEk));
  if (eski.some((d) => d.kova !== 'property-images')) throw new Dur('listede ofis klasörü dışında dosya var; dosya silinmedi');
  // Eski kovadaki dosyayı bu arada başka bir kayıt kullanmaya başladıysa dokunulmaz
  const kullanilan = new Set(eski.length && sutunVar(kapsam, 'media_assets', 'legacy_path') ? await tekJson(`select to_json(m.legacy_path)::text from public.media_assets m where m.legacy_path = any (array[${eski.map((d) => metin(d.yol)).join(', ')}]);`) : []);
  const silinecek = liste.filter((d) => d.yol.startsWith(onEk) || !kullanilan.has(d.yol));
  let hata = null;
  for (const kova of new Set(silinecek.map((d) => d.kova))) {
    const yollar = silinecek.filter((d) => d.kova === kova).map((d) => d.yol);
    for (let i = 0; i < yollar.length && !hata; i += 100) {
      const { error } = await db.storage.from(kova).remove(yollar.slice(i, i + 100));
      if (error) hata = error.message;
    }
  }
  const kalan = (await tekJson(`select json_build_object('kova', o.bucket_id, 'yol', o.name)::text from storage.objects o where starts_with(o.name, ${metin(onEk)})${eski.length ? ` or (o.bucket_id = 'property-images' and o.name = any (array[${eski.map((d) => metin(d.yol)).join(', ')}]))` : ''};`)).filter((d) => !kullanilan.has(d.yol));
  if (kapsam.kapsam.some((t) => t.ad === DOSYA_KUYRUGU))
    await sorgu(`begin; ${OTURUM} delete from public.${ad(DOSYA_KUYRUGU)} q where q.org_id = ${metin(kimlik)} and not exists (select 1 from storage.objects o where o.bucket_id = q.bucket and o.name = q.path); commit;`);
  const listede = new Set(liste.map((d) => `${d.kova}/${d.yol}`));
  return { hata, kalan: kalan.filter((d) => listede.has(`${d.kova}/${d.yol}`)), yabanci: kalan.filter((d) => !listede.has(`${d.kova}/${d.yol}`)) };
}

await calistir(async () => {
  const f = bayraklar(process.argv.slice(2), { 'kisa-ad': 'deger', kimlik: 'deger', paket: 'deger', 'yedek-no': 'deger', 'yedek-tarihi': 'deger', 'eksik-dosya-kabul': 'deger', 'gercekten-sil': 'anahtar', 'tutarsiz-odeme': 'deger', 'canli-onay': 'deger' });
  const secim = f['tutarsiz-odeme'];
  const secildi = secim !== undefined;
  if (secildi && !TUTARSIZ_SECIMLERI.includes(secim)) throw new Dur(`tanınmayan değer; --tutarsiz-odeme=<${TUTARSIZ_SECIMLERI.join('|')}> yazılmalı`);
  const ret = hedefReddi(process.env, f['canli-onay']);
  if (ret) throw new Dur(ret);
  const sil = f['gercekten-sil'] === true;
  const { kimlik, 'kisa-ad': kisaAd } = f;
  const kaynak = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host;
  const klasor = f.paket ? path.resolve(f.paket) : null;
  const tutanakYolu = klasor ? `${klasor}.silme-tutanagi.json` : null;
  console.info(sil ? `SİLME → ${kaynak}` : `KURU ÇALIŞMA (hiçbir şey silinmez) → ${kaynak}`);

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  await ayniKurulum(db);
  const okunan = await ofisOku({ kimlik, kisaAd, kabukOlur: Boolean(klasor) });
  const kabuk = okunan?.kabuk === true;
  const ofis = kabuk ? null : okunan;
  const katalog = await katalogOku();
  const kapsam = kapsamiDogrula(katalog);
  if (!ofis && !klasor) throw new Dur('bu kimlikte ofis yok (yarıda kalan bir silmeyi sürdürmek için --paket verin)');
  const paket = klasor ? await paketDogrula(klasor, { kimlik, kisaAd, kaynak, taze: Boolean(ofis) }) : { icerik: null, sorunlar: ['--paket=<teslim klasörü> verilmedi'] };
  const tutanakYaz = (ek) => {
    const once = existsSync(tutanakYolu) ? JSON.parse(readFileSync(tutanakYolu, 'utf8')) : {};
    writeFileSync(tutanakYolu, `${JSON.stringify({ ...once, ...ek }, null, 2)}\n`, { mode: 0o600 });
  };

  if (ofis) {
    const tutarsiz = secildi ? secim : 'sakla';
    const durum = await durumOku(katalog, kapsam, kimlik, tutarsiz);
    const silinecek = durum.hesaplar.filter((h) => !h.kalma);
    const kalacak = [...durum.hesaplar.filter((h) => h.kalma), ...durum.eskiUyeler];
    const dosyalar = durum.dosyalar.filter((d) => !d.ortak);
    // Para hareketi yoksa saklanacak bir şey de yoktur: ofis bütünüyle silinir
    const saklanan = durum.saklanan.subscription_payment_events ? saklananTanimi(kapsam, kimlik, { tutarsiz }).filter((x) => durum.saklanan[x.tablo]) : [];
    console.info(`Ofis: ${ofis.name} · ${ofis.slug} · ${kimlik} · durum: ${ofis.status}`);
    // Kalacak satır silinecek sayılmaz (aşağıda ayrıca yazılır)
    const gidecek = kapsam.kapsam.map((t) => [t.ad, durum.ozetler[t.ad].n - (saklanan.some((x) => x.tablo === t.ad) ? durum.saklanan[t.ad] : 0)]).filter(([, n]) => n);
    console.info('Silinecek kayıtlar:');
    for (const [t, n] of gidecek) console.info(`  ${t}: ${n}`);
    console.info(`  toplam ${gidecek.reduce((a, [, n]) => a + n, 0)} kayıt, ${kapsam.kapsam.length} tablo tarandı`);
    if (saklanan.length) {
      console.info('KALACAK ödeme bilgisi (saklama yükümlülüğü olabilir; süresi dolunca: npm run ofis:saklanan):');
      for (const x of saklanan) {
        console.info(`  ${x.tablo}: ${durum.saklanan[x.tablo]} satır`);
        console.info(`    kalan sütun: ${x.kalanlar.map((c) => `${c} (${x.kalan[c]})`).join(', ')}`);
        const yer = [x.sabitler.length && `yer tutucu yazılan: ${x.sabitler.map(([c]) => c).join(', ')}`, x.not].filter(Boolean).join(' · ');
        if (yer) console.info(`    ${yer}`);
        if (x.giden.length) console.info(`    silinen sütun: ${x.giden.join(', ')}`);
      }
    } else if (sutunVar(kapsam, 'subscription_payment_events', 'id')) console.info('Saklanacak ödeme kaydı yok; ofis bütünüyle silinir.');
    if (durum.ucretsiz || durum.havale) console.info(`Elle dönem uzatma: ${durum.ucretsiz} ücretsiz (ödeme sayılmaz, silinir), ${durum.havale} havaleyle ödendi (tutarı, ödeme tarihi, belge numarası, düzeltmeleri ve iadeleriyle kalır). Düzeltilmiş kayıtta son düzeltme sayılır.`);
    if (durum.tutarsiz) {
      console.info(`TUTARI YAZILMAMIŞ ${durum.tutarsiz} ödeme satırı var (tutarı boş ya da 0, türü seçilmemiş; eski elle dönem uzatmalar böyledir). Gerçek bir ödeme mi, ücretsiz uzatma mı olduğunu betik bilemez.`);
      console.info(`  seçim: ${secildi ? secim : `yapılmadı; yukarıdaki sayılar "sakla" seçilmiş gibi yazıldı`}`);
      console.info('  "sakla": satır tutarsız kalır, fatura bilgisi de onunla kalır · "sil": satır gider; başka ödeme yoksa fatura bilgisi de gider');
      console.info('  Uzatma notu her iki durumda silinir. Havalenin tutarı yalnız o nottaysa silmeden önce muhasebeye yazın.');
    }
    const kovalar = Object.entries(Object.groupBy(dosyalar, (d) => d.kova)).map(([k, l]) => `${k} ${l.length}`);
    console.info(`Silinecek dosyalar: ${dosyalar.length}${kovalar.length ? ` (${kovalar.join(', ')})` : ''}`);
    if (dosyalar.length < durum.dosyalar.length) console.info(`Ortak dosya, silinmez: ${durum.dosyalar.length - dosyalar.length}`);
    console.info(`Silinecek hesaplar: ${silinecek.length}`);
    for (const h of silinecek) console.info(`  ${maske(h.eposta)} · ${h.id}${h.bag ? ` · ${h.bag}` : ''}`);
    console.info(`Kalacak hesaplar: ${kalacak.length}`);
    for (const h of kalacak) console.info(`  ${maske(h.eposta)} · ${h.id} · ${h.kalma}`);
    if (durum.alanlar.length) console.info(`Elle kaldırılacak alan adları (Vercel): ${durum.alanlar.join(', ')}`);

    const engeller = [];
    if (ofis.is_default) engeller.push('varsayılan ofis silinemez');
    if (ofis.status !== 'cancelled') engeller.push('ofis önce konsoldan "Kapatıldı" yapılmalı');
    for (const m of durum.muhasebe) engeller.push(`${m}: önce sağlayıcıda iptal edin, iptali orada gördükten sonra aboneliğin sağlayıcı bağını kaldırtın`);
    if (durum.tutarsiz && !secildi) engeller.push(`tutarı yazılmamış ${durum.tutarsiz} ödeme satırı için seçim yapılmadı: --tutarsiz-odeme=<${TUTARSIZ_SECIMLERI.join('|')}>`);
    if (durum.capraz.length) engeller.push(`başka ofisin kaydı bu ofisin dosyasını gösteriyor: ${durum.capraz.join(', ')}`);
    engeller.push(...paket.sorunlar);
    if (paket.icerik && !paket.sorunlar.length) engeller.push(...paketFarki(paket.icerik, durum, kapsam).map((x) => `veri paketten farklı, teslimi yeniden çalıştırın · ${x}`));
    const yedek = yedekReddi({ no: f['yedek-no'], tarih: f['yedek-tarihi'], hazirlanma: paket.icerik?.hazirlanma });
    if (yedek) engeller.push(yedek);
    // Eksik teslim ancak sayısı bilerek yazılınca geçer
    const eksik = paket.icerik?.eksik_dosyalar.length ?? 0;
    if (paket.icerik && (f['eksik-dosya-kabul'] ?? '0') !== String(eksik)) engeller.push(`${eksik} dosya pakette yok (icerik.json › eksik_dosyalar)${eksik ? `; ofis bunu bilerek kabul ettiyse ekleyin: --eksik-dosya-kabul=${eksik}` : '; --eksik-dosya-kabul bayrağını kaldırın'}`);
    if (engeller.length) {
      if (sil) throw new Dur(`silinmedi:\n  - ${engeller.join('\n  - ')}`);
      console.info(`Gerçek silmeyi durduracak engeller:\n  - ${engeller.join('\n  - ')}`);
      return 0;
    }
    if (eksik) console.warn(`! Eksik ${eksik} dosya kabul edildi (icerik.json › eksik_dosyalar).`);
    console.warn(`! Yedek ${f['yedek-no']} (${f['yedek-tarihi']}) yalnız BEYANDIR: betik yedeğin var olduğunu, sağlam olduğunu ve bu ofisi içerdiğini doğrulayamaz.`);
    if (!sil) {
      console.info('Engel yok. Silmek için aynı komuta --gercekten-sil ekleyin.');
      return 0;
    }
    tutanakYaz({
      ofis: { kimlik, kisa_ad: kisaAd },
      kaynak,
      durum: 'başladı',
      baslangic: new Date().toISOString(),
      paket_ozeti: await dosyaOzeti(path.join(klasor, 'icerik.json')),
      yedek_beyani: { no: f['yedek-no'], tarih: f['yedek-tarihi'], dogrulandi: false },
      kayitlar: Object.fromEntries(gidecek),
      saklanan_odeme_bilgisi: saklanan.map((x) => ({ tablo: x.tablo, satir: durum.saklanan[x.tablo], sutunlar: x.kalanlar, yer_tutucu: x.sabitler.map(([c]) => c) })),
      ...(durum.ucretsiz || durum.havale ? { elle_uzatma: { ucretsiz: durum.ucretsiz, havale: durum.havale } } : {}),
      ...(durum.tutarsiz ? { tutarsiz_odeme: { satir: durum.tutarsiz, secim } } : {}),
      dosya_sayisi: dosyalar.length,
      kabul_edilen_eksik_dosya: eksik,
      silinen_hesaplar: silinecek.map((h) => h.id),
      kalan_hesaplar: kalacak.map((h) => ({ id: h.id, neden: h.kalma })),
      elle_kaldirilacak_alan_adlari: durum.alanlar,
    });
    const cikti = await sorgu(silmeSql({ katalog, kapsam, kimlik, kisaAd, icerik: paket.icerik, silinecek: silinecek.map((h) => h.id), saklanan }));
    if (!cikti.includes('##tamam')) throw new Error('silme işleminin sonucu okunamadı; aynı komutu yeniden çalıştırın');
    console.info('✓ Kayıtlar ve hesaplar silindi; öteki ofislerin kayıtları işlem içinde karşılaştırıldı, değişmedi.');
    if (saklanan.length) console.info(`✓ Yalnız ödeme bilgisi kaldı: ${saklanan.map((x) => `${x.tablo} ${durum.saklanan[x.tablo]}`).join(', ')}.`);
  } else {
    if (paket.sorunlar.length) throw new Dur(`ofis kaydı yok, silmenin devamı için paket geçerli değil:\n  - ${paket.sorunlar.join('\n  - ')}`);
    console.info(`${kabuk ? 'Ofis silinmiş, yalnız saklanan ödeme bilgisi duruyor' : 'Ofis kaydı yok'}; yarıda kalan silme sürüyor (listede ${paket.icerik.depo_dosyalari.length} dosya).`);
    if (!sil) {
      console.info('Dosya silmeyi sürdürmek için --gercekten-sil ekleyin.');
      return 0;
    }
  }

  tutanakYaz({ ofis: { kimlik, kisa_ad: kisaAd }, kaynak, durum: 'kayıtlar silindi, dosyalar siliniyor' });
  let sonuc;
  try {
    sonuc = await dosyalariSil(db, kapsam, kimlik, paket.icerik.depo_dosyalari);
  } catch (e) {
    // Kayıtlar artık yok: "durduruldu" (2) değil "bitmedi" (3) denmeli
    console.error(`✗ Kayıtlar silindi, dosya adımı tamamlanamadı: ${gizle(e.message)}\n  Aynı komutu yeniden çalıştırın; kaldığı yerden sürer.`);
    return 3;
  }
  if (sonuc.hata || sonuc.kalan.length || sonuc.yabanci.length) {
    if (sonuc.hata) console.error(`✗ dosya silme hatası: ${sonuc.hata}`);
    if (sonuc.kalan.length) console.error(`✗ ${sonuc.kalan.length} dosya kaldı. Aynı komutu yeniden çalıştırın; kaldığı yerden sürer.`);
    if (sonuc.yabanci.length) console.error(`✗ Listede olmayan ${sonuc.yabanci.length} dosya var, silinmedi (teslimden sonra yüklenmiş); elle inceleyin:\n  ${sonuc.yabanci.map((d) => `${d.kova}/${d.yol}`).join('\n  ')}`);
    return 3;
  }
  tutanakYaz({ durum: 'tamamlandı', bitis: new Date().toISOString() });
  console.info(`✓ Dosyalar silindi (listede ${paket.icerik.depo_dosyalari.length}); ofis klasöründe dosya kalmadı.`);
  console.info(`✓ Tutanak: ${tutanakYolu}`);
  return 0;
});
