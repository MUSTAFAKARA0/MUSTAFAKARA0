#!/usr/bin/env node
/**
 * Silinmiş ofislerden saklanan ödeme bilgisini listeler ve seçilen süresi dolanı siler. Kılavuz: docs/operations/ofis-teslim-silme.md
 *
 * Varsayılan KURU ÇALIŞMADIR. Zamanlanmış iş yoktur; elle çalıştırılır.
 *   npm run ofis:saklanan                                                     (bütün saklananlar ve sürelerinin dolacağı günler)
 *   npm run ofis:saklanan -- --kisa-ad=saklanan-… --kimlik=<kimlik> --saklama-yili=<5|10> [--gercekten-sil]
 *
 * Süre, ödemenin ait olduğu takvim yılının bitiminden sayılır: elle uzatmada yazılan (düzeltilmişse düzeltilen) ödeme tarihinden, öteki
 * satırda olay anından. Ödemenin iadesi varsa son geçerli iadenin kendi tarihinden sayılır: iade, bağlı olduğu ödeme satırıyla birlikte
 * durur ve birlikte silinir. Kaç yıl uygulanacağına betik karar vermez, her silmede yazılır.
 * Yalnız süresi dolan ödeme satırı silinir; satır kalmayınca fatura bilgisi ve ofis satırı da silinir. Aynı işlem öteki bütün
 * kayıtların özetini önce ve sonra karşılaştırır. Yaşayan ofise dokunamaz. Yerel olmayan hedefte --canli-onay=<ana makine> gerekir.
 *
 * Ortam: DB_URL, NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. `psql` kurulu olmalı.
 */
import { createClient } from '@supabase/supabase-js';
import { ayniKurulum, bayraklar, calistir, DIGER_DENETIMI, digerOzetSql, Dur, gecerliIade, gecerliIfade, hedefReddi, IADELER, kabukAdi, kapsamiDogrula, katalogOku, metin, OKUMA_BASI, OTURUM, SAKLAMA_YILLARI, silmeIzni, sorgu } from './ofis-ortak.mjs';

