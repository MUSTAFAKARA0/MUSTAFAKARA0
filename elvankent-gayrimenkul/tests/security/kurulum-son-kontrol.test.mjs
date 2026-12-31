// SK · Kurulum sonu kontrolü (supabase/ops/kurulum_son_kontrol.sql). Yalnız YEREL Supabase; değişiklikler geri alınan işlemde yapılır.
//
//   SK-01  tam kurulu veritabanında 1. satır TAMAM, fark satırı yok
//   SK-02  kapatılan satır güvenliği, silinen işlev ve fazladan tablo adıyla görünür; 1. satır HATA
//   SK-03  sıra ve tablo yetkisindeki fark adıyla görünür
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const dbUrl = process.env.DB_URL;
if (dbUrl && !/^postgres(ql)?:\/\/([^@/]*@)?(127\.0\.0\.1|localhost)(:\d+)?(\/\w+)?$/.test(dbUrl)) throw new Error('DB_URL yerel değil');
if (process.env.CI && !dbUrl) throw new Error('CI: DB_URL tanımlı değil');
const skip = dbUrl ? false : 'DB_URL tanımlı değil';
const kontrol = (...once) => {
  const args = once.length ? ['-c', 'begin', ...once.flatMap((q) => ['-c', q])] : [];
  const cikti = execFileSync('psql', [dbUrl, '-X', '-q', '-A', '-t', '-F', '|', '-v', 'ON_ERROR_STOP=1', ...args, '-f', 'supabase/ops/kurulum_son_kontrol.sql', ...(once.length ? ['-c', 'rollback'] : [])], { encoding: 'utf8' });
  return cikti.trim().split('\n').map((l) => l.split('|'));
};

describe('Kurulum son kontrolü', { skip }, () => {
  test('SK-01 tam kurulu veritabanı TAMAM', () => {
    const s = kontrol();
    assert.deepEqual(s.filter((x) => x[0] === '4'), []);
    assert.deepEqual(s[0], ['1', 'SONUÇ', 'TAMAM']);
  });

  test('SK-02 fark adıyla görünür', () => {
    const s = kontrol('alter table public.posts disable row level security', 'drop function public.karay_schema_version()', 'create table public.sk_deneme (id int)');
    assert.deepEqual(s.filter((x) => x[0] === '4').map((x) => [x[1], x[2]]).sort(), [['işlev: karay_schema_version()', 'EKSİK'], ['tablo: posts', 'FARKLI'], ['tablo: sk_deneme', 'FAZLA']]);
    assert.match(s[0][2], /^HATA: 3 fark/);
  });

  test('SK-03 yetki farkı adıyla görünür', () => {
    const s = kontrol('grant usage on sequence public.neighborhood_aliases_id_seq to anon', 'grant truncate on table public.posts to authenticated');
    assert.deepEqual(s.filter((x) => x[0] === '4').map((x) => [x[1], x[2]]).sort(), [['sıra: neighborhood_aliases_id_seq', 'FARKLI'], ['tablo yetkisi: posts · authenticated truncate', 'FAZLA']]);
    assert.match(s[0][2], /^HATA: 2 fark/);
  });
});
