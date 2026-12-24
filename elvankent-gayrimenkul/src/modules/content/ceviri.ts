import 'server-only';
import { cache } from 'react';
import type { Locale } from '@/i18n/cekirdek';
import { cacheTags } from '@/lib/cache-tags';
import { isSupabaseConfigured } from '@/lib/env';
import { chunkIds, fetchAll } from '@/lib/supabase/fetch-all';
import { createPublicClient } from '@/lib/supabase/server';
import { ingilizceYayinda } from '@/modules/seo/diller';
import type { Tenant } from '@/platform/tenant/tenant';

/**
 * Ofis içeriğinin isteğe bağlı İngilizcesi (content_translations; bekleyen geçiş 20270617000001).
 *
 * Yalnız İngilizce sayfada, bir de İngilizcesi yayında olan ofisin Türkçe sayfasında (hreflang) okunur: öteki ofislerde ek sorgu
 * yoktur. Mevcut ilan ve içerik sorgularına EKLENMEZ: tablo yokken bütün site hata verirdi. Tablo yoksa ya da çeviri
 * yazılmamışsa Türkçe metin gösterilir.
 */
export type CeviriTuru = 'ilan' | 'yazi' | 'sayfa' | 'bolge';
export const CEVIRI_SUTUNU = { ilan: 'property_id', yazi: 'post_id', sayfa: 'page_id', bolge: 'region_page_id' } as const satisfies Record<CeviriTuru, string>;

/** `ceviri: 'en'` taşıyan içerik İngilizcedir; işaret yoksa ofisin Türkçe metnidir (bileşen `lang="tr"` yazar) */
export interface CeviriIsareti {
  ceviri?: 'en';
}
export interface CeviriAlanlari {
  title?: string;
  description?: string;
  excerpt?: string;
  intro?: string;
  body?: string;
  faqs?: { q: string; a: string }[];
}

const YOK = new Set(['42P01', 'PGRST205']);
export const ceviriTablosuYok = (error: { code?: string } | null | undefined): boolean => YOK.has(error?.code ?? '');

// Tablo henüz yoksa bir dakika yeniden sorulmaz (hata yanıtı veri önbelleğine girmez)
let yokSonu = 0;

const metin = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);

/** Kayıtlı JSON'dan yalnız bilinen ve doğru tipteki alanlar; İngilizcesi yazılmamış soru düşer */
export function ceviriAlanlari(raw: unknown): CeviriAlanlari {
  const f = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const faqs = Array.isArray(f.faqs) ? f.faqs.filter((x): x is { q: string; a: string } => Boolean(metin(x?.q) && metin(x?.a))).slice(0, 20) : [];
  return {
    title: metin(f.title),
    description: metin(f.description),
    excerpt: metin(f.excerpt),
    intro: metin(f.intro),
    body: metin(f.body),
    ...(faqs.length ? { faqs: faqs.map(({ q, a }) => ({ q, a })) } : {}),
  };
}

const client = (orgId: string, tur: CeviriTuru) => createPublicClient([tur === 'ilan' ? cacheTags.properties(orgId) : cacheTags.content(orgId)]);

/**
 * Kimliğe göre çeviriler (Türkçede boş; sorgu yapılmaz). `alan: 'title'` kart listesi içindir: uzun metinler taşınmaz.
 * Beklenmeyen hatada liste Türkçe gösterilir; `kati` (detay sayfası) hatayı iletir ki yarım sayfa önbelleğe girmesin.
 */
export async function ceviriler(orgId: string, tur: CeviriTuru, ids: readonly string[], dil: Locale, secenek: { alan?: 'title'; kati?: boolean } = {}): Promise<Map<string, CeviriAlanlari>> {
  const sonuc = new Map<string, CeviriAlanlari>();
  if (dil === 'tr' || !ids.length || !isSupabaseConfigured() || Date.now() < yokSonu) return sonuc;
  const sutun = CEVIRI_SUTUNU[tur];
  for (const parca of chunkIds(ids)) {
    const { data, error } = await client(orgId, tur)
      .from('content_translations')
      .select(secenek.alan ? `id:${sutun}, title:fields->>title` : `id:${sutun}, fields`)
      .eq('organization_id', orgId)
      .eq('locale', dil)
      .in(sutun, parca);
    if (error) {
      if (ceviriTablosuYok(error)) yokSonu = Date.now() + 60_000;
      else if (secenek.kati) throw new Error(`Çeviri yüklenemedi: ${error.message}`); // i18n-disi: yalnız sunucu günlüğü
      else console.error('[ceviri] okunamadı', error.code);
      return new Map();
    }
    for (const r of (data ?? []) as unknown as { id: string; title?: unknown; fields?: unknown }[]) sonuc.set(r.id, ceviriAlanlari(secenek.alan ? { title: r.title } : r.fields));
  }
  return sonuc;
}

/** Çevirisi olan içeriklerin kimlikleri (site haritası, liste sayfasının dizin kararı); İngilizcesi yayında olmayan ofiste boş */
export const cevrilmisKimlikler = cache(async (tenant: Tenant, tur: CeviriTuru): Promise<Set<string>> => {
  if (!ingilizceYayinda(tenant) || !isSupabaseConfigured() || Date.now() < yokSonu) return new Set();
  const sutun = CEVIRI_SUTUNU[tur];
  const { data, error } = await fetchAll((from, to) =>
    client(tenant.id, tur).from('content_translations').select(`id:${sutun}`).eq('organization_id', tenant.id).eq('locale', 'en').not(sutun, 'is', null).order(sutun).range(from, to),
  );
  if (error) {
    if (ceviriTablosuYok(error)) yokSonu = Date.now() + 60_000;
    else console.error('[ceviri] okunamadı', (error as { code?: string }).code);
    return new Set();
  }
  return new Set((data as unknown as { id: string }[]).map((r) => r.id));
});
