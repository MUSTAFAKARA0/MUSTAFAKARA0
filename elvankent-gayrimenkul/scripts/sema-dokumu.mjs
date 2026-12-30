#!/usr/bin/env node
/**
 * Bugünkü tam şemayı tek dosyada gösterir. TAZE kurulmuş yerel veritabanından üretir (npm run yerel:kur):
 *
 *   supabase/schema/bugunku_sema.sql           yalnız okunur döküm (tablo, işlev, güvenlik kuralı, tetikleyici, yetki; VERİ YOK)
 *   supabase/ops/kurulum_son_kontrol.sql       "BEKLENEN" listesi (kurulum sonu kontrolü aynı şemayla karşılaştırır)
 *
 * Kullanım: DB_URL yerel veritabanını göstermeli (.env.local).
 *   npm run db:sema             iki dosyayı üretir
 *   npm run db:sema -- --check  dosyalar veritabanıyla aynı değilse hata verir
 *
 * Döküm uygulanmaz; kaynak supabase/migrations ve supabase/pending dosyalarıdır. O klasörlerden biri değişince yeniden
 * üretilir: tests/unit/sema-dokumu.test.mjs başlıktaki kaynak özetini dosyalarla karşılaştırır.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DOKUM = 'supabase/schema/bugunku_sema.sql';
export const KONTROL = 'supabase/ops/kurulum_son_kontrol.sql';
const oku = (p) => readFileSync(path.join(root, p), 'utf8');

/** Şemayı kuran dosyalar, uygulama sırasıyla */
export function kaynaklar() {
  return ['migrations', 'pending'].flatMap((k) => readdirSync(path.join(root, 'supabase', k)).filter((f) => f.endsWith('.sql')).sort().map((f) => `supabase/${k}/${f}`));
}

/** Kaynak dosyaların adı ve içeriğinden tek özet: biri eklenir, silinir ya da değişirse özet değişir */
export function kaynakOzeti() {
  const h = createHash('sha256');
  for (const p of kaynaklar()) h.update(`${p}\n${oku(p)}\n`);
  return h.digest('hex');
}

/** Metni işaret satırlarından üçe ayırır: öncesi, arası, sonrası */
export function ayir(metin, ad) {
  const bas = metin.indexOf(`-- ${ad} BAŞ\n`) + `-- ${ad} BAŞ\n`.length;
  const son = metin.indexOf(`-- ${ad} SON\n`);
  return [metin.slice(0, bas), metin.slice(bas, son), metin.slice(son)];
}

const sayi = (metin, desen) => metin.match(desen)?.length ?? 0;
export const sayilar = (d) => ({ tablo: sayi(d, /^CREATE TABLE /gm), islev: sayi(d, /^CREATE FUNCTION /gm), kural: sayi(d, /^CREATE POLICY /gm), tetikleyici: sayi(d, /^CREATE (CONSTRAINT )?TRIGGER /gm) });

