/**
 * Ekip üyesi şifre / iki adımlı doğrulama sıfırlama: yetki kuralı ve işlem adımları (src/modules/platform/member-reset.ts).
 *
 * Bulgu (15.12.2026, yetki envanteri): yönetici rolündeki bir kullanıcı aynı ofisteki başka bir yöneticinin önce doğrulamasını
 * sıfırlayıp sonra geçici şifresini alarak onun adına oturum açabiliyordu; koruma yalnız "hedef sahip ise" vardı.
 *   MR-U01  ESKİ kural açığı gösterir: yönetici → yönetici serbestti (düzeltmeden önceki davranışın belgesi)
 *   MR-U02  YENİ kural aynı senaryoyu reddeder
 *   MR-U03  rol × hedef × doğrulama seviyesi tablosunun tamamı (elle yazılmış beklenen değerlerle)
 *   MR-U04… işlem adımları: sıra, her adımın başarısızlığı, yarım durumun gizlenmemesi, atanan şifrenin sızmaması
 *   MR-U10… eylem dosyasındaki sıra: yetki ve rol denetimi service-role kullanımından önce; migration yok
 *   MR-U16… G-SEC-11: sonuçta şifre yok; şifre belirleme bağlantısı e-postalanır; e-posta yoksa hiçbir değişiklik olmadan
 *           açık hata; bağlantı gidemezse yarım durum ayrı denetim olayıyla; ekran şifre göstermez
 */
import { turkceKaynak } from '../support/turkce-kaynak.mjs';
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import {
  historyMarksPrivileged,
  MEMBER_ROLE_AUDIT_ACTIONS,
  memberResetAuditAction,
  memberResetAuditMetadata,
  memberResetDenial,
  performMemberReset,
  PRIVILEGED_TARGET_ROLES,
  RESET_DENIAL_MESSAGE,
  wasPrivilegedMember,
} from '@/modules/platform/member-reset';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const ROLES = ['owner', 'admin', 'agent', 'editor', 'viewer'];

/** Düzeltmeden ÖNCEKİ kural (admin-users.ts, assertOwnerRules): yalnız hedef sahipse işlemi yapanın sahip olması aranırdı */
const legacyDenied = ({ actorRole, targetRole }) => targetRole === 'owner' && actorRole !== 'owner';

