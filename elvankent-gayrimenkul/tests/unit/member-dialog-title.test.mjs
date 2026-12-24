/**
 * MDT-xx · /admin/kullanicilar › "Yeni kullanıcı": sonuç penceresinin başlığı gerçek sonucu söyler.
 * Kusur: davet oluşup e-posta gidemeyince pencere içinde doğru uyarı çıkıyor, başlık yine "Davet gönderildi" diyordu.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { memberDialogTitle } from '@/components/admin/users/member-dialog-title';

describe('üye ekleme penceresinin başlığı', () => {
  test('MDT-01 form açıkken "Yeni kullanıcı"', () => {
    assert.equal(memberDialogTitle(null), 'Yeni kullanıcı');
  });
  test('MDT-02 e-posta gittiyse "Davet gönderildi" (iki yolda da)', () => {
    assert.equal(memberDialogTitle({ invited: true, invitationSent: true, awaiting: true }), 'Davet gönderildi');
    assert.equal(memberDialogTitle({ invited: true, invitationSent: true, awaiting: false }), 'Davet gönderildi');
  });
  test('MDT-03 davet oluştu, e-posta gidemedi: başlık gönderildi demez', () => {
    assert.equal(memberDialogTitle({ invited: true, invitationSent: false, awaiting: true }), 'Davet oluşturuldu, e-posta gönderilemedi');
  });
  test('MDT-04 üye hemen eklendi (eski yol), davet e-postası gidemedi: başlık gönderildi demez', () => {
    assert.equal(memberDialogTitle({ invited: true, invitationSent: false, awaiting: false }), 'Kullanıcı eklendi, e-posta gönderilemedi');
  });
  test('MDT-05 davetsiz ekleme: "Kullanıcı eklendi"', () => {
    assert.equal(memberDialogTitle({ invited: false, invitationSent: false, awaiting: false }), 'Kullanıcı eklendi');
  });
  test('MDT-06 pencere başlığı bu kuraldan alır', () => {
    const ui = readFileSync(new URL('../../src/components/admin/users/member-controls.tsx', import.meta.url), 'utf8');
    assert.match(ui, /title=\{memberDialogTitle\(result, t\)\}/);
    assert.doesNotMatch(ui, /'Davet gönderildi'/);
  });
});
