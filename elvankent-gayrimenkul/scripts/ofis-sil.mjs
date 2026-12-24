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
 * karşılaştırır; tek satır değişmişse her şey geri alınır. Dosyalar bundan sonra paketteki listeden silinir. Yarıda kalırsa aynı
 * komut kaldığı yerden sürer. Yerel olmayan hedefte ayrıca --canli-onay=<ana makine> gerekir.
 *
 * Ortam: DB_URL, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. `psql` kurulu olmalı.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { ad, ayniKurulum, bayraklar, calistir, DOSYA_KUYRUGU, dosyaOzeti, dosyaSql, Dur, gizle, hedefReddi, kapsamiDogrula, katalogOku, metin, OKUMA_BASI, ofisKosulu, ofisOku, OTURUM, ozetSql, paketDogrula, sorgu, teslimKarari, yedekReddi } from './ofis-ortak.mjs';

/** Hesabı bu ofise bağlayan sütunlar; yalnız bu hesaplar silinmeye adaydır */
const HESAP_BAGI = [['organization_members', 'user_id'], ['organization_invitations', 'user_id'], ['organization_member_invites', 'accepted_user_id']];
const maske = (e) => (e ? e.replace(/^(.{1,2})[^@]*/, '$1***') : 'e-postasız');
const uuidDizisi = (l) => `array[${l.map(metin).join(', ')}]::uuid[]`;
const sutunVar = (kapsam, t, s) => kapsam.kapsam.some((x) => x.ad === t && x.sutunlar.some((c) => c.ad === s));
const tekJson = async (sql) => (await sorgu(`${OKUMA_BASI}\n${sql}\nrollback;\n`)).map((x) => JSON.parse(x));

/** Satırın başka bir ofise ait olma koşulu (ofissiz satır başka ofisin sayılmaz) */
function digerKosulu(kapsam, t, kimlik) {
  if (t.tur === 'dolayli') return `not ${ofisKosulu(kapsam, t.ad, 't', kimlik)}`;
  return `t.${ad(t.sutun)} <> ${metin(kimlik)}::uuid`;
}
const hesapBaglari = (katalog) => katalog.baglar.filter((b) => b.sema === 'public' && b.sutunlar.length === 1 && b.tablo !== 'profiles' && ((b.hedefSema === 'auth' && b.hedef === 'users') || (b.hedefSema === 'public' && b.hedef === 'profiles')));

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