describe('yetki kuralı', () => {
  test('MR-U01 AÇIK (düzeltme öncesi kural): yönetici, başka bir yöneticinin şifresini ve doğrulamasını sıfırlayabiliyordu', () => {
    // Eski kural bu senaryoyu REDDETMEZ: açığın kendisi. Doğrulama seviyesine de hiç bakmazdı.
    assert.equal(legacyDenied({ actorRole: 'admin', targetRole: 'admin' }), false);
    assert.equal(legacyDenied({ actorRole: 'owner', targetRole: 'admin' }), false, 'AAL1 sahip de serbestti');
  });

  test('MR-U02 DÜZELTME: aynı senaryo artık reddedilir (yönetici → yönetici, doğrulama seviyesi ne olursa olsun)', () => {
    for (const actorAal of ['aal1', 'aal2']) {
      assert.equal(memberResetDenial({ actorRole: 'admin', actorAal, targetRole: 'admin', targetWasPrivileged: false }), 'owner_required', actorAal);
    }
  });

  test('MR-U03 tam tablo: 5 rol × 5 hedef × 2 seviye = 50 birleşim, beklenen değerler elle', () => {
    // Beklenen: hedef danışman / editör / izleyici → serbest (önceki davranış). Hedef yönetici / sahip → yalnız sahip + AAL2.
    const expected = (actorRole, actorAal, targetRole) => {
      if (targetRole === 'agent' || targetRole === 'editor' || targetRole === 'viewer') return null;
      if (actorRole !== 'owner') return 'owner_required';
      return actorAal === 'aal2' ? null : 'mfa_required';
    };
    let n = 0;
    const allowed = [];
    for (const actorRole of ROLES)
      for (const targetRole of ROLES)
        for (const actorAal of ['aal1', 'aal2']) {
          n += 1;
          const got = memberResetDenial({ actorRole, actorAal, targetRole, targetWasPrivileged: false });
          assert.equal(got, expected(actorRole, actorAal, targetRole), `${actorRole}/${actorAal} → ${targetRole}`);
          if (got === null && PRIVILEGED_TARGET_ROLES.includes(targetRole)) allowed.push(`${actorRole}/${actorAal}→${targetRole}`);
        }
    assert.equal(n, 50);
    // Ayrıcalıklı hedefte serbest kalan YALNIZ iki birleşim vardır
    assert.deepEqual(allowed, ['owner/aal2→owner', 'owner/aal2→admin']);
  });

  test('MR-U04 yönetici → danışman korunur; yönetici → sahip ve yönetici → yönetici reddedilir; sahip → yönetici yalnız AAL2 ile', () => {
    assert.equal(memberResetDenial({ actorRole: 'admin', actorAal: 'aal1', targetRole: 'agent', targetWasPrivileged: false }), null);
    assert.equal(memberResetDenial({ actorRole: 'admin', actorAal: 'aal2', targetRole: 'owner' }), 'owner_required');
    assert.equal(memberResetDenial({ actorRole: 'admin', actorAal: 'aal2', targetRole: 'admin' }), 'owner_required');
    assert.equal(memberResetDenial({ actorRole: 'owner', actorAal: 'aal2', targetRole: 'admin' }), null);
    assert.equal(memberResetDenial({ actorRole: 'owner', actorAal: 'aal1', targetRole: 'admin' }), 'mfa_required');
    assert.equal(memberResetDenial({ actorRole: 'owner', actorAal: 'aal1', targetRole: 'owner' }), 'mfa_required');
  });

  test('MR-U04b ROL GEÇMİŞİ: daha önce yönetici / sahip olmuş hedef, bugün danışman görünse de ayrıcalıklıdır; geçmiş bilinmiyorsa da', () => {
    for (const targetRole of ['agent', 'editor', 'viewer']) {
      // Rolü düşürülmüş (ya da çıkarılıp yeniden eklenmiş) eski yönetici: yönetici sıfırlayamaz
      assert.equal(memberResetDenial({ actorRole: 'admin', actorAal: 'aal2', targetRole, targetWasPrivileged: true }), 'owner_required', targetRole);
      // Geçmiş verilmemişse temiz sayılmaz
      assert.equal(memberResetDenial({ actorRole: 'admin', actorAal: 'aal2', targetRole }), 'owner_required', `${targetRole} (geçmiş yok)`);
      for (const v of [undefined, null, 'false', 0, '']) {
        assert.equal(memberResetDenial({ actorRole: 'admin', actorAal: 'aal2', targetRole, targetWasPrivileged: v }), 'owner_required', String(v));
      }
      // Sahip yine AAL2 ile yapabilir; AAL1 ile yapamaz
      assert.equal(memberResetDenial({ actorRole: 'owner', actorAal: 'aal2', targetRole, targetWasPrivileged: true }), null);
      assert.equal(memberResetDenial({ actorRole: 'owner', actorAal: 'aal1', targetRole, targetWasPrivileged: true }), 'mfa_required');
    }
  });

  test('MR-U04c denetim kaydından rol geçmişi: ekleme / rol değişikliği / çıkarma satırlarında yönetici ya da sahip görülürse ayrıcalıklı', () => {
    const row = (action, metadata) => ({ action, metadata });
    // Hiç ayrıcalıklı olmamış danışman
    assert.equal(wasPrivilegedMember([row('member.added', { role: 'agent' })]), false);
    assert.equal(wasPrivilegedMember([row('member.added', { role: 'viewer' }), row('member.role_changed', { from: 'viewer', to: 'agent' })]), false);
    assert.equal(wasPrivilegedMember([]), false);
    // Rolü düşürülmüş yönetici (saldırının 1. adımı)
    assert.equal(wasPrivilegedMember([row('member.added', { role: 'admin' }), row('member.role_changed', { from: 'admin', to: 'agent' })]), true);
    // Danışman eklenip sonradan yükseltilmiş, sonra düşürülmüş
    assert.equal(
      wasPrivilegedMember([
        row('member.added', { role: 'agent' }),
        row('member.role_changed', { from: 'agent', to: 'admin' }),
        row('member.role_changed', { from: 'admin', to: 'agent' }),
      ]),
      true,
    );
    // Çıkarılıp danışman olarak yeniden eklenmiş yönetici
    assert.equal(
      wasPrivilegedMember([row('member.added', { role: 'admin' }), row('member.removed', { role: 'admin' }), row('member.added', { role: 'agent' })]),
      true,
    );
    assert.equal(wasPrivilegedMember([row('member.removed', { role: 'owner' }), row('member.added', { role: 'agent' })]), true);
    // Tanınmayan / bozuk üyelik satırı: kapalı varsayılan
    for (const bad of [
      row('member.added', {}),
      row('member.added', null),
      row('member.role_changed', { from: 'agent' }),
      row('member.role_changed', 'x'),
      row('member.removed', { role: 7 }),
    ]) {
      assert.equal(wasPrivilegedMember([bad]), true, JSON.stringify(bad));
    }
    // Üyelikle ilgisiz olaylar geçmişi etkilemez
    assert.equal(wasPrivilegedMember([row('member.status_changed', { from: 'active', to: 'disabled' }), row('user.password_reset', {})]), false);
    assert.deepEqual([...MEMBER_ROLE_AUDIT_ACTIONS], ['member.added', 'member.role_changed', 'member.removed']);
  });

  test('MR-U04d geçmiş eksik ya da doğrulanamıyorsa hedef ayrıcalıklı sayılır (kırpılmış sonuç, toplam bilinmiyor, hiç "eklendi" kaydı yok)', () => {
    const row = (action, metadata) => ({ action, metadata });
    const clean = [row('member.added', { role: 'agent' })];
    assert.equal(historyMarksPrivileged(clean, 1), false, 'tam okunmuş temiz geçmiş');
    // Kırpılmış sonuç: sunucu 3 satır olduğunu söylüyor, 1 satır döndü (ayrıcalıklı satırlar pencerenin dışında kalmış olabilir)
    assert.equal(historyMarksPrivileged(clean, 3), true);
    assert.equal(historyMarksPrivileged(clean, 0), true, 'tutarsız toplam');
    for (const total of [null, undefined, '1', 1.5, NaN]) assert.equal(historyMarksPrivileged(clean, total), true, String(total));
    for (const rows of [null, undefined, 'x', {}]) assert.equal(historyMarksPrivileged(rows, 0), true, String(rows));
    // Hiç "eklendi" kaydı yok: tetikleyiciden önceki üyelik, saklama süresi dolmuş kayıt ya da ofisler arası taşınmış satır
    assert.equal(historyMarksPrivileged([], 0), true);
    assert.equal(historyMarksPrivileged([row('member.role_changed', { from: 'viewer', to: 'agent' })], 1), true);
    // Başka ofiste düşürülmüş rol (satır taşınmış): kayıt başka ofisin olsa da görülür
    assert.equal(historyMarksPrivileged([row('member.added', { role: 'agent' }), row('member.role_changed', { from: 'admin', to: 'agent' })], 2), true);
    assert.equal(historyMarksPrivileged([row('member.added', { role: 'agent' }), row('member.role_changed', { from: 'agent', to: 'editor' })], 2), false);
  });

  test('MR-U05 kapalı varsayılan: bilinmeyen hedef rol ayrıcalıklı sayılır; bilinmeyen / boş seviye AAL2 değildir', () => {
    for (const targetRole of ['', 'superuser', 'Owner', 'ADMIN', undefined, null]) {
      assert.equal(memberResetDenial({ actorRole: 'admin', actorAal: 'aal2', targetRole }), 'owner_required', String(targetRole));
    }
    for (const actorAal of ['', 'AAL2', 'aal3', undefined, null, true]) {
      assert.equal(memberResetDenial({ actorRole: 'owner', actorAal, targetRole: 'admin' }), 'mfa_required', String(actorAal));
    }
    assert.equal(memberResetDenial({ actorRole: 'Owner', actorAal: 'aal2', targetRole: 'admin' }), 'owner_required');
    assert.ok(RESET_DENIAL_MESSAGE.owner_required && RESET_DENIAL_MESSAGE.mfa_required);
  });
});

