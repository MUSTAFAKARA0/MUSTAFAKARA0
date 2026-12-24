// KT-06: talepte en az bütçe en fazladan büyük girildiğinde belirsiz "geçersiz değer" yerine alanı gösteren mesaj
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { turkceKaynak } from '../support/turkce-kaynak.mjs';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const MSG = 'En fazla bütçe, en az bütçeden küçük olamaz.';

describe('KT-06 talep bütçe aralığı', () => {
  test('LBR-01 veritabanı leads_budget_range ihlali anlaşılır mesaja çevrilir', async () => {
    const { mapDbError } = await import('../../src/platform/actions.ts');
    const e = { code: '23514', message: 'new row for relation "leads" violates check constraint "leads_budget_range"' };
    assert.equal(mapDbError(e), MSG);
  });
  test('LBR-02 başka bir 23514 ihlali genel mesajda kalır', async () => {
    const { mapDbError } = await import('../../src/platform/actions.ts');
    assert.equal(mapDbError({ code: '23514', message: 'violates check constraint "x"' }), 'Girilen değerlerden biri geçersiz veya çok uzun.');
  });
  test('LBR-03 yeni talep ve talep güncelleme şemaları aralığı alan düzeyinde denetler', async () => {
    const src = await turkceKaynak('src/app/actions/admin-crm.ts');
    assert.match(src, /assigned_to: z\.uuid\(\)\.nullable\(\)\.optional\(\),\n\}\)\.superRefine\(budgetRangeIssue\);/);
    assert.match(src, /\.partial\(\)\n\s+\.strict\(\)\n\s+\.superRefine\(budgetRangeIssue\);/);
    assert.match(src, /path: \['budget_max'\], message: BUDGET_RANGE_MESSAGE/);
    assert.ok(src.includes(MSG));
  });
  test('LBR-04 yeni talep penceresi bütçe alan hatalarını gösterir', () => {
    const src = read('src/components/admin/crm/new-lead-dialog.tsx');
    assert.match(src, /htmlFor="nl-bmin" error=\{errors\.budget_min\}/);
    assert.match(src, /htmlFor="nl-bmax" error=\{errors\.budget_max\}/);
  });
});

describe('KT-08 aynı telefon / e-posta ile açılan talep', () => {
  const src = read('src/app/actions/admin-crm.ts');
  test('LBR-05 mevcut müşteriye bağlanan talep müşteri adını döndürür; pencere farklı adda kullanıcıyı bilgilendirir', async () => {
    assert.match(src, /customerId = await findCustomer\(ctx, data\.phone, data\.email\);\n\s+if \(customerId\) \{\n\s+const \{ data: found, error: foundError \} = await ctx\.supabase\.from\('customers'\)\.select\('full_name'\)/);
    assert.match(src, /return \{ id: lead\.id, linkedCustomerName \};/);
    const dlg = await turkceKaynak('src/components/admin/crm/new-lead-dialog.tsx');
    assert.match(dlg, /adına kayıtlı olduğu için talep o müşteriye bağlandı/);
  });
  test('LBR-06 e-posta eşleştirmesinde % _ \\ joker değil, harf olarak aranır', () => {
    assert.match(src, /\.ilike\('email', email\.replace\(\/\[\\\\%_\]\/g, \(c\) => `\\\\\$\{c\}`\)\)/);
    const esc = (e) => e.replace(/[\\%_]/g, (c) => `\\${c}`);
    assert.equal(esc('a_b%c\\d@x.com'), 'a\\_b\\%c\\\\d@x.com');
  });
});
