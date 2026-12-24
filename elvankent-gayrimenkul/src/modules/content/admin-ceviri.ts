import 'server-only';
import { createHash } from 'node:crypto';
import { CEVIRI_SUTUNU, ceviriAlanlari, ceviriTablosuYok, type CeviriAlanlari, type CeviriTuru } from '@/modules/content/ceviri';
import type { OrgContext } from '@/platform/auth/session';
import { parseSiteConfig } from '@/site-config/schema';

/** Panel: içeriğin Türkçe metni ve kayıtlı İngilizcesi (oturum istemcisi, satır politikası geçerli) */
export interface KaynakMetin {
  intro: string | null;
  body: string | null;
  faqs: { q: string; a: string }[];
  /** Çevirinin dayandığı Türkçe metnin tamamı; özeti saklanır, değişince panelde uyarı çıkar */
  ozet: string;
}

const TABLO = {
  ilan: ['properties', 'title, description'],
  yazi: ['posts', 'title, excerpt, body'],
  sayfa: ['pages', 'title, body'],
  bolge: ['region_pages', 'intro, body, faqs'],
} as const satisfies Record<CeviriTuru, readonly [string, string]>;

export async function kaynakMetni(ctx: OrgContext, tur: CeviriTuru, id: string): Promise<KaynakMetin | null> {
  const [tablo, alanlar] = TABLO[tur];
  const { data } = await ctx.supabase.from(tablo).select(`organization_id, ${alanlar}`).eq('id', id).maybeSingle();
  const r = data as unknown as (Record<string, unknown> & { organization_id: string }) | null;
  if (!r || r.organization_id !== ctx.org.id) return null;
  const { intro, body, faqs } = ceviriAlanlari(r);
  return { intro: intro ?? null, body: body ?? null, faqs: faqs ?? [], ozet: JSON.stringify(Object.entries(r).filter(([k]) => k !== 'organization_id').sort(([a], [b]) => a.localeCompare(b))) };
}

/** Broşür: ilanın kayıtlı İngilizcesi (oturum istemcisi: yayında olmayan ilanda da). Başlık ve açıklamanın ikisi de yazılmadıysa null, Türkçe metin gösterilir */
export async function ilanCevirisi(ctx: OrgContext, id: string): Promise<{ title: string; description: string } | null> {
  const { data, error } = await ctx.supabase.from('content_translations').select('fields').eq('organization_id', ctx.org.id).eq(CEVIRI_SUTUNU.ilan, id).eq('locale', 'en').maybeSingle();
  if (error && !ceviriTablosuYok(error)) console.error('[ceviri] broşürde okunamadı', error.code);
  const { title, description } = ceviriAlanlari(data?.fields);
  return title && description ? { title, description } : null;
}

export interface CeviriPaneli {
  kaynak: KaynakMetin;
  kayit: CeviriAlanlari | null;
  /** Türkçe sorularla aynı sırada; İngilizcesi yazılmamış soru boş metindir */
  sorular: { tr: string; q: string; a: string }[];
  /** Türkçe metin çeviriden sonra değişti */
  eskidi: boolean;
}

/** İngilizce alanları gösterilecek mi: tablo var ve ofisin İngilizcesi yayında ya da taslakta açık. Aksi hâlde null (panel bugünkü gibi) */
export async function getCeviriPaneli(ctx: OrgContext, tur: CeviriTuru, id: string): Promise<CeviriPaneli | null> {
  const { data: site } = await ctx.supabase.from('site_configs').select('draft, published').eq('organization_id', ctx.org.id).maybeSingle();
  if (![site?.draft, site?.published].some((c) => parseSiteConfig(c).header.languages.includes('en'))) return null;
  const { data, error } = await ctx.supabase.from('content_translations').select('fields, source_hash').eq(CEVIRI_SUTUNU[tur], id).eq('locale', 'en').maybeSingle();
  if (error) {
    if (!ceviriTablosuYok(error)) console.error('[ceviri] panelde okunamadı', error.code);
    return null;
  }
  const kaynak = await kaynakMetni(ctx, tur, id);
  if (!kaynak) return null;
  const kayitli = (data?.fields as { faqs?: { q?: string; a?: string }[] } | undefined)?.faqs ?? [];
  const sorular = kaynak.faqs.map((f, i) => ({ tr: f.q, q: kayitli[i]?.q ?? '', a: kayitli[i]?.a ?? '' }));
  return { kaynak, sorular, kayit: data ? ceviriAlanlari(data.fields) : null, eskidi: Boolean(data) && data!.source_hash !== createHash('sha256').update(kaynak.ozet).digest('hex') };
}