/** Sahte kimlik sunucusu: çağrı sırasını kaydeder, istenen adımı düşürür */
function fake({ factors = ['f1', 'f2'], fail = {} } = {}) {
  const calls = [];
  const state = { factors: [...factors], passwordSet: null, flag: false, linkSent: false };
  const deps = {
    listFactorIds: async () => {
      calls.push('list');
      if (fail.list === 'throw') throw new Error('ağ');
      return fail.list ? { error: true } : { ids: [...state.factors] };
    },
    deleteFactor: async (_u, id) => {
      calls.push(`delete:${id}`);
      if (fail.delete === id) return { ok: false };
      if (fail.delete === 'throw') throw new Error('ağ');
      state.factors = state.factors.filter((f) => f !== id);
      return { ok: true };
    },
    requirePasswordChange: async () => {
      calls.push('flag');
      if (fail.flag) return { ok: false };
      state.flag = true;
      return { ok: true };
    },
    setPassword: async (_u, pw) => {
      calls.push('password');
      if (fail.password === 'throw') throw new Error('GİZLİ-HATA-METNİ');
      if (fail.password) return { ok: false };
      state.passwordSet = pw;
      return { ok: true };
    },
    generatePassword: () => 'Gecici-Sifre-9xQ2',
    sendRecoveryLink: async () => {
      calls.push('link');
      if (fail.link === 'throw') throw new Error('GİZLİ-HATA-METNİ');
      if (fail.link) return { ok: false };
      state.linkSent = true;
      return { ok: true };
    },
  };
  return { deps, calls, state };
}
const roles = { actorRole: 'owner', targetRole: 'admin', actorAal: 'aal2' };
const noSecret = (value) => assert.doesNotMatch(JSON.stringify(value), /Gecici-Sifre-9xQ2|GİZLİ-HATA-METNİ/);

