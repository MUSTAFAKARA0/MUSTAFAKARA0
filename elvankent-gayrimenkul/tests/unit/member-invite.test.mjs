/**
 * MIU-xx · G-4 ekip daveti: kaynak düzeyi değişmezler (davranış testleri: tests/security/member-invites.test.mjs,
 * tests/e2e/member-invite.spec.ts).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildMemberInviteEmail } from '../../src/modules/platform/invitations/email.ts';

const root = new URL('../../', import.meta.url).pathname;
const read = (p) => readFileSync(root + p, 'utf8');
/** Yorumlar çıkarılır: yalnız çalışan kod sınanır */
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
const INVITE = strip(read('src/modules/platform/invitations/member-invite.ts'));
const ACCEPT = strip(read('src/modules/platform/invitations/member-accept.ts'));
const USERS = strip(read('src/app/actions/admin-users.ts'));
const SQL = read('supabase/pending/20270405000001_member_invites.sql');
const fn = (name) => {
  const i = SQL.indexOf(`create or replace function public.${name}(`);
  assert.ok(i >= 0, name);
  return SQL.slice(i, SQL.indexOf('\n$$;\n', i));
};

describe('MIU-01 üye ekleme hesap tablosuna dokunmaz', () => {
  test('davet modülü hesap aramaz, hesap açmaz, üyelik yazmaz', () => {
    assert.doesNotMatch(INVITE, /auth\.admin|listUsers|createUser|from\('organization_members'\)|from\('profiles'\)/);
    assert.match(INVITE, /rpc\('org_member_invite_create'/);
  });

  test('createMember: yalnız davet açılır; eski yol ayrı fonksiyondadır ve yalnız memberAddMode "legacy" dediğinde çağrılır', () => {
    const create = USERS.slice(USERS.indexOf('export async function createMember('), USERS.indexOf('export async function resendPendingInvite('));
    assert.doesNotMatch(create, /auth\.admin|findUserIdByEmail|from\('organization_members'\)|temporaryPassword\(\)/);
    assert.match(
      create,
      /if \(\(await memberAddMode\(\)\) === 'invite'\) \{[\s\S]*?createMemberInvite\(ctx,[\s\S]*?return \{[^}]*awaitingAcceptance: true \};\s*\}\s*return createMemberLegacy\(ctx, input\);/,
    );
    // Yanıt e-postaya göre dallanmaz: tek dönüş, sabit alanlar
    assert.match(
      create,
      /return \{ temporaryPassword: null, existing: false, email: res\.email, invited: true, invitationSent: res\.sent, awaitingAcceptance: true \};/,
    );
    // Eski yol dışında üyelik satırı ekleyen kod yok
    const legacyAt = USERS.indexOf('async function createMemberLegacy(');
    const inserts = [...USERS.matchAll(/\.insert\(\{ organization_id: ctx\.org\.id, user_id/g)].map((m) => m.index);
    assert.equal(inserts.length, 1);
    assert.ok(inserts[0] > legacyAt);
    assert.equal([...USERS.matchAll(/createMemberLegacy\(/g)].length, 2);
  });

  test('kapalı başarısızlık: altyapı doğrulanamazsa üye ekleme reddedilir; eski yol yalnız işaretli, Vercel dışı test ortamında ve yalnız "fonksiyon yok" yanıtında', () => {
    assert.match(INVITE, /export const memberInviteInfraMissing = \(error: RpcError\) => error\?\.code === 'PGRST202';/);
    const mode = INVITE.slice(INVITE.indexOf('export async function memberAddMode('), INVITE.indexOf('async function deliver('));
    assert.match(
      mode,
      /if \(!error\) return 'invite';\s*if \(memberInviteInfraMissing\(error\) && legacyMemberAddAllowed\(\)\) return 'legacy';[\s\S]*?throw new ActionError\(/,
    );
    assert.equal([...mode.matchAll(/return 'legacy'/g)].length, 1);
    assert.match(
      INVITE,
      /export function legacyMemberAddAllowed\(\): boolean \{\s*return process\.env\.KARAY_LEGACY_SCHEMA_TEST === '1' && !process\.env\.VERCEL && !process\.env\.VERCEL_ENV;\s*\}/,
    );
    // Karar süreçte saklanmaz (bayat önbellek / geçici hata bir sonraki istekte yeniden sınanır)
    assert.doesNotMatch(INVITE, /infraSeen/);
    // İşaret yalnız CI'daki "eski şema" işinde verilir; başka hiçbir yapılandırmada yoktur
    const ci = read('../.github/workflows/elvankent-ci.yml');
    assert.equal([...ci.matchAll(/env_line KARAY_LEGACY_SCHEMA_TEST/g)].length, 1);
    assert.ok(ci.indexOf('env_line KARAY_LEGACY_SCHEMA_TEST 1') > ci.indexOf('database-legacy-schema:'));
    assert.ok(ci.indexOf('env_line KARAY_LEGACY_SCHEMA_TEST 1') < ci.indexOf('customer-legacy.spec.ts'));
    for (const f of ['.env.example', 'vercel.json', 'next.config.ts', 'playwright.config.ts']) {
      let text = '';
      try {
        text = read(f);
      } catch {
        continue;
      }
      assert.doesNotMatch(text, /KARAY_LEGACY_SCHEMA_TEST/, f);
    }
  });

  test('e-posta yapılandırılmamışsa davet açılmaz (geçici şifre yoluna düşülmez)', () => {
    for (const name of ['createMemberInvite', 'resendMemberInvite']) {
      const body = INVITE.slice(INVITE.indexOf(`export async function ${name}(`));
      assert.match(body.slice(0, 400), /requireEmail\(\);/, name);
    }
  });
});

describe('MIU-01b eski "daveti tekrar gönder" (hesabı etkinleşmemiş üye)', () => {
  test('sahip ve yönetici ayrımı sunucuda: yönetici başka yöneticinin davetini yeniden gönderemez', () => {
    const fn = USERS.slice(USERS.indexOf('export async function resendMemberInvitation('));
    assert.match(fn.slice(0, 700), /assertOwnerRules\(ctx, member\.role\);\s*assertPeerAdminRules\(ctx, member\.role\);\s*const res = await sendMemberInvitation/);
  });
});

describe('MIU-02 kabul: istemciden yalnız token, niyet ve şifre', () => {
  test('form alanları ve sabit yönlendirme', () => {
    const keys = [...new Set([...ACCEPT.matchAll(/formData\.get\('([a-z_]+)'\)/g)].map((m) => m[1]))].sort();
    assert.deepEqual(keys, ['code', 'confirm', 'intent', 'password']);
    const targets = [...ACCEPT.matchAll(/redirect\(([^)]*)\)/g)].map((m) => m[1]).sort();
    assert.deepEqual(targets, ["'/admin'", "'/admin/giris'", "`/admin/dogrulama?next=${encodeURIComponent('/admin'"]);
    assert.doesNotMatch(ACCEPT, /searchParams|safeNext|referer/);
  });

  test('açık onay: üyelik yalnız "accept" niyetiyle; mevcut hesap şifresi kalıcı olmayan istemciyle doğrulanır, oturum kabulden sonra açılır', () => {
    const declineAt = ACCEPT.indexOf("if (intent === 'decline')");
    const guardAt = ACCEPT.indexOf("if (intent !== 'accept') return");
    const probeAt = ACCEPT.indexOf('createAnonClient()');
    const acceptAt = ACCEPT.indexOf("rpc('member_invite_accept', { p_token_hash: hash, p_user: userId, p_ip_hash: ipHash, p_aal2: aal2 }");
    // İki adımlı doğrulama: kod geçici oturumda doğrulanmadan aal2 true olmaz
    assert.match(
      ACCEPT,
      /if \(v && !v\.error\) \{\s*verified = true;[\s\S]*?if \(!verified\) \{[\s\S]*?return \{\s*mfaRequired: true[\s\S]*?\}\s*aal2 = true;/,
    );
    assert.match(ACCEPT, /if \(factors\.length > 0 && totps\.length === 0\) \{[\s\S]*?return \{/);
    assert.equal([...ACCEPT.matchAll(/aal2 = true/g)].length, 1);
    const sessionAt = ACCEPT.indexOf('return openOfficeSession(');
    assert.ok(declineAt > 0 && declineAt < guardAt && guardAt < probeAt && probeAt < acceptAt && acceptAt < sessionAt);
    // Oturum istemcisi yalnız openOfficeSession içinde kullanılır
    assert.equal([...ACCEPT.matchAll(/createSessionClient\(\)/g)].length, 1);
    // Bu istekte açılan hesap, kabul başarısızsa silinir
    // Bu istekte açılan hesap yalnız kabul KESİN reddedildiyse silinir; yanıt alınamadıysa silinmez
    const lostAt = ACCEPT.indexOf('if (error || !claim) return { error: UNAVAILABLE };');
    const deleteAt = ACCEPT.indexOf('await service.auth.admin.deleteUser(userId)');
    assert.ok(lostAt > 0 && lostAt < deleteAt);
    // Kabul edilemeyecek hesaba şifre yazılmaz; geçici oturum yalnız yerel kapanır
    assert.ok(ACCEPT.indexOf('if (invite.accountId && !invite.acceptable) return') < ACCEPT.indexOf('updateUserById(invite.accountId'));
    assert.match(ACCEPT, /probe\.auth\.signOut\(\{ scope: 'local' \}\)/);
  });

  test('token ve şifre loglanmaz', () => {
    for (const code of [INVITE, ACCEPT]) {
      for (const m of code.matchAll(/console\.(log|info|warn|error)\(([^;]*)\);/g)) assert.doesNotMatch(m[2], /token|hash|password|sifre/i, m[0]);
    }
  });
});

describe('MIU-03 veritabanı: yalnız sunucu yazar, hesap varlığı dışarı sızmaz', () => {
  test('tablo istemciye kapalı; okuma sütun bazında ve token özeti hariç', () => {
    assert.match(SQL, /revoke all on table public\.organization_member_invites from public, anon, authenticated;/);
    const grant = /grant select \(([^)]*)\)\s+on public\.organization_member_invites to authenticated;/.exec(SQL)[1];
    assert.doesNotMatch(grant, /token_hash|accepted_user_id/);
    assert.equal([...SQL.matchAll(/create policy (\w+) on public\.organization_member_invites/g)].length, 1);
    assert.match(SQL, /for select to authenticated\s+using \(public\.is_super_admin\(\) or public\.has_org_permission\(organization_id, 'users\.manage'\)\);/);
  });

  test('davet fonksiyonları yalnız service_role; yardımcılar ve tetikleyici fonksiyonu kimseye açık değil', () => {
    const service = [
      'org_member_invite_create',
      'org_member_invite_resend',
      'org_member_invite_mark_sent',
      'org_member_invite_revoke',
      'member_invite_lookup',
      'member_invite_accept',
      'member_invite_decline',
    ];
    for (const name of service) {
      assert.match(
        SQL,
        new RegExp(
          `revoke all on function public\\.${name}\\([^)]*\\) from public, anon, authenticated;\\s*grant execute on function public\\.${name}\\([^)]*\\) to service_role;`,
        ),
        name,
      );
    }
    for (const name of [
      '_member_invite_actor_role',
      '_member_invite_seats_full',
      '_member_invite_send_blocked',
      '_member_invite_email_key',
      'organization_members_invite_guard',
      'organization_members_seat_guard',
    ]) {
      assert.match(SQL, new RegExp(`revoke all on function public\\.${name}\\([^)]*\\) from public, anon, authenticated, service_role;`), name);
    }
    assert.equal([...SQL.matchAll(/^create or replace function /gm)].length, 13);
    assert.equal([...SQL.matchAll(/security definer\s+set search_path = ''/g)].length, 13);
  });

  test('davet açma hesap tablosuna yalnız "bu ofisin üyesi mi" için bakar', () => {
    const create = fn('org_member_invite_create');
    assert.equal([...create.matchAll(/auth\.users/g)].length, 1);
    assert.match(
      create,
      /from public\.organization_members m join auth\.users u on u\.id = m\.user_id\s+where m\.organization_id = p_org and lower\(u\.email\) = v_email/,
    );
    assert.doesNotMatch(create, /profiles|is_super_admin/);
  });

  test('kabul: e-posta eşleşmesi, satır kilidi, başka ofis kuralı, tek kullanım', () => {
    const accept = fn('member_invite_accept');
    assert.match(accept, /where i\.token_hash = p_token_hash and i\.status = 'pending' and i\.expires_at > now\(\)\s+for update;/);
    assert.match(accept, /or v_email is distinct from v_inv\.email then\s+perform public\._invitation_log_failure\(p_ip_hash\);/);
    assert.match(accept, /m\.user_id = p_user and m\.organization_id <> v_inv\.organization_id/);
    assert.match(accept, /set status = 'accepted', accepted_at = now\(\), accepted_user_id = p_user/);
    // Kilit sırası: ofisin koltuk kilidi davet satırından önce; iki adımlı doğrulama veritabanında da aranır
    assert.ok(accept.indexOf('pg_advisory_xact_lock') < accept.indexOf('for update;'));
    assert.match(
      accept,
      /if not coalesce\(p_aal2, false\)\s+and exists \(select 1 from auth\.mfa_factors f where f\.user_id = p_user and f\.status = 'verified'\) then\s+return query select 'mfa_required'/,
    );
    assert.doesNotMatch(accept, /token_hash[^=]*,\s*jsonb|jsonb_build_object\([^)]*token/);
  });

  test('gönderim sınırları ve koltuk kuralı veritabanındadır', () => {
    const blocked = fn('_member_invite_send_blocked');
    assert.match(
      blocked,
      /interval '1 hour'\) >= 20[\s\S]*s\.organization_id = p_org and s\.email_key = public\._member_invite_email_key\(p_email\)[\s\S]*>= 3[\s\S]*count\(distinct s\.organization_id\)[\s\S]*s\.organization_id <> p_org and s\.email_key = public\._member_invite_email_key\(p_email\)[\s\S]*>= 5[\s\S]*interval '1 hour'\) >= 10/,
    );
    // IP bilinmiyorsa özet gönderilmez (tek ortak kova oluşmaz); IP yalnız ortak yardımcıdan okunur (S-10)
    assert.match(INVITE, /import \{ clientIp, UNKNOWN_CLIENT_IP \} from '@\/lib\/client-ip';/);
    assert.match(
      INVITE,
      /async function senderIpHash\(\): Promise<string \| null> \{\s+if \(clientIp\(await headers\(\)\) === UNKNOWN_CLIENT_IP\) return null;\s+return \(await getRequestFingerprint\(\)\)\.ipHash;\s+\}/,
    );
    assert.doesNotMatch(INVITE, /x-(?:vercel-)?forwarded-for|x-real-ip/i);
    assert.equal([...INVITE.matchAll(/p_ip_hash: await senderIpHash\(\)/g)].length, 2);
    for (const name of ['org_member_invite_create', 'org_member_invite_resend']) {
      const body = fn(name);
      assert.match(body, /if public\._member_invite_send_blocked\(p_org, v_(inv\.)?email, p_ip_hash\) then\s+raise exception 'rate_limited'/, name);
      assert.match(body, /insert into public\.organization_member_invite_sends/, name);
      assert.ok(body.indexOf('pg_advisory_xact_lock') < body.indexOf('_member_invite_seats_full'), name);
    }
    assert.match(SQL, /revoke all on table public\.organization_member_invite_sends from public, anon, authenticated;/);
    assert.doesNotMatch(SQL, /create policy \w+ on public\.organization_member_invite_sends/);
    assert.match(
      fn('organization_members_seat_guard'),
      /if new\.status = 'active' and \(tg_op = 'INSERT' or old\.status <> 'active'\)\s+and public\._member_invite_seats_full\(new\.organization_id\) then\s+raise exception 'plan_limit_users'/,
    );
    assert.match(SQL, /create trigger zy_organization_members_seat_guard\s+before insert or update on public\.organization_members/);
  });

  test('denetim kayıtlarına token özeti yazılmaz', () => {
    for (const m of SQL.matchAll(/insert into public\.audit_logs[\s\S]*?;/g)) assert.doesNotMatch(m[0], /token/, m[0].slice(0, 80));
  });
});

describe('MIU-04 davet e-postası', () => {
  test('bağlantı yalnız gövdede; konu ve metin hesabın varlığına göre değişmez', () => {
    const link = 'https://ofis.example.com/admin/davet#t=' + 'a'.repeat(43);
    const mail = buildMemberInviteEmail({ organizationName: 'Deneme <Ofis>', roleLabel: 'Danışman', link, expiresAt: '2027-01-01T10:00:00Z' });
    assert.ok(!mail.subject.includes('http') && !mail.subject.includes('#t='));
    assert.ok(mail.text.includes(link) && mail.html.includes(link));
    assert.ok(mail.html.includes('Deneme &lt;Ofis&gt;') && !mail.html.includes('Deneme <Ofis>'));
    // Tek imza: hesap durumu parametresi yok
    assert.match(
      read('src/modules/platform/invitations/email.ts'),
      /export function buildMemberInviteEmail\(input: \{ organizationName: string; roleLabel: string; link: string; expiresAt: string \}, locale: Locale = 'tr'\)/,
    );
  });
});