function uret() {
  const dbUrl = process.env.DB_URL ?? '';
  if (!/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost):[0-9]+\/[A-Za-z0-9_]+$/.test(dbUrl)) {
    console.error('✗ DB_URL yerel değil (yalnız 127.0.0.1 / localhost). Döküm canlı veritabanından üretilmez.');
    process.exit(2);
  }
  const port = new URL(dbUrl).port;
  // pg_dump sunucuyla aynı sürüm olmalı: yerel Supabase kabındaki kullanılır
  const kap = execFileSync('docker', ['ps', '--filter', `publish=${port}`, '--format', '{{.Names}}'], { encoding: 'utf8' }).trim().split('\n')[0];
  if (!kap) {
    console.error(`✗ ${port} portunda yerel Supabase kabı yok (npm run yerel:kur)`);
    process.exit(2);
  }
  const buyuk = { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 };
  const sql = (q) => execFileSync('psql', [dbUrl, '-X', '-v', 'ON_ERROR_STOP=1', '-At', '-F', '\t', '-c', q], { ...buyuk, env: { ...process.env, PGOPTIONS: '-c default_transaction_read_only=on -c search_path=' } });

  const ham = execFileSync('docker', ['exec', kap, 'pg_dump', '-U', 'postgres', '--schema-only', '--no-owner', '-n', 'public', 'postgres'], buyuk);
  // Her çalıştırmada değişen satırlar (oturum anahtarı, küçük sürüm) atılır: aynı şema aynı dosyayı verir
  let govde = ham.split('\n').filter((l) => !/^\\(un)?restrict |^-- Dumped (from|by) /.test(l)).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  // public dışında duran parçalar: dosya kovalarının kuralları ve public işlevlerini çağıran tetikleyiciler
  const dis = sql(`select format('CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s%s%s;', policyname, schemaname, tablename, permissive, cmd, array_to_string(roles, ', '),
      coalesce(E'\\n  USING (' || qual || ')', ''), coalesce(E'\\n  WITH CHECK (' || with_check || ')', '')) from pg_policies where schemaname = 'storage' order by policyname`)
    + sql(`select pg_get_triggerdef(t.oid) || ';' from pg_trigger t join pg_proc p on p.oid = t.tgfoid join pg_class c on c.oid = t.tgrelid
      where not t.tgisinternal and p.pronamespace = 'public'::regnamespace and c.relnamespace <> 'public'::regnamespace order by 1`);
  const kovalar = sql("select format('-- kova %s: %s, en çok %s bayt, türler %s', id, case when public then 'herkese açık' else 'gizli' end, coalesce(file_size_limit::text, 'sınırsız'), coalesce(array_to_string(allowed_mime_types, ', '), 'hepsi')) from storage.buckets order by id");
  govde += `\n\n--\n-- public dışında: depolama kuralları ve tetikleyiciler\n--\n\n${dis}\n--\n-- Dosya kovaları (storage.buckets kaydı)\n--\n\n${kovalar}`;

  const dosyalar = kaynaklar();
  const s = sayilar(govde);
  const dokum = `-- =============================================================================
-- BUGÜNKÜ ŞEMA (yalnız okumak için). ELLE DEĞİŞTİRMEYİN, HİÇBİR VERİTABANINDA ÇALIŞTIRMAYIN.
--
-- Taze kurulumdan üretildi: npm run db:sema. Veri içermez.
-- Kaynak: ${dosyalar.length} dosya (supabase/migrations: ${dosyalar.filter((p) => p.includes('/migrations/')).length}, supabase/pending: ${dosyalar.filter((p) => p.includes('/pending/')).length}); sonuncusu ${path.basename(dosyalar.at(-1))}
-- Kaynak özeti (sha256): ${kaynakOzeti()}
-- Sayılar: ${s.tablo} tablo, ${s.islev} işlev, ${s.kural} güvenlik kuralı, ${s.tetikleyici} tetikleyici
--
-- Bir işlev ya da tablonun bugünkü hâlini burada arayın ("CREATE FUNCTION public.ad"). Değişiklik yeni bir supabase/pending
-- dosyasıyla yapılır (docs/VERITABANI_YAYIN_SURECI.md); canlı veritabanı bu dökümden geride olabilir.
-- =============================================================================

${govde}
`;
  const kontrol = oku(KONTROL);
  // Özet adın ÖNÜNDE: gizli anahtar tarayıcısı "ad = uzun değer" biçimini anahtar sanar
  const satirlar = sql(`with roller(r) as (values ('anon'), ('authenticated'), ('service_role')),\n${ayir(kontrol, 'OLAN')[1].trim().replace(/,$/, '')}\nselect format('  (%L, %L, %L)', ozet, tur, ad) from olan order by tur collate "C", ad collate "C"`).trimEnd().split('\n').join(',\n');
  const [once, , sonra] = ayir(kontrol, 'BEKLENEN');
  return { [DOKUM]: dokum, [KONTROL]: `${once}${satirlar}\n${sonra}` };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const cikti = uret();
  mkdirSync(path.join(root, path.dirname(DOKUM)), { recursive: true });
  let fark = 0;
  for (const [p, metin] of Object.entries(cikti)) {
    if (process.argv.includes('--check')) {
      let eski = '';
      try { eski = oku(p); } catch { /* dosya yok: fark sayılır */ }
      if (eski !== metin) { fark++; console.error(`✗ ${p} veritabanıyla aynı değil (npm run db:sema)`); }
    } else {
      writeFileSync(path.join(root, p), metin);
      console.log(`✓ ${p}`);
    }
  }
  if (fark) process.exit(1);
  if (process.argv.includes('--check')) console.log('✓ şema dökümü ve son kontrol listesi güncel');
}