describe('işlem adımları', () => {
  test('MR-U06 şifre sıfırlama: önce değiştirme zorunluluğu, sonra şifre, SONRA bağlantı; oturumlar iptal sayılır; şifre hiçbir yerde yok', () => {
    const f = fake();
    return performMemberReset(f.deps, { kind: 'password', userId: 'u' }).then((o) => {
      assert.deepEqual(f.calls, ['flag', 'password', 'link']);
      assert.equal(o.ok, true);
      assert.equal(f.state.passwordSet, 'Gecici-Sifre-9xQ2', 'şifre kimlik sunucusuna yazıldı');
      assert.equal('temporaryPassword' in o, false, 'sonuçta şifre alanı yok');
      assert.deepEqual([o.mfa, o.forceChange, o.password, o.recoveryEmail, o.sessions], ['not_requested', 'ok', 'ok', 'ok', 'revoked']);
      assert.equal(memberResetAuditAction(o), 'user.password_reset');
      noSecret([o, memberResetAuditMetadata(o, roles)]);
    });
  });

  test('MR-U07 doğrulama sıfırlama: bütün faktörler silinir, SONRA şifre yenilenir (oturumları kapatan adım)', async () => {
    const f = fake();
    const o = await performMemberReset(f.deps, { kind: 'mfa', userId: 'u' });
    assert.deepEqual(f.calls, ['list', 'delete:f1', 'delete:f2', 'flag', 'password', 'link']);
    assert.equal(o.ok, true);
    assert.deepEqual([o.mfa, o.mfaFactorsFound, o.mfaFactorsDeleted, o.password, o.sessions], ['ok', 2, 2, 'ok', 'revoked']);
    assert.equal('temporaryPassword' in o, false);
    noSecret(o);
    assert.equal(memberResetAuditAction(o), 'user.mfa_reset');
    const meta = memberResetAuditMetadata(o, roles);
    assert.deepEqual(meta, {
      kind: 'mfa',
      actor_role: 'owner',
      target_role: 'admin',
      target_was_privileged: false,
      actor_aal: 'aal2',
      mfa: 'ok',
      mfa_factors_found: 2,
      mfa_factors_deleted: 2,
      force_change: 'ok',
      password: 'ok',
      recovery_email: 'ok',
      sessions: 'revoked',
    });
    noSecret(meta);
  });

  test('MR-U08 YARIM DURUM gizlenmez: faktörler silindi ama şifre yenilenemedi → başarı YOK, oturumlar "iptal edilmedi", kurtarma adımı ve ayrı denetim olayı', async () => {
    for (const fail of [{ password: true }, { password: 'throw' }, { flag: true }]) {
      const f = fake({ fail });
      const o = await performMemberReset(f.deps, { kind: 'mfa', userId: 'u' });
      assert.equal(o.ok, false, JSON.stringify(fail));
      assert.equal(o.recoveryEmail, 'not_attempted', 'şifre yenilenmeden bağlantı gönderilmez');
      assert.ok(!f.calls.includes('link'));
      assert.equal(o.mfa, 'ok');
      assert.equal(o.mfaFactorsDeleted, 2);
      assert.equal(o.sessions, 'not_revoked');
      assert.match(o.error, /oturumları KAPATILAMADI/);
      assert.match(o.recovery, /Şifre belirleme bağlantısı gönder/);
      assert.equal(memberResetAuditAction(o), 'user.mfa_reset_incomplete');
      const meta = memberResetAuditMetadata(o, roles);
      assert.equal(meta.sessions, 'not_revoked');
      assert.equal(meta.password, fail.flag ? 'not_attempted' : 'failed');
      assert.equal(meta.force_change, fail.flag ? 'failed' : 'ok');
      noSecret([o, meta]);
    }
  });

  test('MR-U09 faktör adımı başarısız: liste okunamadı → hiçbir değişiklik; silme yarıda kaldı → şifreye DOKUNULMAZ, kısmi durum bildirilir', async () => {
    for (const list of [true, 'throw']) {
      const f = fake({ fail: { list } });
      const o = await performMemberReset(f.deps, { kind: 'mfa', userId: 'u' });
      assert.deepEqual(f.calls, ['list']);
      assert.deepEqual([o.ok, o.mfa, o.password, o.sessions], [false, 'failed', 'not_attempted', 'not_revoked']);
      assert.equal(memberResetAuditAction(o), 'user.mfa_reset_failed');
    }
    // İlk faktör silinemedi: hiçbir şey değişmedi
    let f = fake({ fail: { delete: 'f1' } });
    let o = await performMemberReset(f.deps, { kind: 'mfa', userId: 'u' });
    assert.deepEqual(f.calls, ['list', 'delete:f1']);
    assert.deepEqual([o.ok, o.mfaFactorsDeleted, o.password], [false, 0, 'not_attempted']);
    assert.match(o.error, /Hiçbir değişiklik yapılmadı/);
    assert.equal(memberResetAuditAction(o), 'user.mfa_reset_failed');
    // İkinci faktör silinemedi: bir faktör silinmiş, oturumlar açık → yarım durum olarak kaydedilir
    f = fake({ fail: { delete: 'f2' } });
    o = await performMemberReset(f.deps, { kind: 'mfa', userId: 'u' });
    assert.deepEqual(f.calls, ['list', 'delete:f1', 'delete:f2']);
    assert.deepEqual([o.ok, o.mfaFactorsFound, o.mfaFactorsDeleted, o.password, o.sessions], [false, 2, 1, 'not_attempted', 'not_revoked']);
    assert.match(o.error, /kısmen sıfırlandı/);
    assert.ok(o.recovery);
    assert.equal(memberResetAuditAction(o), 'user.mfa_reset_incomplete');
    // Faktörü olmayan kullanıcı: şifre de yenilenmez (bu işlem şifre sıfırlama değildir)
    f = fake({ factors: [] });
    o = await performMemberReset(f.deps, { kind: 'mfa', userId: 'u' });
    assert.deepEqual(f.calls, ['list']);
    assert.equal(o.ok, false);
    assert.match(o.error, /kurulu değil/);
  });

  test('MR-U10 şifre sıfırlamada başarısızlık: zorunluluk yazılamadıysa şifre DEĞİŞMEZ; şifre değişmediyse oturumlar iptal sayılmaz', async () => {
    let f = fake({ fail: { flag: true } });
    let o = await performMemberReset(f.deps, { kind: 'password', userId: 'u' });
    assert.deepEqual(f.calls, ['flag'], 'şifre çağrısı yapılmadı');
    assert.deepEqual([o.ok, o.forceChange, o.password, o.sessions, o.recoveryEmail], [false, 'failed', 'not_attempted', 'not_revoked', 'not_attempted']);
    assert.equal(memberResetAuditAction(o), 'user.password_reset_failed');
    f = fake({ fail: { password: true } });
    o = await performMemberReset(f.deps, { kind: 'password', userId: 'u' });
    assert.deepEqual([o.ok, o.forceChange, o.password, o.sessions, o.recoveryEmail], [false, 'ok', 'failed', 'not_revoked', 'not_attempted']);
    assert.deepEqual(f.calls, ['flag', 'password'], 'bağlantı gönderilmedi');
    assert.equal(o.recovery, null);
    noSecret(o);
  });

  test('MR-U16 bağlantı e-postası gönderilemedi: şifre yenilendi ve oturumlar kapandı ama başarı YOK; ayrı denetim olayı; sırlar sızmaz', async () => {
    for (const kind of ['password', 'mfa']) {
      for (const link of [true, 'throw']) {
        const f = fake({ fail: { link } });
        const o = await performMemberReset(f.deps, { kind, userId: 'u' });
        assert.equal(o.ok, false);
        assert.deepEqual([o.password, o.sessions, o.recoveryEmail], ['ok', 'revoked', 'failed']);
        assert.equal(f.calls.at(-1), 'link');
        assert.match(o.error, /bağlantısı e-postayla gönderilemedi/);
        assert.match(o.recovery, /Şifremi unuttum/);
        assert.equal(memberResetAuditAction(o), 'user.reset_link_failed');
        const meta = memberResetAuditMetadata(o, roles);
        assert.equal(meta.recovery_email, 'failed');
        noSecret([o, meta]);
      }
    }
  });
});

