/** İlan videosu ve sanal turu: izin listesi, adres ayıklama, gömme adresi ve CSP. Ekran: tests/e2e/listing-embeds.spec.ts */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { contentSecurityPolicy, EMBED_ORIGINS } from '@/lib/csp';
import { propertyPatchSchema } from '@/modules/properties/admin';
import { EMBED_PATTERNS, embedRef, embedsTitle, listingEmbed } from '@/modules/properties/embeds';

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');
const YT = 'aB3_-xYz012';
const MP = 'SxQL3iGyoDo';

describe('ilan videosu ve sanal turu', () => {
  test('LV-01 izinli sitelerin bilinen adresleri tek bir kimliğe iner', () => {
    for (const u of [
      `https://www.youtube.com/watch?v=${YT}`, `http://youtube.com/watch?v=${YT}&t=90s&list=PLx`, `https://m.youtube.com/watch?app=desktop&v=${YT}`, `youtu.be/${YT}?si=izleme`,
      `https://www.youtube.com/shorts/${YT}`, `https://www.youtube.com/live/${YT}?feature=share`, `https://www.youtube.com/embed/${YT}`, `https://www.youtube-nocookie.com/embed/${YT}`, `  https://WWW.YouTube.com/watch?v=${YT}\n`, `youtube:${YT}`,
    ]) assert.equal(embedRef('video', u), `youtube:${YT}`, u);
    for (const [u, ref] of [
      ['https://vimeo.com/76979871', 'vimeo:76979871'], ['https://vimeo.com/76979871/8272103f6e', 'vimeo:76979871:8272103f6e'], ['https://player.vimeo.com/video/76979871?h=8272103f6e&dnt=1', 'vimeo:76979871:8272103f6e'],
      ['https://vimeo.com/manage/videos/76979871/8272103f6e', 'vimeo:76979871:8272103f6e'], ['https://vimeo.com/channels/staffpicks/76979871', 'vimeo:76979871'], ['https://vimeo.com/showcase/1234/video/76979871', 'vimeo:76979871'],
      ['https://vimeo.com/76979871?share=copy', 'vimeo:76979871'], ['vimeo:76979871:8272103f6e', 'vimeo:76979871:8272103f6e'],
    ]) assert.equal(embedRef('video', u), ref, u);
    for (const u of [`https://my.matterport.com/show/?m=${MP}`, `https://my.matterport.com/show?play=1&m=${MP}&brand=0`, `https://my.matterport.com/models/${MP}?section=media`, `https://matterport.com/discover/space/${MP}`, `https://discover.matterport.com/space/${MP}`, `https://discover.matterport.com/space/${MP}?utm=x`, `matterport:${MP}`]) assert.equal(embedRef('tour', u), `matterport:${MP}`, u);
  });

  test('LV-02 başka site, benzer alan adı, başka protokol, kod ve eksik kimlik reddedilir', () => {
    const bad = [
      '', '   ', 'video', 'https://example.com/watch?v=' + YT, `https://youtube.com.example.com/watch?v=${YT}`, `https://notyoutube.com/watch?v=${YT}`, `https://example.com/?u=https://www.youtube.com/watch?v=${YT}`,
      `https://www.youtube.com@example.com/watch?v=${YT}`, `https://ad:sifre@www.youtube.com/watch?v=${YT}`, `https://www.youtube.com:8443/watch?v=${YT}`, `javascript:alert(1)//youtu.be/${YT}`, `data:text/html,https://youtu.be/${YT}`, `ftp://youtu.be/${YT}`, `//example.com/${YT}`,
      `<iframe src="https://www.youtube.com/embed/${YT}"></iframe>`, 'https://www.youtube.com/watch', 'https://www.youtube.com/watch?v=kisa', `https://www.youtube.com/watch?v=${YT}x`, `https://www.youtube.com/watch?v=${YT}%22onload`, 'https://www.youtube.com/@kanal', `https://www.youtube.com/redirect?q=${YT}`,
      'https://www.youtube.com/embed/videoseries?list=PLx', 'https://www.youtube.com/embed/live_stream?channel=x', 'https://vimeo.com/kullanici', 'https://vimeo.com/showcase/1234', `https://vimeo.com/${'9'.repeat(13)}`, `https://my.matterport.com/show/?m=${MP}`, `youtube:${YT}:ek`, 'vimeo:1:ZZZZZZ', `https://youtu.be/${YT}?${'a'.repeat(500)}`,
    ];
    for (const u of bad) assert.equal(embedRef('video', u), null, u);
    for (const u of [`https://www.youtube.com/watch?v=${YT}`, 'https://my.matterport.com/show/', `https://my.matterport.com/show/?m=${MP}<`, `https://my.matterport.com.example.com/show/?m=${MP}`, `https://discover.matterport.com.example.com/space/${MP}`, 'https://discover.matterport.com/space/kisa', `https://discover.matterport.com/gallery/${MP}`, `https://my.matterport.com/space/${MP}`, `matterport:${MP}\n`]) assert.equal(embedRef('tour', u), null, u);
  });

  test('LV-03 gömme adresi kimlikten kurulur: çerezsiz YouTube, izlemesiz Vimeo; tanınmayan kayıt gösterilmez', () => {
    assert.deepEqual(listingEmbed('video', `youtube:${YT}`), { kind: 'video', provider: 'YouTube', host: 'www.youtube-nocookie.com', src: `https://www.youtube-nocookie.com/embed/${YT}?autoplay=1&rel=0`, page: `https://www.youtube.com/watch?v=${YT}` });
    assert.equal(listingEmbed('video', 'vimeo:76979871:8272103f6e').src, 'https://player.vimeo.com/video/76979871?h=8272103f6e&autoplay=1&dnt=1');
    assert.equal(listingEmbed('video', 'vimeo:76979871').src, 'https://player.vimeo.com/video/76979871?autoplay=1&dnt=1');
    assert.equal(listingEmbed('tour', `matterport:${MP}`).src, `https://my.matterport.com/show/?m=${MP}&play=1`);
    for (const r of [null, undefined, '', 'https://example.com', `matterport:${MP}`, 'youtube:"><script>', 'constructor:x']) assert.equal(listingEmbed('video', r), null, String(r));
    const [v, t] = [listingEmbed('video', `youtube:${YT}`), listingEmbed('tour', `matterport:${MP}`)];
    assert.deepEqual([[], [v], [t], [v, t]].map(embedsTitle), [null, 'Video', 'Sanal tur', 'Video ve sanal tur']);
    // Site kendi kaydından kurduğu adresi yine tanır
    for (const e of [v, t]) assert.ok(embedRef(e.kind, e.page) && embedRef(e.kind, e.src));
  });

  test('LV-04 kayıt şeması ham adresi saklamaz; boşaltma null, izinsiz adres alan hatasıdır', () => {
    assert.deepEqual(propertyPatchSchema.parse({ video_ref: `https://youtu.be/${YT}?si=izleme`, tour_ref: null }), { video_ref: `youtube:${YT}`, tour_ref: null });
    const bad = propertyPatchSchema.safeParse({ video_ref: 'https://example.com/x' });
    assert.deepEqual([bad.success, bad.error.issues[0].path[0], bad.error.issues[0].message], [false, 'video_ref', 'YouTube ya da Vimeo’daki bir videonun bağlantısını yapıştırın.']);
  });

  test('LV-05 CSP çerçeveyi yalnız gömme adreslerine açar; betik, bağlantı ve görsel izni genişlemez', () => {
    const csp = contentSecurityPolicy({ supabaseOrigins: ['https://a.supabase.co'], supabaseWildcard: false, development: false });
    const of = (n) => csp.split('; ').find((d) => d.startsWith(`${n} `)).split(' ').slice(1);
    assert.deepEqual(of('frame-src'), ["'self'", 'https://www.youtube-nocookie.com', 'https://player.vimeo.com', 'https://my.matterport.com']);
    for (const d of ['default-src', 'script-src', 'connect-src', 'img-src']) for (const o of Object.values(EMBED_ORIGINS)) assert.ok(!of(d).includes(o), `${d} ${o}`);
    for (const [k, r] of [['video', `youtube:${YT}`], ['video', 'vimeo:1'], ['tour', `matterport:${MP}`]]) assert.ok(of('frame-src').includes(new URL(listingEmbed(k, r).src).origin));
  });

  test('LV-06 panel, geçiş ve uygulama betiği aynı biçimi kabul eder', () => {
    for (const f of ['supabase/pending/20270624000001_listing_embeds.sql', 'supabase/ops/listing_embeds/03_apply.sql']) for (const p of Object.values(EMBED_PATTERNS)) assert.ok(read(f).includes(`'${p.source}'`), `${f}: ${p.source}`);
  });

  test('LV-07 kopyada video ve sanal tur yoktur', () => {
    assert.match(read('src/app/actions/admin-properties.ts'), /const omit = new Set\(\[[^\]]*'video_ref', 'tour_ref'/);
  });
});