async function durumOku(katalog, kapsam, kimlik) {
  const engel = [];
  if (sutunVar(kapsam, 'subscription_payment_events', 'id')) engel.push(`select 'ödeme kaydı var' as neden from public.subscription_payment_events t where t.organization_id = ${metin(kimlik)}`);
  if (sutunVar(kapsam, 'subscriptions', 'provider_subscription_ref')) engel.push(`select 'ödeme sağlayıcısında aboneliği var' from public.subscriptions t where t.organization_id = ${metin(kimlik)} and t.provider_subscription_ref is not null`);
  const capraz = kapsam.kapsam.filter((t) => t.ad !== DOSYA_KUYRUGU).map((t) => `select ${metin(t.ad)} as tablo where exists (select 1 from public.${ad(t.ad)} t where ${digerKosulu(kapsam, t, kimlik)} and position(${metin(`organizations/${kimlik}/`)} in t::text) > 0)`);
  const [d] = await tekJson(`select json_build_object(
    'ozetler', (select json_object_agg(tablo, json_build_object('n', n, 'h', h)) from (${kapsam.kapsam.map((t) => `select ${metin(t.ad)} as tablo, ${ozetSql(`public.${ad(t.ad)}`, ofisKosulu(kapsam, t.ad, 't', kimlik))}`).join('\n union all ')}) x),
    'hesaplar', (select coalesce(json_agg(x order by x.id), '[]') from (${hesapSql(katalog, kapsam, kimlik)}) x),
    'eskiUyeler', (select coalesce(json_agg(x order by x.id), '[]') from (${eskiUyeSql(kapsam, kimlik)}) x),
    'dosyalar', (select coalesce(json_agg(x.j::json), '[]') from (${dosyaSql(kapsam, kimlik)}) x (j)),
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
function silmeSql({ katalog, kapsam, kimlik, kisaAd, icerik, silinecek }) {
  const K = `${metin(kimlik)}::uuid`;
  const hesapSutunlari = (tablo) => hesapBaglari(katalog).filter((b) => b.tablo === tablo).map((b) => b.sutunlar[0]);
  const digerleri = [
    ...kapsam.kapsam.flatMap((t) => {
      const tam = `public.${ad(t.ad)}`;
      const satirlar = [`select ${metin(t.ad)}, ${ozetSql(tam, digerKosulu(kapsam, t, kimlik))}`];
      // Ofissiz satırlar (platform işlem kaydı): silinen hesabın kimliği boşalır, başka hiçbir alan değişmez
      if (t.tur === 'dogrudan') satirlar.push(`select ${metin(`${t.ad} (ofissiz)`)}, ${ozetSql(tam, `t.${ad(t.sutun)} is null`, `(to_jsonb(t) - array[${hesapSutunlari(t.ad).map(metin).join(', ')}]::text[])::text`)}`);
      return satirlar;
    }),
    ...kapsam.genel.map((t) => `select ${metin(t)}, ${ozetSql(`public.${ad(t)}`, 'true')}`),
    `select 'profiles', ${ozetSql('public.profiles', `t.id <> all (${uuidDizisi(silinecek)})`)}`,
    `select 'hesaplar', ${ozetSql('auth.users', `t.id <> all (${uuidDizisi(silinecek)})`, 't.id::text')}`,
  ].join('\n union all ');
  const beklenen = icerik.tablolar.filter((t) => t.teslim).map((t) => `(${metin(t.ad)}, ${Number(t.satir)}::bigint, ${metin(t.ozet)})`);
  const bugun = kapsam.kapsam.filter((t) => teslimKarari(t).dahil).map((t) => `select ${metin(t.ad)}, ${ozetSql(`public.${ad(t.ad)}`, ofisKosulu(kapsam, t.ad, 't', kimlik))}`);
  const kalan = kapsam.kapsam.filter((t) => t.tur !== 'dolayli' && t.ad !== DOSYA_KUYRUGU).map((t) => `select ${metin(t.ad)} as tablo where exists (select 1 from public.${ad(t.ad)} t where ${ofisKosulu(kapsam, t.ad, 't', kimlik)})`);
  return `begin isolation level repeatable read;
${OTURUM}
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
delete from public.organizations where id = ${K};
delete from auth.users where id = any (${uuidDizisi(silinecek)});
set constraints all immediate;
insert into pg_temp.ofis_ozet select 'sonra', * from (${digerleri}) v;
do $$ declare v text; begin
  select string_agg(coalesce(a.tablo, b.tablo), ', ') into v from (select * from pg_temp.ofis_ozet where asama = 'once') a
    full join (select * from pg_temp.ofis_ozet where asama = 'sonra') b on b.tablo = a.tablo where (a.n, a.h) is distinct from (b.n, b.h);
  if v is not null then raise exception 'silme başka kayıtları da değiştiriyordu: %', v; end if;
  select string_agg(x.tablo, ', ') into v from (${kalan.join(' union all ')}) x;
  if v is not null then raise exception 'silinmeyen kayıt kaldı: %', v; end if;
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
  const f = bayraklar(process.argv.slice(2), { 'kisa-ad': 'deger', kimlik: 'deger', paket: 'deger', 'yedek-no': 'deger', 'yedek-tarihi': 'deger', 'eksik-dosya-kabul': 'deger', 'gercekten-sil': 'anahtar', 'canli-onay': 'deger' });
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
  const ofis = await ofisOku({ kimlik, kisaAd });
  const katalog = await katalogOku();
  const kapsam = kapsamiDogrula(katalog);
  if (!ofis && !klasor) throw new Dur('bu kimlikte ofis yok (yarıda kalan bir silmeyi sürdürmek için --paket verin)');
  const paket = klasor ? await paketDogrula(klasor, { kimlik, kisaAd, kaynak, taze: Boolean(ofis) }) : { icerik: null, sorunlar: ['--paket=<teslim klasörü> verilmedi'] };
  const tutanakYaz = (ek) => {
    const once = existsSync(tutanakYolu) ? JSON.parse(readFileSync(tutanakYolu, 'utf8')) : {};
    writeFileSync(tutanakYolu, `${JSON.stringify({ ...once, ...ek }, null, 2)}\n`, { mode: 0o600 });
  };

  if (ofis) {
    const durum = await durumOku(katalog, kapsam, kimlik);
    const silinecek = durum.hesaplar.filter((h) => !h.kalma);
    const kalacak = [...durum.hesaplar.filter((h) => h.kalma), ...durum.eskiUyeler];
    const dosyalar = durum.dosyalar.filter((d) => !d.ortak);
    console.info(`Ofis: ${ofis.name} · ${ofis.slug} · ${kimlik} · durum: ${ofis.status}`);
    console.info('Silinecek kayıtlar:');
    for (const t of kapsam.kapsam) if (durum.ozetler[t.ad].n) console.info(`  ${t.ad}: ${durum.ozetler[t.ad].n}`);
    console.info(`  toplam ${kapsam.kapsam.reduce((a, t) => a + durum.ozetler[t.ad].n, 0)} kayıt, ${kapsam.kapsam.length} tablo tarandı`);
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
    for (const m of durum.muhasebe) engeller.push(`${m}: saklama yükümlülüğü için önce mali müşavir / hukukçu kararı gerekir, betik bu ofisi silmez`);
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
      kayitlar: Object.fromEntries(kapsam.kapsam.filter((t) => durum.ozetler[t.ad].n).map((t) => [t.ad, durum.ozetler[t.ad].n])),
      dosya_sayisi: dosyalar.length,
      kabul_edilen_eksik_dosya: eksik,
      silinen_hesaplar: silinecek.map((h) => h.id),
      kalan_hesaplar: kalacak.map((h) => ({ id: h.id, neden: h.kalma })),
      elle_kaldirilacak_alan_adlari: durum.alanlar,
    });
    const cikti = await sorgu(silmeSql({ katalog, kapsam, kimlik, kisaAd, icerik: paket.icerik, silinecek: silinecek.map((h) => h.id) }));
    if (!cikti.includes('##tamam')) throw new Error('silme işleminin sonucu okunamadı; aynı komutu yeniden çalıştırın');
    console.info('✓ Kayıtlar ve hesaplar silindi; öteki ofislerin kayıtları işlem içinde karşılaştırıldı, değişmedi.');
  } else {
    if (paket.sorunlar.length) throw new Dur(`ofis kaydı yok, silmenin devamı için paket geçerli değil:\n  - ${paket.sorunlar.join('\n  - ')}`);
    console.info(`Ofis kaydı yok; yarıda kalan silme sürüyor (listede ${paket.icerik.depo_dosyalari.length} dosya).`);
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