describe('eylem dosyası (src/app/actions/admin-users.ts)', () => {
  const src = read('src/app/actions/admin-users.ts');
  // Ortak yetki yolu (authorizeMemberReset) + bağlantı gönderici + sıfırlama gövdesi (G-SEC-11 M-3: yeniden gönderim de aynı yoldan)
  const body = src.slice(src.indexOf('async function authorizeMemberReset('), src.indexOf('export async function resetMemberPassword'));
  test('MR-U11 sıra: yetki → kendine uygulanamaz → bu ofisin üyesi → rol / AAL2 kuralı → service-role', () => {
    const order = [
      "requirePermission('users.manage')",
      'assertNotSelf(ctx, userId)',
      'loadMember(ctx, userId)',
      ".from('audit_logs')",
      'historyMarksPrivileged(history.data, history.count)',
      'memberResetDenial(roles)',
      'profile.is_super_admin',
      'isEmailConfigured()',
      'targetEmailFor(service, userId)',
      'filterDemoRecipients(',
      "action: 'user.reset_attempt'",
      'performMemberReset(',
      'service.auth.admin.updateUserById',
    ];
    const idx = order.map((s) => body.indexOf(s));
    assert.ok(
      idx.every((i) => i >= 0),
      `eksik adım: ${order[idx.indexOf(-1)]}`,
    );
    assert.deepEqual(
      [...idx].sort((a, b) => a - b),
      idx,
      'adımlar bu sırada olmalı',
    );
    // Doğrulama seviyesi oturumdan gelir; istemci girdisinden değil
    assert.match(body, /actorAal: ctx\.mfa\.aal/);
    assert.match(body, /actorRole: ctx\.role, targetRole: member\.role, actorAal: ctx\.mfa\.aal, targetWasPrivileged/);
    // Rol geçmişi bu ofise ve hedefe göre okunur; okunamazsa işlem yapılmaz; ret kararından önce hiçbir yazma yok
    const q = body.slice(body.indexOf(".from('audit_logs')"), body.indexOf('historyMarksPrivileged(history.data, history.count)'));
    assert.match(
      q,
      /\.select\('action, metadata', \{ count: 'exact' \}\)\n\s+\.eq\('target_type', 'user'\)\n\s+\.eq\('target_id', userId\)\n\s+\.in\('action', \[\.\.\.MEMBER_ROLE_AUDIT_ACTIONS\]\)/,
    );
    // Ofis süzgeci bilerek yok (satır başka ofise taşınıp rol orada düşürülmüş olabilir)
    assert.doesNotMatch(q, /organization_id/);
    assert.match(body, /if \(history\.error \|\| !history\.data\) throw new ActionError/);
    const beforeDenial = body.slice(0, body.indexOf('memberResetDenial(roles)'));
    assert.doesNotMatch(beforeDenial, /\.(update|insert|delete|upsert)\(|auth\.admin/);
  });
  test('MR-U12 iki eylem de ortak yoldan geçer; eski tek satırlık koruma bu eylemlerde tek başına kalmadı', () => {
    assert.ok(src.includes("return runAction(() => resetMember('password', userId), RESET_LINK_SENT.password);"));
    assert.ok(src.includes("return runAction(() => resetMember('mfa', userId), RESET_LINK_SENT.mfa);"));
    for (const name of ['resetMemberPassword', 'resetMemberMfa']) {
      const fn = src.slice(src.indexOf(`export async function ${name}(`)).split('\n}\n')[0];
      assert.equal(fn.split('\n').length, 2, `${name} yalnız ortak yolu çağırır`);
    }
    assert.equal((src.match(/auth\.admin\.updateUserById\(/g) ?? []).length, 1, 'şifre yazımı yalnız ortak yolda');
    assert.equal((src.match(/auth\.admin\.mfa\.deleteFactor\(/g) ?? []).length, 1, 'faktör silme yalnız ortak yolda');
  });
  test('MR-U13 başka ofis üyeliği / platform yöneticisi denetimi okunamazsa işlem yapılmaz (kapalı varsayılan)', () => {
    assert.match(body, /if \(orgsError \|\| profileError \|\| otherOrgs === null \|\| !profile\) throw new ActionError/);
    assert.match(body, /if \(otherOrgs > 0 \|\| profile\.is_super_admin\) \{\n\s+throw new ForbiddenError/);
    assert.ok(body.indexOf('profile.is_super_admin') < body.indexOf('performMemberReset('));
  });
  test('MR-U14 denetim kaydı: işlemi yapan ve hedef ayrı alanlarda; ret de kaydedilir; kayıt verisinde şifre yok', () => {
    assert.match(body, /action: 'user\.reset_denied',\n\s+actorId: ctx\.user\.id,\n\s+targetType: 'user',\n\s+targetId: userId,/);
    assert.match(
      body,
      /action: memberResetAuditAction\(outcome\),\n\s+actorId: ctx\.user\.id,\n\s+targetType: 'user',\n\s+targetId: userId,\n\s+metadata: memberResetAuditMetadata\(outcome, roles\),/,
    );
    assert.doesNotMatch(body, /metadata:[^\n]*(password|temporaryPassword)\b(?!_)/i);
    assert.doesNotMatch(src, /console\.(log|warn|error)\([^)]*(password|temporaryPassword)/i);
  });
  test('MR-U17 G-SEC-11 eylem: sonuçta şifre yok; e-posta yapılandırılmamışsa hiçbir değişiklik olmadan açık hata; bağlantı şifreden sonra', async () => {
    // Dönüş tipi ve değeri: yalnız adres (yönetici zaten listede görür); şifre yok
    assert.match(src, /async function resetMember\(kind: ResetKind, userId: string\): Promise<\{ email: string \}>/);
    assert.match(src, /export async function resetMemberPassword\(userId: string\): Promise<ActionResult<\{ email: string \}>>/);
    assert.match(src, /export async function resetMemberMfa\(userId: string\): Promise<ActionResult<\{ email: string \}>>/);
    assert.match(body, /return \{ email: targetEmail \};\n\}/);
    assert.doesNotMatch(body, /temporaryPassword/);
    // E-posta yoksa: geri alınamaz adımdan ve girişim kaydından ÖNCE açık hata (geçici şifreye dönülmez)
    assert.match(await turkceKaynak('src/app/actions/admin-users.ts'), /if \(!isEmailConfigured\(\)\) \{\n\s+throw new ActionError\(\(_, cevir\) => 'E-posta gönderimi yapılandırılmamış: [^']*Hiçbir değişiklik yapılmadı\.', 'email_not_configured'\);/);
    // Bağlantı: generateLink (recovery) + mevcut şifre sıfırlama e-postası; bağlantı ve jeton günlüğe girmez
    assert.match(body, /sendRecoveryLink: recoveryLinkSender\(service, targetEmail, origin, kind\),/);
    assert.match(src, /async function resetMember\(kind: ResetKind, userId: string\): Promise<\{ email: string \}> \{\n\s+const \{ ctx, service, roles, targetWasPrivileged, targetEmail, origin \} = await authorizeMemberReset\(kind, userId\);/);
    const link = src.slice(src.indexOf('function recoveryLinkSender('), src.indexOf('async function resetMember('));
    assert.match(link, /service\.auth\.admin\.generateLink\(\{ type: 'recovery', email: targetEmail \}\)/);
    assert.match(link, /sendPasswordResetEmail\(targetEmail, \{/);
    assert.match(link, /\/admin\/auth\/callback\?token_hash=/);
    assert.doesNotMatch(link, /console\.\w+\([^)]*(link|token|targetEmail)/i);
    // Atanan şifre gösterilmeyen rastgele değer (yalnız eski şifreyi ve oturumları geçersiz kılar)
    assert.match(body, /generatePassword: unknownPassword,/);
    assert.match(src, /function unknownPassword\(\): string \{\n\s+return `\$\{randomBytes\(32\)\.toString\('base64url'\)\}-aA1`;/);
  });

  test('MR-U18 ekran: üye menüsü şifre göstermez; sıfırlama bağlantı gönderir', async () => {
    const ui = await turkceKaynak('src/components/admin/users/member-controls.tsx');
    const menu = ui.slice(ui.indexOf('export function MemberMenu('), ui.indexOf('export function InviteActions('));
    assert.doesNotMatch(menu, /temporaryPassword|TemporaryPassword|setPassword|Geçici şifre|geçici şifre|select-all/);
    assert.match(menu, /Şifre belirleme bağlantısı gönder/);
    assert.match(menu, /onConfirm=\{\(\) => run\(\(\) => resetMemberPassword\(userId\)\)\}/);
    assert.match(menu, /onConfirm=\{\(\) => run\(\(\) => resetMemberMfa\(userId\)\)\}/);
  });

  test('MR-U19 M-3 bağlantıyı yeniden gönder: aynı yetki yolu baştan; yalnız bekleyen üye; şifre ve oturumlara dokunmaz; sıkı kayıt', () => {
    const fn = src.slice(src.indexOf('export async function resendMemberResetLink('));
    const steps = [
      "await authorizeMemberReset('link', userId)",
      ".select('password_change_required')",
      'if (!pending.password_change_required)',
      "recoveryLinkSender(service, targetEmail, origin, 'link')()",
      'logSecurityEventStrict(',
    ];
    const idx = steps.map((x) => fn.indexOf(x));
    assert.ok(idx.every((i) => i >= 0), `eksik: ${steps[idx.indexOf(-1)]}`);
    assert.deepEqual([...idx].sort((a, b) => a - b), idx);
    assert.doesNotMatch(fn, /updateUserById|deleteFactor|performMemberReset|password_change_required: (true|false)/);
    assert.match(fn, /action: sent\.ok \? 'user\.reset_link_resent' : 'user\.reset_link_failed'/);
    assert.match(fn, /if \(!sent\.ok\) throw new ActionError\(/);
    // Ekran: yalnız sıfırlama yetkisi olan ve şifre değişikliği bekleyen satırda
    const ui = read('src/components/admin/users/member-controls.tsx');
    assert.match(ui, /\{canReset && !canInvite && resetPending && status === 'active' && \(\n\s+<DropdownMenuItem onSelect=\{\(\) => void run\(\(\) => resendMemberResetLink\(userId\)\)\}>/);
    assert.match(read('src/app/admin/(panel)/kullanicilar/page.tsx'), /resetPending=\{Boolean\(m\.password_change_required\)\}/);
  });

  test('MR-U15 migration yok: bu düzeltme veritabanı dosyası eklemez', () => {
    const sql = [...readdirSync(new URL('../../supabase/pending/', import.meta.url)), ...readdirSync(new URL('../../supabase/migrations/', import.meta.url))];
    assert.equal(sql.filter((f) => /member.?reset|session.?revoke/i.test(f)).length, 0);
  });
});
