// WP-05: SEO P2/P3 — kendi adresi olmayan kiracı, site haritası ↔ noindex tutarlılığı, paylaşım üst verisi, JSON-LD düz metin
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../../", import.meta.url).pathname;
const read = (p) => readFileSync(root + p, "utf8");

const open = {
  indexable: true,
  active: true,
  preview: false,
  seo: { robots: "index" },
};

describe("WP-05 P2-1 kendi adresi olmayan kiracı", () => {
  test("W5-01 tenantBaseUrls: adresi olmayan kiracı varsayılan sitenin adresine düşer ve ownAddress=false döner (kanonik başka müşterinin)", async () => {
    const { tenantBaseUrls } = await import("@/platform/tenant/host");
    const r = tenantBaseUrls({
      slug: "ofis-b",
      isDefault: false,
      siteUrl: "https://varsayilan.example/",
      karayHosts: [],
    });
    assert.equal(r.siteBaseUrl, "https://varsayilan.example");
    assert.equal(r.ownAddress, false);
    assert.equal(
      tenantBaseUrls({
        slug: "a",
        isDefault: true,
        siteUrl: "https://varsayilan.example",
        karayHosts: [],
      }).ownAddress,
      true,
    );
    assert.equal(
      tenantBaseUrls({
        slug: "a",
        isDefault: false,
        primaryDomain: "ofis.example",
        siteUrl: "https://varsayilan.example",
        karayHosts: [],
      }).ownAddress,
      true,
    );
    assert.equal(
      tenantBaseUrls({
        slug: "a",
        isDefault: false,
        siteUrl: "https://varsayilan.example",
        platformRootDomain: "karays.example",
        karayHosts: [],
      }).siteBaseUrl,
      "https://a.karays.example",
    );
  });
  test("W5-02 siteNoindex: ownAddress=false siteyi kapatır; verilmezse / true ise önceki davranış korunur", async () => {
    const { siteNoindex } = await import("@/modules/seo/site-metadata");
    assert.equal(siteNoindex(open), false, "ownAddress verilmezse açık");
    assert.equal(siteNoindex({ ...open, ownAddress: true }), false);
    assert.equal(siteNoindex({ ...open, ownAddress: false }), true);
  });
  test("W5-03 siteListsSitemap: bakım, adressiz site ve ofis noindex ayarı haritayı boşaltır", async () => {
    const { siteListsSitemap } = await import("@/modules/seo/site-metadata");
    const base = { active: true, ownAddress: true, seo: { robots: "index" } };
    assert.equal(siteListsSitemap(base), true);
    assert.equal(siteListsSitemap({ ...base, active: false }), false);
    assert.equal(siteListsSitemap({ ...base, ownAddress: false }), false);
    assert.equal(
      siteListsSitemap({ ...base, seo: { robots: "noindex" } }),
      false,
    );
    assert.equal(
      siteListsSitemap({ active: true, seo: { robots: "index" } }),
      true,
      "ownAddress verilmezse açık",
    );
  });
  test("W5-04 buildSiteMetadata: adressiz kiracıda meta robots noindex, nofollow", async () => {
    const { buildSiteMetadata } = await import("@/modules/seo/site-metadata");
    const input = {
      settings: {
        display_name: "Ofis",
        description: null,
        service_area: null,
        favicon_url: null,
        og_image_url: null,
        google_site_verification: null,
        updated_at: "2026-01-01T00:00:00Z",
      },
      seo: { title: null, description: null, robots: "index" },
      baseUrl: "https://varsayilan.example",
      indexable: true,
      active: true,
      preview: false,
    };
    assert.equal(buildSiteMetadata(input).robots, undefined);
    assert.deepEqual(
      buildSiteMetadata({ ...input, ownAddress: false }).robots,
      { index: false, follow: false },
    );
  });
  test("W5-05 düzen, siteIsNoindex, sitemap ve robots.txt aynı ownAddress kararını (tenant.siteAddress) kullanır", () => {
    assert.match(
      read("src/app/t/[tenant]/layout.tsx"),
      /ownAddress: tenant\.siteAddress !== null,/,
    );
    assert.match(
      read("src/site-config/load.ts"),
      /ownAddress: tenant\.siteAddress !== null \}\)/,
    );
    const sm = read("src/app/t/[tenant]/site-haritasi-xml/route.ts");
    assert.match(
      sm,
      /siteListsSitemap\(\{ active: view\.status === 'active', ownAddress: tenant\.siteAddress !== null, seo: view\.config\.seo \}\)/,
    );
    assert.match(sm, /const urls = \(listed \? entries : \[\]\)/);
    const rb = read("src/app/t/[tenant]/robots.txt/route.ts");
    assert.match(
      rb,
      /isIndexable\(\) && siteListsSitemap\(\{ active: view\.status === 'active', ownAddress: tenant\.siteAddress !== null/,
    );
    assert.match(rb, /\.\.\.\(announceSitemap \?/);
  });
});

describe("WP-05 P3 paylaşım üst verisi ve JSON-LD", () => {
  test("W5-06 pageShare: sayfanın kendi başlığı, açıklaması, og:url ve paylaşım görseli; twitter aynı", async () => {
    const { pageShare } = await import("@/modules/seo/og");
    const tenant = {
      settings: {
        display_name: "Ofis",
        og_image_url: null,
        updated_at: "2026-01-01T00:00:00Z",
      },
    };
    const s = pageShare(tenant, {
      title: "Bölgeler",
      description: "Açıklama",
      path: "/bolgeler",
    });
    assert.equal(s.openGraph.title, "Bölgeler");
    assert.equal(s.openGraph.description, "Açıklama");
    assert.equal(s.openGraph.url, "/bolgeler");
    assert.equal(s.openGraph.siteName, "Ofis");
    assert.equal(s.openGraph.locale, "tr_TR");
    assert.equal(s.openGraph.images[0].width, 1200);
    assert.match(s.openGraph.images[0].url, /^\/og\?v=/);
    assert.equal(s.twitter.title, "Bölgeler");
    assert.deepEqual(s.twitter.images, s.openGraph.images);
  });
  test("W5-07 bölge, bölgeler, rehber, iletişim ve değerleme sayfaları pageShare kullanır", () => {
    for (const f of [
      "bolgeler/[slug]",
      "bolgeler",
      "blog",
      "iletisim",
      "degerleme",
    ]) {
      const src = read(`src/app/t/[tenant]/${f}/page.tsx`);
      assert.match(
        src,
        /\.\.\.pageShare\(tenant, \{ title, description, path/,
        f,
      );
    }
  });
  test("W5-08 listingJsonLdDescription: düz metin (Markdown / satır sonu yok), en çok 300 karakter; seoDescription önceliklidir", async () => {
    const { listingJsonLdDescription } =
      await import("@/modules/seo/jsonld-text");
    const d = listingJsonLdDescription(
      null,
      "## Başlık\n**Güney** cepheli\n- Asansör\n- Otopark " + "a ".repeat(300),
    );
    assert.doesNotMatch(d, /[#*\n]|^- /);
    assert.ok(d.startsWith("Başlık Güney cepheli Asansör Otopark"));
    assert.ok(d.length <= 300);
    assert.equal(listingJsonLdDescription("Özel", "Başka"), "Özel");
    assert.equal(listingJsonLdDescription(null, null), undefined);
    assert.equal(listingJsonLdDescription(null, "   "), undefined);
  });
  test("W5-09 jsonLdTelephone: uluslararası biçim (+90…); çevrilemeyen numara olduğu gibi", async () => {
    const { jsonLdTelephone } = await import("@/modules/seo/jsonld-text");
    assert.equal(jsonLdTelephone("0507 000 00 00"), "+905070000000");
    assert.equal(jsonLdTelephone("5070000000"), "+905070000000");
    assert.equal(jsonLdTelephone("+90 507 000 00 00"), "+905070000000");
    assert.equal(jsonLdTelephone("123"), "123");
  });
  test("W5-10 jsonld.ts bu yardımcıları kullanır", () => {
    const src = read("src/modules/seo/jsonld.ts");
    assert.match(src, /telephone: jsonLdTelephone\(s\.phone\)/);
    assert.match(
      src,
      /description: listingJsonLdDescription\(p\.seoDescription, p\.description\)/,
    );
  });
});