await calistir(async () => {
  const f = bayraklar(process.argv.slice(2), { 'kisa-ad': 'deger', kimlik: 'deger', 'saklama-yili': 'deger', 'gercekten-sil': 'anahtar', 'canli-onay': 'deger' }, { ofisli: false });
  const ret = hedefReddi(process.env, f['canli-onay']);
  if (ret) throw new Dur(ret);
  const sil = f['gercekten-sil'] === true;
  if (sil && !f.kimlik) throw new Dur('silmek için --kisa-ad ve --kimlik gerekli; toplu silme yoktur');
  if (f.kimlik && !SAKLAMA_YILLARI.includes(f['saklama-yili'])) throw new Dur(`--saklama-yili=<${SAKLAMA_YILLARI.join('|')}> yazılmalı; hangisinin geçerli olduğuna betik karar vermez`);
  if (f.kimlik && f['kisa-ad'] !== kabukAdi(f.kimlik)) throw new Dur('bu kısa ad, silinmiş bir ofisin saklanan kaydı değil; yaşayan ofis için ofis:sil kullanılır');
  console.info(sil ? `SİLME → ${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).host}` : 'KURU ÇALIŞMA (hiçbir şey silinmez)');

  await ayniKurulum(createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }));
  const katalog = await katalogOku();
  const kapsam = kapsamiDogrula(katalog);
  const odeme = kapsam.kapsam.find((t) => t.ad === 'subscription_payment_events');
  if (!odeme) throw new Dur('ödeme tablosu bu kurulumda yok');
  const an = odeme.sutunlar.some((c) => c.ad === 'occurred_at') ? 'coalesce(p.occurred_at, p.created_at)' : 'p.created_at';
  /** Geçerli tür, tutar, ödeme günü (son düzeltme); sütun yoksa null */
  const gecerli = (sutun) => gecerliIfade(kapsam, sutun, 'p');
  const gun = gecerli('paid_on') ? `coalesce(${gecerli('paid_on')}, (${an} at time zone 'Europe/Istanbul')::date)` : `(${an} at time zone 'Europe/Istanbul')::date`;
  /** Son geçerli iadenin günü; tablo yoksa ya da iade yoksa null */
  const iadeVar = kapsam.kapsam.some((t) => t.ad === IADELER);
  const iadeler = `from public.${IADELER} t where t.event_id = p.id and ${gecerliIade()}`;
  const sonIade = iadeVar ? `(select max(t.refunded_on) ${iadeler})` : 'null::date';
  /** Kaydın ait olduğu takvim yılı (Türkiye): ödeme ile iadeden geç olanı; ve N yılın dolduğu gün */
  const yil = `extract(year from greatest(${gun}, ${sonIade}))::int`;
  const biter = (n) => `make_date(${yil} + ${Number(n)}, 12, 31)`;
  const bugun = "(now() at time zone 'Europe/Istanbul')::date";
  // Saklanan ofis satırı: kısa ad kimlikten türer, durum kapalı, üyesi ve aboneliği yok
  const KABUK = `o.slug = 'saklanan-' || left(replace(o.id::text, '-', ''), 12) and o.status = 'cancelled' and not o.is_default
    and not exists (select 1 from public.organization_members m where m.organization_id = o.id) and not exists (select 1 from public.subscriptions s where s.organization_id = o.id)`;
  const secili = f.kimlik ? ` and o.id = ${metin(f.kimlik)}::uuid` : '';
  const liste = (
    await sorgu(`${OKUMA_BASI} select jsonb_build_object('id', o.id, 'slug', o.slug, 'silinme', o.created_at::date, 'satirlar', (select coalesce(jsonb_agg(jsonb_build_object('yil', ${yil}, 'tutarsiz', coalesce(${gecerli('amount') ?? 'p.amount'}, 0) = 0, 'tutar', ${gecerli('amount') ?? 'p.amount'}, 'havale', ${gecerli('extension_type') ? `${gecerli('extension_type')} = 'bank_transfer'` : 'false'}, 'gun', ${gun}, 'iadeler', ${iadeVar ? `(select coalesce(jsonb_agg(jsonb_build_object('tutar', t.amount, 'gun', t.refunded_on) order by t.refunded_on), '[]') ${iadeler})` : "'[]'::jsonb"}, ${SAKLAMA_YILLARI.map((n) => `'${n}', ${biter(n)}, 'doldu${n}', ${biter(n)} < ${bugun}`).join(', ')}) order by ${gun}, p.created_at), '[]') from public.subscription_payment_events p where p.organization_id = o.id))::text
      from public.organizations o where ${KABUK}${secili} order by o.created_at; rollback;`)
  ).map((x) => JSON.parse(x));
  // Kısa adı saklanan kayıt gibi olup koşula uymayan ofis (durumu değiştirilmiş, üye ya da abonelik eklenmiş) listeden sessizce düşmesin
  const uymayan = (await sorgu(`${OKUMA_BASI} select jsonb_build_object('id', o.id, 'slug', o.slug, 'status', o.status)::text from public.organizations o where o.slug like 'saklanan-%' and not (${KABUK})${secili} order by o.created_at; rollback;`)).map((x) => JSON.parse(x));
  for (const o of uymayan) console.warn(`! ${o.slug} · ${o.id} · durum: ${o.status} · saklanan ödeme kaydı koşuluna uymuyor (durumu değişmiş ya da üye / abonelik eklenmiş); süresi izlenmez ve silinmez. Konsoldan bakıp "Kapatıldı" yapın.`);
  if (!liste.length) {
    if (uymayan.length && f.kimlik) throw new Dur('silinmedi: kayıt saklanan ödeme kaydı koşuluna uymuyor');
    if (f.kimlik) throw new Dur('bu kimlikte saklanan ödeme kaydı yok');
    console.info('Saklanan ödeme kaydı yok.');
    return 0;
  }
  for (const o of liste) {
    console.info(`${o.slug} · ${o.id} · ofis ${o.silinme} tarihinde silindi · ${o.satirlar.length} ödeme satırı`);
    for (const p of o.satirlar) console.info(`  ${p.yil} yılının kaydı · ${SAKLAMA_YILLARI.map((n) => `${n} yıl: ${p[n]}${p[`doldu${n}`] ? ' (doldu)' : ''}`).join(' · ')}${p.havale ? ` · havaleyle ödendi: ${Number(p.tutar).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL, ${p.gun}` : ''}${p.iadeler.map((i) => ` · iade: ${Number(i.tutar).toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL, ${i.gun}`).join('')}${p.tutarsiz ? ' · tutar yazılı değil ya da 0' : ''}`);
  }
  if (!f.kimlik) return 0;

  const n = f['saklama-yili'];
  const [o] = liste;
  const dolan = o.satirlar.filter((p) => p[`doldu${n}`]).length;
  if (!dolan) {
    if (sil) throw new Dur(`silinmedi: ${n} yıllık süresi dolan satır yok`);
    console.info(`${n} yıllık süresi dolan satır yok.`);
    return 0;
  }
  const biten = dolan === o.satirlar.length;
  console.info(`${n} yıllık süresi dolan ${dolan} satır silinecek${biten ? '; satır kalmadığı için fatura bilgisi ve ofis satırı da silinecek' : `; ${o.satirlar.length - dolan} satır, fatura bilgisi ve ofis satırı kalacak`}.`);
  if (!sil) {
    console.info('Silmek için aynı komuta --gercekten-sil ekleyin.');
    return 0;
  }
  const digerleri = digerOzetSql({ katalog, kapsam, kimlik: o.id });
  const cikti = await sorgu(`begin isolation level repeatable read;
${OTURUM}
${silmeIzni(o.id)}
do $$ begin
  perform 1 from public.organizations o where ${KABUK}${secili} for update;
  if not found then raise exception 'saklanan ödeme kaydı bulunamadı'; end if;
end $$;
create temp table ofis_ozet (asama text, tablo text, n bigint, h text) on commit drop;
insert into pg_temp.ofis_ozet select 'once', * from (${digerleri}) v;
do $$ declare s bigint; begin
  delete from public.subscription_payment_events p where p.organization_id = ${metin(o.id)}::uuid and ${biter(n)} < ${bugun};
  get diagnostics s = row_count;
  if s <> ${dolan} then raise exception 'silinecek satır sayısı değişti'; end if;
  delete from public.organizations o where o.id = ${metin(o.id)}::uuid and not exists (select 1 from public.subscription_payment_events p where p.organization_id = o.id);
  get diagnostics s = row_count;
  if s <> ${biten ? 1 : 0} then raise exception 'kalan satır sayısı değişti'; end if;
end $$;
set constraints all immediate;
insert into pg_temp.ofis_ozet select 'sonra', * from (${digerleri}) v;
do $$ declare v text; begin
  ${DIGER_DENETIMI}
end $$;
commit;
\\echo ##tamam
`);
  if (!cikti.includes('##tamam')) throw new Error('silme işleminin sonucu okunamadı; aynı komutu yeniden çalıştırın');
  console.info(`✓ ${dolan} ödeme satırı silindi${biten ? '; fatura bilgisi ve ofis satırı da silindi' : ''}.`);
  return 0;
});
