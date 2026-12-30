#!/usr/bin/env node
/**
 * Ofisten ayrılan TEK çalışanın hesabını, adını ve e-postasını siler; ofisin kayıtları kalır. Kılavuz: docs/operations/calisan-silme.md
 *
 * Varsayılan KURU ÇALIŞMADIR: sayar, engelleri yazar, hiçbir şeyi değiştirmez.
 *   npm run calisan:sil -- --kisa-ad=<ofisin kısa adı> --kimlik=<ofis kimliği> --calisan=<hesap kimliği> --eposta=<hesabın e-postası>
 *
 * Gerçek silme (geri dönüşü yalnız yedektir):
 *   … --yedek-no=… --yedek-tarihi=<ISO 8601> --tutanak=<yeni dosya> --gercekten-sil
 *
 * Kişi önce panelden ekipten çıkarılmış olmalıdır. Hesap kimliği ile e-posta aynı hesabı göstermiyorsa, hesap bir ofise üyeyse (bu ofiste
 * de olsa), platform yöneticisiyse ya da başka bir ofisin kaydında izi varsa silinmez. Her şey tek işlemdedir: öteki ofislerin bütün
 * satırlarının, bu ofisin de kişi alanları dışındaki içeriğinin özeti önce ve sonra karşılaştırılır; fark varsa her şey geri alınır.
 *
 * Ortam: DB_URL, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. `psql` kurulu olmalı. Yerel olmayan hedefte --canli-onay=<ana makine>.
 */
