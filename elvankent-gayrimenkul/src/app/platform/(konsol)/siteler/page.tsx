import { getT } from "#i18n";
import { SITE_LISTESI_MODULLERI } from "@/i18n/panel-moduller";
import { KONSOL_DURUM } from "@/i18n/tr/konsol/durum";
import { KONSOL_KABUK } from "@/i18n/tr/konsol/kabuk";
import { KONSOL_SITELER } from "@/i18n/tr/konsol/siteler";
import Link from "@/components/common/intent-link";
import {
  ExternalLink,
  Globe,
  LayoutTemplate,
  Plus,
  Settings2,
} from "lucide-react";
import {
  AdminPageHeader,
  EmptyPanel,
  TableWrap,
  td,
  Th,
} from "@/components/panel/ui";
import { PanelSozluk } from "@/components/panel/panel-sozluk";
import { tasarimMetni } from "@/components/platform/site-wizard/tasarim-dili";
import { PreviewButton } from "@/components/site-editor/site-actions";
import { createSitePreviewLink } from "@/app/actions/site-builder";
import { SiteRowMenu } from "@/components/platform/site/site-row-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getFormat } from "@/hooks/use-format";
import { orgStatusLabels } from "@/modules/platform/queries";
import { siteStatusMeta } from "@/modules/platform/sites";
import { listPlatformSites } from "@/modules/platform/queries";
import { konsolBasligi, konsolDili } from "@/platform/auth/panel-dili";
import { requireSuperAdminPage } from "@/platform/auth/session";
import { THEMES } from "@/theme-engine/themes";
import type { ThemeId } from "@/site-config/schema";
import { publicEnv } from "@/lib/env";
import { serverEnv } from "@/lib/server-env";
import { tenantBaseUrls } from "@/platform/tenant/host";

export const generateMetadata = konsolBasligi(KONSOL_KABUK, "bolum.siteler");

