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
    assert.match(sm, /const entries = listed \? await siteEntries\(tenant\.id, pageOn\) : \[\];/);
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

describe("WP-05 M1 adressiz kiracıda kanonik / og:url / JSON-LD adresi", () => {
  const settings = {
    display_name: "Ofis",
    og_image_url: null,
    updated_at: "2026-01-01T00:00:00Z",
  };
  const own = { settings, siteAddress: "https://ofis.example" };
  const bare = { settings, siteAddress: null };

  test("W5-11 pageCanonical / shareUrl: adressizda yazılmaz; adreslide değişmez", async () => {
    const { pageCanonical, shareUrl } = await import("@/modules/seo/og");
    assert.deepEqual(pageCanonical(own, "/iletisim"), {
      alternates: { canonical: "/iletisim" },
    });
    assert.deepEqual(pageCanonical(bare, "/iletisim"), {});
    assert.equal(shareUrl(own, "/iletisim"), "/iletisim");
    assert.equal(shareUrl(bare, "/iletisim"), undefined);
  });
  test("W5-12 pageShare: adressizda og:url anahtarı yok; adreslide var; önizlemede önizleme görseli", async () => {
    const { pageShare } = await import("@/modules/seo/og");
    assert.equal(
      "url" in pageShare(bare, { title: "T", path: "/x" }).openGraph,
      false,
    );
    assert.equal(
      pageShare(own, { title: "T", path: "/x" }).openGraph.url,
      "/x",
    );
    assert.doesNotMatch(
      pageShare(own, { title: "T", path: "/x" }).openGraph.images[0].url,
      /onizleme=1/,
    );
    assert.match(
      pageShare(own, { title: "T", path: "/x" }, true).openGraph.images[0].url,
      /&onizleme=1$/,
    );
  });
  test("W5-13 jsonLdUrl: adressizda kiracının göreli yolu (başka müşterinin alan adı yok); adreslide baseUrl", async () => {
    const { jsonLdUrl } = await import("@/modules/seo/jsonld-text");
    assert.equal(
      jsonLdUrl(
        { baseUrl: "https://baska.example", siteAddress: null },
        "/ilan/x",
      ),
      "/ilan/x",
    );
    assert.equal(
      jsonLdUrl({ baseUrl: "https://baska.example", siteAddress: null }, "x"),
      "/x",
    );
    assert.equal(
      jsonLdUrl(
        {
          baseUrl: "https://ofis.example",
          siteAddress: "https://ofis.example",
        },
        "/ilan/x",
      ),
      "https://ofis.example/ilan/x",
    );
  });
  test('W5-14 kiracı sayfalarında doğrudan "alternates: { canonical" yok (pageCanonical kullanılır); og url shareUrl ile', () => {
    const files = [
      "[slug]",
      "karsilastir",
      "ilan/[slug]",
      "blog/[slug]",
      "blog",
      "favoriler",
      "iletisim",
      "degerleme",
      "bolgeler/[slug]",
      "bolgeler",
    ].map((f) => `src/app/t/[tenant]/${f}/page.tsx`);
    files.push(
      "src/app/t/[tenant]/page.tsx",
      "src/components/content/content-page.tsx",
    );
    for (const f of files) {
      const src = read(f);
      assert.doesNotMatch(src, /alternates:\s*\{\s*canonical/, f);
      assert.match(src, /pageCanonical\(tenant, /, f);
    }
    for (const f of ["[slug]", "ilan/[slug]", "blog/[slug]"])
      assert.match(
        read(`src/app/t/[tenant]/${f}/page.tsx`),
        /url: shareUrl\(tenant, /,
        f,
      );
    assert.doesNotMatch(
      read("src/modules/seo/jsonld.ts"),
      /import \{ tenantUrl/,
    );
  });
});

describe("WP-05 M2 paylaşım başlığı çözülmüş SEO başlığını izler", () => {
  const meta = () => ({
    title: "Varsayılan",
    description: "Varsayılan açıklama",
    openGraph: {
      type: "website",
      title: "Varsayılan",
      description: "Varsayılan açıklama",
      url: "/x",
      images: [{ url: "/og" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "Varsayılan",
      description: "Varsayılan açıklama",
      images: [{ url: "/og" }],
    },
  });
  test("W5-15 yalnız seoTitle/seoDescription: og ve twitter onu izler, görsel/url korunur", async () => {
    const { applyPageSeo } = await import("@/modules/seo/page-seo");
    const r = applyPageSeo(
      { seoTitle: "SEO başlık", seoDescription: "SEO açıklama" },
      meta(),
    );
    assert.equal(r.title, "SEO başlık");
    for (const k of ["openGraph", "twitter"]) {
      assert.equal(r[k].title, "SEO başlık", k);
      assert.equal(r[k].description, "SEO açıklama", k);
      assert.deepEqual(r[k].images, [{ url: "/og" }], k);
    }
    assert.equal(r.openGraph.url, "/x");
  });
  test("W5-16 öncelik ogTitle > seoTitle > varsayılan (açıklama için aynı); twitter da aynı", async () => {
    const { applyPageSeo } = await import("@/modules/seo/page-seo");
    const r = applyPageSeo(
      { seoTitle: "S", ogTitle: "O", seoDescription: "SD" },
      meta(),
    );
    assert.equal(r.openGraph.title, "O");
    assert.equal(r.twitter.title, "O");
    assert.equal(r.openGraph.description, "SD");
    const d = applyPageSeo({ ogDescription: "OD" }, meta());
    assert.equal(d.openGraph.title, "Varsayılan");
    assert.equal(d.openGraph.description, "OD");
    assert.equal(d.twitter.description, "OD");
    assert.deepEqual(applyPageSeo({}, meta()).openGraph, meta().openGraph);
    assert.equal(applyPageSeo(undefined, meta()).title, "Varsayılan");
  });
  test("W5-17 sayfa openGraph vermemişse yalnız seo alanları paylaşım nesnesi YAZMAZ (düzen mirası); ogTitle yazar", async () => {
    const { applyPageSeo } = await import("@/modules/seo/page-seo");
    const bare = { title: "V" };
    const a = applyPageSeo({ seoTitle: "S" }, bare);
    assert.equal("openGraph" in a, false);
    assert.equal("twitter" in a, false);
    assert.equal(applyPageSeo({ ogTitle: "O" }, bare).openGraph.title, "O");
  });
  test("W5-18 pages.ts applyPageSeo'yu page-seo.ts'den yeniden dışa aktarır", () => {
    assert.match(
      read("src/site-config/pages.ts"),
      /export \{ applyPageSeo \} from '@\/modules\/seo\/page-seo';/,
    );
  });
});

describe('WP-05 M1b adressiz kiracıda paylaşım görseli ve "sızıntı yok"', () => {
  const DEFAULT_HOST = "varsayilan-musteri.example";
  const settings = {
    display_name: "Adressiz Ofis",
    description: "Açıklama",
    service_area: null,
    favicon_url: null,
    og_image_url: null,
    google_site_verification: null,
    updated_at: "2026-01-01T00:00:00Z",
    address_line: null,
    address_city: null,
    logo_url: null,
    opening_hours: null,
    office_latitude: null,
    office_longitude: null,
    phone: "0507 000 00 00",
    email: null,
    tagline: null,
    legal_name: null,
    address_district: null,
    postal_code: null,
    service_area_x: null,
    instagram_url: null,
    facebook_url: null,
    x_url: null,
    youtube_url: null,
    linkedin_url: null,
    tiktok_url: null,
  };
  const bare = {
    baseUrl: `https://${DEFAULT_HOST}`,
    siteAddress: null,
    settings,
  };
  const own = {
    baseUrl: "https://ofis.example",
    siteAddress: "https://ofis.example",
    settings,
  };
  const meta = (t) => ({
    settings: t.settings,
    seo: { title: null, description: null, robots: "index" },
    baseUrl: t.baseUrl,
    indexable: true,
    active: true,
    preview: false,
    ownAddress: t.siteAddress !== null,
  });
  const property = {
    slug: "x",
    title: "İlan",
    description: "Açıklama",
    seoDescription: null,
    publishedAt: "2026-01-01",
    createdAt: "2026-01-01",
    updatedAt: "2026-01-02",
    images: [],
    referenceNo: "R1",
    listingType: "sale",
    category: "konut",
    typeSlug: "daire",
    status: "published",
    price: 100,
    currency: "TRY",
    grossM2: null,
    roomCount: null,
    livingRoomCount: null,
    bathroomCount: null,
    locationPrecision: "approx",
    latitude: null,
    longitude: null,
    neighborhoodName: "M",
    districtName: "D",
    cityName: "C",
  };

  test("W5-19 shareImages: adressizde göreli görsel düşer, mutlak (kiracının kendi deposu) kalır; adreslide aynen", async () => {
    const { shareImages } = await import("@/modules/seo/og");
    const rel = { url: "/og?v=1" };
    const abs = { url: "https://depo.example/og.jpg" };
    assert.equal(shareImages(false, [rel]), undefined);
    assert.deepEqual(shareImages(false, [rel, abs]), [abs]);
    assert.deepEqual(shareImages(true, [rel, abs]), [rel, abs]);
  });
  test("W5-20 buildSiteMetadata: adressizde og/twitter görseli, manifest ve otomatik simge yazılmaz; adreslide aynen", async () => {
    const { buildSiteMetadata } = await import("@/modules/seo/site-metadata");
    const b = buildSiteMetadata(meta(bare));
    assert.equal(b.openGraph.images, undefined);
    assert.equal(b.twitter.images, undefined);
    assert.equal("manifest" in b, false);
    assert.equal("icons" in b, false);
    const o = buildSiteMetadata(meta(own));
    assert.match(o.openGraph.images[0].url, /^\/og\?v=/);
    assert.match(o.twitter.images[0].url, /^\/og\?v=/);
    assert.equal(o.manifest, "/manifest.webmanifest");
    assert.equal(o.icons.icon.url, "/site-icon");
    const custom = buildSiteMetadata({
      ...meta(bare),
      settings: { ...settings, og_image_url: "https://depo.example/og.jpg" },
    });
    assert.ok(
      custom.openGraph.images === undefined ||
        custom.openGraph.images.every((i) => /^https?:/.test(i.url)),
      "mutlak görsel varsa yalnız mutlak",
    );
  });
  test("W5-21 SIZINTI YOK: adressiz kiracı için üretilen tüm adresler varsayılan kiracının alan adını içermez ve göreli adres bırakmaz", async () => {
    const { buildSiteMetadata, siteListsSitemap, siteNoindex } =
      await import("@/modules/seo/site-metadata");
    const { pageCanonical, pageShare, shareUrl, shareImages, listingOgImage } =
      await import("@/modules/seo/og");
    const {
      organizationJsonLd,
      websiteJsonLd,
      breadcrumbJsonLd,
      listingJsonLd,
      articleJsonLd,
    } = await import("@/modules/seo/jsonld");

    const layout = { ...buildSiteMetadata(meta(bare)) };
    delete layout.metadataBase;
    const page = {
      ...pageCanonical(bare, "/iletisim"),
      ...pageShare(bare, { title: "T", description: "D", path: "/iletisim" }),
      og: shareImages(false, [
        listingOgImage({ slug: "x", title: "İlan", updatedAt: "2026-01-01" }),
      ]),
      ogUrl: shareUrl(bare, "/ilan/x"),
    };
    const jsonld = [
      organizationJsonLd(bare),
      websiteJsonLd(bare),
      breadcrumbJsonLd(bare, [
        { name: "Ana sayfa", path: "/" },
        { name: "İlan", path: "/ilan/x" },
      ]),
      listingJsonLd(bare, property),
      articleJsonLd(bare, {
        slug: "y",
        title: "Y",
        excerpt: null,
        publishedAt: "2026-01-01",
        updatedAt: "2026-01-01",
        imageUrl: null,
      }),
    ];

    // 1) Üst veri: hiçbir adres alanı göreli kalmaz (göreli adres metadataBase ile varsayılan kiracının alan adına çözülürdü)
    const ADDRESS_KEYS = new Set([
      "url",
      "canonical",
      "manifest",
      "icon",
      "apple",
      "images",
      "og",
      "ogUrl",
    ]);
    const offenders = [];
    const walk = (v, key = "") => {
      if (typeof v === "string") {
        if (ADDRESS_KEYS.has(key) && v.startsWith("/"))
          offenders.push(`${key}=${v}`);
        return;
      }
      if (Array.isArray(v)) return v.forEach((x) => walk(x, key));
      if (v && typeof v === "object")
        for (const [k, x] of Object.entries(v))
          walk(
            x,
            ADDRESS_KEYS.has(key) &&
              !ADDRESS_KEYS.has(k) &&
              ["images", "icon", "apple"].includes(key)
              ? key
              : k,
          );
    };
    walk({ layout, page });
    assert.deepEqual(
      offenders,
      [],
      `göreli adres kalmış: ${offenders.join(", ")}`,
    );
    assert.equal(page.alternates, undefined, "canonical yok");
    assert.equal("url" in page.openGraph, false, "og:url yok");
    assert.equal(page.openGraph.images, undefined, "og:image yok");
    assert.equal(page.twitter.images, undefined, "twitter:image yok");

    // 2) JSON-LD: varsayılan kiracının alan adı hiçbir @id / url / image alanında yok
    assert.doesNotMatch(
      JSON.stringify(jsonld),
      new RegExp(DEFAULT_HOST.replace(/\./g, "\\.")),
    );
    assert.equal(jsonld[0]["@id"], "/#organization");
    assert.equal(jsonld[3].url, "/ilan/x");

    // 3) Site noindex, sitemap boş, robots.txt Sitemap satırı yok
    assert.equal(
      siteNoindex({
        indexable: true,
        active: true,
        preview: false,
        seo: { robots: "index" },
        ownAddress: false,
      }),
      true,
    );
    assert.equal(layout.robots.index, false);
    assert.equal(
      siteListsSitemap({
        active: true,
        ownAddress: false,
        seo: { robots: "index" },
      }),
      false,
    );
    const sitemap = read("src/app/t/[tenant]/site-haritasi-xml/route.ts");
    assert.match(sitemap, /const entries = listed \? await siteEntries\(tenant\.id, pageOn\) : \[\];/);
    const robots = read("src/app/t/[tenant]/robots.txt/route.ts");
    assert.match(
      robots,
      /announceSitemap = isIndexable\(\) && siteListsSitemap\(/,
    );
    assert.match(
      robots,
      /\.\.\.\(announceSitemap \? \[`Sitemap: \$\{tenantUrl\(tenant, '\/sitemap\.xml'\)\}`/,
    );
  });
  test("W5-22 sayfa paylaşım görselleri shareImages ile (kaynak denetimi)", () => {
    for (const f of ["[slug]", "ilan/[slug]", "blog/[slug]"])
      assert.match(
        read(`src/app/t/[tenant]/${f}/page.tsx`),
        /images: shareImages\(tenant\.siteAddress !== null, \[og\]\)/,
        f,
      );
    assert.doesNotMatch(
      read("src/app/t/[tenant]/blog/[slug]/page.tsx"),
      /images: \[og\]/,
    );
  });
});