import { existsSync, writeFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { ad, ayniKurulum, bayraklar, calistir, DIGER_DENETIMI, digerKosulu, digerOzetSql, Dur, hedefReddi, hesapBaglari, kapsamiDogrula, katalogOku, metin, OKUMA_BASI, ofisKosulu, ofisOku, OTURUM, sorgu, yedekReddi } from './ofis-ortak.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** İşlem kaydında adın yerine yazılan */
const ETIKET = 'Ayrılan çalışan';
const DAVETLER = ['organization_member_invites', 'organization_member_invite_sends'];
const maske = (e) => e.replace(/^(.{1,2})[^@]*/, '$1***');
const tekJson = async (sql) => (await sorgu(`${OKUMA_BASI}\n${sql}\nrollback;\n`)).map((x) => JSON.parse(x));

/** Silmeyi durduran neden (SQL; yoksa null). Hem kuru çalışmada hem silme işleminin içinde aynı ifade sorulur. */
function nedenSql(katalog, kapsam, kimlik, calisan) {
  const [K, U] = [metin(kimlik), `${metin(calisan)}::uuid`];
  const uye = (k) => `exists (select 1 from public.organization_members m where m.user_id = ${U} and ${k})`;
  const izler = hesapBaglari(katalog)
    .filter((b) => !(b.tablo === 'organization_members' && b.sutunlar[0] === 'user_id'))
    .map((b) => {
      const t = kapsam.kapsam.find((x) => x.ad === b.tablo);
      return `exists (select 1 from public.${ad(b.tablo)} t where t.${ad(b.sutunlar[0])} = ${U}${t ? ` and ${digerKosulu(kapsam, t, kimlik)}` : ''})`;
    });
  return `case
    when exists (select 1 from public.profiles p where p.id = ${U} and p.is_super_admin) then 'platform yöneticisi'
    when ${uye(`m.organization_id <> ${K}`)} then 'başka ofise üye'
    when ${uye(`m.organization_id = ${K} and m.role = 'owner'`)} and not exists (select 1 from public.organization_members m where m.organization_id = ${K} and m.role = 'owner' and m.status = 'active' and m.user_id <> ${U}) then 'ofisin tek sahibi: önce sahipliği devredin'
    when ${uye(`m.organization_id = ${K}`)} then 'hâlâ ekipte: önce panelden ekipten çıkarın'
    when ${izler.join('\n      or ')}
      or exists (select 1 from public.audit_logs a where a.target_id = ${metin(calisan)} and a.organization_id <> ${K}) then 'başka ofisin kaydında izi var'
    when not exists (select 1 from public.audit_logs a where a.organization_id = ${K} and a.target_id = ${metin(calisan)} and a.action = 'member.removed') then 'bu ofisten çıkarıldığına ilişkin işlem kaydı yok'
    end`;
}

/** Ofisin davet kayıtlarında kişiye ait satırlar */
const davetKosulu = (kapsam, tablo, kimlik, calisan, eposta) => {
  const t = kapsam.kapsam.find((x) => x.ad === tablo);
  const kabul = t.sutunlar.some((s) => s.ad === 'accepted_user_id') ? ` or t.accepted_user_id = ${metin(calisan)}::uuid` : '';
  return `t.organization_id = ${metin(kimlik)} and (lower(t.email) = lower(${metin(eposta)})${kabul})`;
};
const davetTablolari = (kapsam) => DAVETLER.filter((t) => kapsam.kapsam.some((x) => x.ad === t));

/** Kişiyi gösteren sütunlar: `giden` satırı hesapla silinir, ötekinde yalnız kişi alanı boşalır */
const hesapSutunlari = (katalog, kapsam) =>
  hesapBaglari(katalog)
    .filter((b) => kapsam.kapsam.some((t) => t.ad === b.tablo))
    .map((b) => ({ tablo: b.tablo, sutun: b.sutunlar[0], giden: b.sil === 'c' }));

/** Satırları kişiyle birlikte silinen tablolar */
const silinenTablolar = (katalog, kapsam) => new Set([...davetTablolari(kapsam), ...hesapSutunlari(katalog, kapsam).filter((s) => s.giden).map((s) => s.tablo)]);

/** Serbest metinde aranacak ad; kısa ya da tek sözcüklü ad başka kişiyi de bulacağından aranmaz (null) */
const arananAd = (kisi) => {
  const isim = kisi.ad?.trim() ?? '';
  return isim.length >= 5 && isim.includes(' ') ? isim : null;
};

async function durumOku({ katalog, kapsam, kimlik, calisan, eposta, kisi }) {
  const davetler = davetTablolari(kapsam);
  const sutunlar = hesapSutunlari(katalog, kapsam);
  const silinen = silinenTablolar(katalog, kapsam);
  const isim = arananAd(kisi);
  const aranan = [eposta, ...(isim ? [isim] : [])];
  const gecen = kapsam.kapsam
    .filter((t) => !silinen.has(t.ad))
    .map((t) => {
      const govde = t.ad === 'audit_logs' ? `(to_jsonb(t) - 'actor_label' - 'target_label')::text` : 't::text';
      return `select ${metin(t.ad)} as tablo, count(*) as n from public.${ad(t.ad)} t where ${ofisKosulu(kapsam, t.ad, 't', kimlik)} and (${aranan.map((a) => `position(lower(${metin(a)}) in lower(${govde})) > 0`).join(' or ')})`;
    });
  const dolu = (parcalar) => (parcalar.length ? `(select coalesce(json_agg(x), '[]') from (${parcalar.join('\n union all ')}) x where x.n > 0)` : `'[]'::json`);
  const [d] = await tekJson(`select json_build_object(
    'neden', ${nedenSql(katalog, kapsam, kimlik, calisan)},
    'sutunlar', ${dolu(sutunlar.map((s) => `select ${metin(s.tablo)} as tablo, ${metin(s.sutun)} as sutun, ${s.giden} as giden, count(*) as n from public.${ad(s.tablo)} t where t.${ad(s.sutun)} = ${metin(calisan)}::uuid`))},
    'davetler', ${dolu(davetler.map((t) => `select ${metin(t)} as tablo, count(*) as n from public.${ad(t)} t where ${davetKosulu(kapsam, t, kimlik, calisan, eposta)}`))},
    'gecen', ${dolu(gecen)})::jsonb::text;`);
  return d;
}

/** Tek işlem: koşullar yeniden denetlenir, ad ve e-posta temizlenir, hesap silinir, özetler karşılaştırılır, sonra kesinleşir */
function silmeSql({ katalog, kapsam, kimlik, kisaAd, calisan, eposta }) {
  const [K, U] = [`${metin(kimlik)}::uuid`, `${metin(calisan)}::uuid`];
  const davetler = davetTablolari(kapsam);
  const sutunlar = hesapSutunlari(katalog, kapsam);
  const silinen = silinenTablolar(katalog, kapsam);
  const digerleri = digerOzetSql({ katalog, kapsam, kimlik, silinecek: [calisan], ofissizSerbest: ['actor_label', 'target_label'] });
  // Bu ofiste kalan satırlar: kişi alanı ve işlem kaydındaki ad dışında tek harf değişmez
  const ofisim = kapsam.kapsam
    .filter((t) => !silinen.has(t.ad))
    .map((t) => {
      const serbest = [...sutunlar.filter((s) => s.tablo === t.ad).map((s) => s.sutun), ...(t.ad === 'audit_logs' ? ['actor_label', 'target_label'] : [])];
      return `select ${metin(t.ad)} as tablo, (to_jsonb(t) - array[${serbest.map(metin).join(', ')}]::text[])::text as satir from public.${ad(t.ad)} t where ${ofisKosulu(kapsam, t.ad, 't', kimlik)}`;
    })
    .join('\n union all ');
  // Kişi alanları tetikleyiciler kapalıyken boşaltılır: "oluşturan" alanını geri yazan ve çöp kutusundaki ilanın yazılmasını reddeden kurallar
  // hesabın silinmesini durdururdu; ayrıca güncelleme anı, sürüm ve işlem kaydı boş yere değişmez. Yalnız bu adım, yalnız bu işlemde.
  const bosalt = kapsam.kapsam
    .map((t) => ({ tablo: t.ad, alanlar: sutunlar.filter((s) => s.tablo === t.ad && !s.giden).map((s) => s.sutun) }))
    .filter((t) => t.alanlar.length && !davetler.includes(t.tablo))
    .map((t) => `update public.${ad(t.tablo)} set ${t.alanlar.map((s) => `${ad(s)} = nullif(${ad(s)}, ${U})`).join(', ')} where ${t.alanlar.map((s) => `${ad(s)} = ${U}`).join(' or ')};`);
  const kayitlar = `(organization_id = ${K} or organization_id is null)`;
  const davetEtiketi = davetler.includes(DAVETLER[0])
    ? `update public.audit_logs set target_label = ${metin(ETIKET)} where organization_id = ${K} and target_type = 'member_invite' and target_label is not null
  and target_id in (select t.id::text from public.${ad(DAVETLER[0])} t where ${davetKosulu(kapsam, DAVETLER[0], kimlik, calisan, eposta)});`
    : '';
  return `begin isolation level repeatable read;
${OTURUM}
do $$ declare v text; begin
  perform 1 from auth.users where id = ${U} and lower(email) = lower(${metin(eposta)}) for update;
  if not found then raise exception 'hesap bulunamadı ya da e-posta uyuşmuyor'; end if;
  perform 1 from public.organizations where id = ${K} and slug = ${metin(kisaAd)} for share;
  if not found then raise exception 'ofis bulunamadı'; end if;
  v := ${nedenSql(katalog, kapsam, kimlik, calisan)};
  if v is not null then raise exception 'silinemez: %', v; end if;
end $$;
create temp table ofis_ozet (asama text, tablo text, n bigint, h text) on commit drop;
insert into pg_temp.ofis_ozet select 'once', * from (${digerleri}) v;
create temp table ofis_icerik on commit drop as ${ofisim};
update public.audit_logs set actor_label = ${metin(ETIKET)} where actor_id = ${U} and actor_label is not null and ${kayitlar};
update public.audit_logs set target_label = ${metin(ETIKET)} where target_id = ${metin(calisan)} and target_label is not null and ${kayitlar};
${davetEtiketi}
${davetler.map((t) => `delete from public.${ad(t)} t where ${davetKosulu(kapsam, t, kimlik, calisan, eposta)};`).join('\n')}
set local session_replication_role = replica;
${bosalt.join('\n')}
set local session_replication_role = origin;
delete from auth.users where id = ${U};
set constraints all immediate;
insert into pg_temp.ofis_ozet select 'sonra', * from (${digerleri}) v;
do $$ declare v text; begin
  ${DIGER_DENETIMI}
  select string_agg(distinct x.tablo, ', ') into v from (select * from pg_temp.ofis_icerik except all (${ofisim})) x;
  if v is not null then raise exception 'silme bu ofisin kayıtlarını da değiştiriyordu: %', v; end if;
  if exists (select 1 from auth.users where id = ${U}) or exists (select 1 from public.profiles where id = ${U}) then raise exception 'hesap silinmedi'; end if;
end $$;
commit;
\\echo ##tamam
`;
}

await calistir(async () => {
  const f = bayraklar(process.argv.slice(2), { 'kisa-ad': 'deger', kimlik: 'deger', calisan: 'deger', eposta: 'deger', 'yedek-no': 'deger', 'yedek-tarihi': 'deger', tutanak: 'deger', 'gercekten-sil': 'anahtar', 'canli-onay': 'deger' });
  const { kimlik, 'kisa-ad': kisaAd, calisan, eposta, tutanak } = f;
  if (!calisan || !eposta) throw new Dur('--calisan=<hesap kimliği> ve --eposta=<hesabın e-postası> birlikte gerekli');
  if (!UUID.test(calisan)) throw new Dur('çalışan kimliği geçersiz (küçük harfli UUID)');
  const ret = hedefReddi(process.env, f['canli-onay']);
  if (ret) throw new Dur(ret);
  const sil = f['gercekten-sil'] === true;
  const kaynak = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host;
  console.info(sil ? `ÇALIŞAN SİLME → ${kaynak}` : `KURU ÇALIŞMA (hiçbir şey silinmez) → ${kaynak}`);
  await ayniKurulum(createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }));

  const ofis = await ofisOku({ kimlik, kisaAd });
  if (!ofis) throw new Dur('bu kimlikte ofis yok');
  const [kisi] = await tekJson(`select json_build_object('eposta', u.email, 'ad', p.full_name)::text from auth.users u left join public.profiles p on p.id = u.id where u.id = ${metin(calisan)};`);
  if (!kisi) throw new Dur('bu kimlikte hesap yok (silinmiş olabilir)');
  if ((kisi.eposta ?? '').toLowerCase() !== eposta.toLowerCase()) throw new Dur('hesap kimliği ile e-posta aynı hesabı göstermiyor');
  const katalog = await katalogOku();
  const kapsam = kapsamiDogrula(katalog);
  const d = await durumOku({ katalog, kapsam, kimlik, calisan, eposta, kisi });

  const yaz = (baslik, satirlar) => {
    if (satirlar.length) console.info(`${baslik}\n${satirlar.map((x) => `  ${x}`).join('\n')}`);
  };
  console.info(`Ofis: ${ofis.name} · ${ofis.slug} · ${kimlik}`);
  console.info(`Çalışan: ${maske(eposta)} · ${calisan}`);
  yaz('Hesapla birlikte silinecek kişisel kayıtlar:', [...d.sutunlar.filter((s) => s.giden), ...d.davetler].map((s) => `${s.tablo}: ${s.n}`));
  yaz(`Kalacak ofis kayıtları (yalnız kişi alanı boşalır; işlem kaydında adın yerine "${ETIKET}" yazar):`, d.sutunlar.filter((s) => !s.giden).map((s) => `${s.tablo}.${s.sutun}: ${s.n}`));
  const sorumlu = d.sutunlar.filter((s) => s.sutun === 'assigned_to');
  if (sorumlu.length) console.info(`! Üzerinde duran iş var (${sorumlu.map((s) => `${s.tablo} ${s.n}`).join(', ')}). Silinince sorumlusuz kalır; önce panelden devretmek daha iyidir.`);
  yaz('! Adı ya da e-postası metnin içinde geçen kayıtlar. Betik metne dokunmaz; bakıp elle düzeltin:', d.gecen.map((s) => `${s.tablo}: ${s.n}`));
  if (!arananAd(kisi)) console.info('! Ad kısa, tek sözcük ya da boş olduğu için metinlerde aranmadı; elle bakın. Adı silmeden önce not edin.');

  const engeller = [];
  if (d.neden) engeller.push(d.neden);
  const yedek = yedekReddi({ no: f['yedek-no'], tarih: f['yedek-tarihi'] });
  if (yedek) engeller.push(yedek);
  if (!tutanak) engeller.push('--tutanak=<yeni dosya> verilmedi');
  else if (existsSync(tutanak)) engeller.push('tutanak dosyası zaten var; yeni bir ad verin');
  if (engeller.length) {
    if (sil) throw new Dur(`silinmedi:\n  - ${engeller.join('\n  - ')}`);
    console.info(`Gerçek silmeyi durduracak engeller:\n  - ${engeller.join('\n  - ')}`);
    return 0;
  }
  console.warn(`! Yedek ${f['yedek-no']} (${f['yedek-tarihi']}) yalnız BEYANDIR: betik yedeğin var ve sağlam olduğunu doğrulayamaz.`);
  if (!sil) {
    console.info('Engel yok. Silmek için aynı komuta --gercekten-sil ekleyin.');
    return 0;
  }
  // Tutanakta ad ve e-posta yoktur; yedekten dönülürse aynı kişi bu kimlikle yeniden silinir
  const kayit = { ofis: { kimlik, kisa_ad: kisaAd }, calisan, kaynak, durum: 'başladı', baslangic: new Date().toISOString(), yedek_beyani: { no: f['yedek-no'], tarih: f['yedek-tarihi'], dogrulandi: false }, kayitlar: d.sutunlar, davetler: d.davetler, metinde_gecen: d.gecen };
  writeFileSync(tutanak, `${JSON.stringify(kayit, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  const cikti = await sorgu(silmeSql({ katalog, kapsam, kimlik, kisaAd, calisan, eposta }));
  if (!cikti.includes('##tamam')) throw new Error('silme işleminin sonucu okunamadı; kuru çalışmayla hesabın durumuna bakın');
  writeFileSync(tutanak, `${JSON.stringify({ ...kayit, durum: 'tamamlandı', bitis: new Date().toISOString() }, null, 2)}\n`, { mode: 0o600 });
  console.info('✓ Hesap, ad ve e-posta silindi. Ofisin kayıtları ve öteki ofisler işlem içinde karşılaştırıldı, değişmedi.');
  console.info(`✓ Tutanak: ${tutanak}`);
  return 0;
});