/** Tüm kiracı web siteleri: durum, alan adı, tema, son yayın; her biri için Site Kontrol Merkezi */
export default async function SitesPage() {
  await konsolDili();
  const [t, d] = [getT(KONSOL_SITELER), getT(KONSOL_DURUM)];
  const [siteStatus, orgStatus] = [siteStatusMeta(d), orgStatusLabels(d)];
  const { formatRelativeDate } = getFormat();
  const temaAdi = (id: string) => tasarimMetni(`tema.${id}`, THEMES[id as ThemeId]?.name ?? id);
  const session = await requireSuperAdminPage();
  const sites = await listPlatformSites(session);
  // Kiracı çözümlemesiyle aynı kural (tenantBaseUrls): kendi adresi olmayan sitede bağlantı yok
  // (NEXT_PUBLIC_SITE_URL varsayılan kiracının — başka bir müşterinin — adresidir)
  const siteUrl = (s: (typeof sites)[number]) => {
    if (s.org_status !== "active") return null;
    const urls = tenantBaseUrls({
      primaryDomain: s.primary_domain,
      slug: s.slug,
      isDefault: s.is_default,
      siteUrl: publicEnv.siteUrl,
      platformRootDomain: serverEnv.platformRootDomain,
      karayHosts: [],
    });
    return urls.ownAddress ? urls.siteBaseUrl : null;
  };
  return (
    <>
      <AdminPageHeader
        title={getT(KONSOL_KABUK)("bolum.siteler")}
        description={t("aciklama")}
        actions={
          <>
          <Button asChild variant="outline">
            <Link href="/platform/siteler/tasarim-katalogu">{t("katalog")}</Link>
          </Button>
          <Button asChild>
            <Link href="/platform/siteler/yeni">
              <Plus /> {t("yeni")}
            </Link>
          </Button>
          </>
        }
      />
      {sites.length === 0 ? (
        <EmptyPanel
          icon={LayoutTemplate}
          title={t("bosBaslik")}
          description={t("bosAciklama")}
        />
      ) : (
        <PanelSozluk moduller={SITE_LISTESI_MODULLERI}>
          {/* Masaüstü: tablo */}
          <TableWrap caption={t("tablo")} zebra className="hidden rounded-2xl border border-border bg-surface shadow-xs md:block">
            <thead className="border-b border-border bg-surface-muted/50">
              <tr>
                <Th>{t("sutun.site")}</Th>
                <Th>{t("sutun.durum")}</Th>
                <Th>{t("sutun.alanAdi")}</Th>
                <Th>{t("sutun.tema")}</Th>
                <Th>{t("sutun.yayin")}</Th>
                <Th className="text-right">{t("sutun.islemler")}</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {sites.map((s) => {
                const status =
                  siteStatus[
                    (s.site_status as keyof typeof siteStatus) ?? "active"
                  ] ?? siteStatus.active;
                const org = orgStatus[s.org_status];
                const url = siteUrl(s);
                const domain = url ? new URL(url).host : null;
                return (
                  <tr key={s.organization_id}>
                    <td className={td}>
                      <Link
                        href={`/platform/siteler/${s.organization_id}`}
                        className="font-semibold hover:underline"
                      >
                        {s.name}
                      </Link>
                      <p className="text-[12.5px] text-muted-foreground">
                        {s.slug}
                      </p>
                    </td>
                    <td className={td}>
                      <div className="flex flex-wrap gap-1.5">
                        {s.org_status !== "active" && org ? (
                          <Badge variant={org.tone}>{org.label}</Badge>
                        ) : (
                          <Badge variant={status.tone}>{status.label}</Badge>
                        )}
                        {s.has_unpublished_changes && (
                          <Badge variant="info">{t("taslakVar")}</Badge>
                        )}
                      </div>
                    </td>
                    <td className={td}>
                      {domain ? (
                        <span className="inline-flex items-center gap-1.5">
                          <Globe
                            className="size-3.5 text-muted-foreground"
                            aria-hidden
                          />
                          {domain}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{s.org_status === "active" ? t("adresYok") : "—"}</span>
                      )}
                    </td>
                    <td className={td}>
                      {temaAdi(s.theme)}
                    </td>
                    <td className={td}>
                      {s.published_version > 0 ? (
                        <span>
                          {t("surum", { no: s.published_version })}
                          <span className="block text-[12.5px] text-muted-foreground">
                            {s.published_at
                              ? formatRelativeDate(s.published_at)
                              : ""}
                          </span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">
                          {t("varsayilan")}
                        </span>
                      )}
                    </td>
                    <td className={`${td} text-right`}>
                      <div className="flex justify-end gap-1.5">
                        {s.org_status === "active" && (
                          <PreviewButton action={createSitePreviewLink.bind(null, s.organization_id)} size="xs" label={t("onizle")} />
                        )}
                        <Button asChild size="xs">
                          <Link href={`/platform/siteler/${s.organization_id}`}>
                            <Settings2 /> {t("yonet")}
                          </Link>
                        </Button>
                        <SiteRowMenu
                          orgId={s.organization_id}
                          name={s.name}
                          siteUrl={url}
                        />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
          {/* Telefon: kartlar (yatay taşma yok) */}
          <ul className="space-y-3 md:hidden">
            {sites.map((s) => {
              const status =
                siteStatus[
                  (s.site_status as keyof typeof siteStatus) ?? "active"
                ] ?? siteStatus.active;
              const url = siteUrl(s);
              const domain = url ? new URL(url).host : null;
              return (
                <li
                  key={s.organization_id}
                  className="rounded-2xl border border-border bg-surface p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <Link
                        href={`/platform/siteler/${s.organization_id}`}
                        className="font-semibold hover:underline"
                      >
                        {s.name}
                      </Link>
                      <p className="truncate text-[12.5px] text-muted-foreground">
                        {domain ?? s.slug}
                      </p>
                    </div>
                    <Badge variant={status.tone}>{status.label}</Badge>
                  </div>
                  <p className="mt-2 text-[13px] text-muted-foreground">
                    {t(s.has_unpublished_changes ? "kartSatiriTaslak" : "kartSatiri", {
                      tema: temaAdi(s.theme),
                      surum: s.published_version > 0 ? t("surum", { no: s.published_version }) : t("varsayilan"),
                    })}
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button asChild size="sm">
                      <Link href={`/platform/siteler/${s.organization_id}`}>
                        <Settings2 /> {t("yonet")}
                      </Link>
                    </Button>
                    {s.org_status === "active" && (
                      <PreviewButton action={createSitePreviewLink.bind(null, s.organization_id)} size="sm" label={t("onizle")} />
                    )}
                    <SiteRowMenu
                      orgId={s.organization_id}
                      name={s.name}
                      siteUrl={url}
                      size="sm"
                    />
                  </div>
                </li>
              );
            })}
          </ul>
          <p className="mt-4 flex items-center gap-1.5 text-[12.5px] text-muted-foreground">
            <ExternalLink className="size-3.5" aria-hidden /> {t("onizlemeNotu")}
          </p>
        </PanelSozluk>
      )}
    </>
  );
}
