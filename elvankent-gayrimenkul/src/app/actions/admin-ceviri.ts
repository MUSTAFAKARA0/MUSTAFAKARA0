'use server';

import { createHash } from 'node:crypto';
import { updateTag } from 'next/cache';
import { z } from 'zod';
import { cacheTags } from '@/lib/cache-tags';
import { isUuid } from '@/lib/utils';
import { kaynakMetni } from '@/modules/content/admin-ceviri';
import { CEVIRI_SUTUNU, ceviriTablosuYok, type CeviriTuru } from '@/modules/content/ceviri';
import { ActionError, assertNoDbError, NotFoundError, runAction, type ActionResult } from '@/platform/actions';
import { requirePermission } from '@/platform/auth/session';

/**
 * Ofis içeriğinin isteğe bağlı İngilizcesini kaydeder. Bütün alanlar boşsa çeviri silinir ve site Türkçe metne döner.
 * Yetki içeriğin kendisiyle aynıdır (ilan: properties.update, ötekiler: content.manage); asıl karar satır politikasındadır.
 */
const satir = (min: number, max: number, ad: string) =>
  z
    .string()
    .transform((v) => v.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim())
    .pipe(z.string().min(min, { error: `${ad} en az ${min} karakter olmalıdır.` }).max(max, { error: `${ad} en fazla ${max} karakter olabilir.` }));
const uzun = (min: number, max: number, ad: string) =>
  z
    .string()
    .transform((v) => v.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim())
    .pipe(z.string().min(min, { error: `${ad} en az ${min} karakter olmalıdır.` }).max(max, { error: `${ad} en fazla ${max.toLocaleString('tr-TR')} karakter olabilir.` }));

const soru = z.object({ q: satir(0, 300, 'Soru'), a: satir(0, 2000, 'Yanıt') });

const SEMA = {
  ilan: z.object({ title: satir(3, 120, 'İngilizce başlık'), description: uzun(20, 10_000, 'İngilizce açıklama') }),
  yazi: z.object({ title: satir(3, 140, 'İngilizce başlık'), excerpt: satir(0, 300, 'İngilizce özet'), body: uzun(20, 50_000, 'İngilizce içerik') }),
  sayfa: z.object({ title: satir(2, 120, 'İngilizce başlık'), body: uzun(20, 60_000, 'İngilizce içerik') }),
  bolge: z.object({ intro: satir(0, 600, 'İngilizce giriş metni'), body: uzun(0, 20_000, 'İngilizce bölge rehberi'), faqs: z.array(soru).max(20) }),
} as const;

export type CeviriGirdisi = { title?: string; description?: string; excerpt?: string; intro?: string; body?: string; faqs?: { q: string; a: string }[] };

const bos = (g: CeviriGirdisi) => ![g.title, g.description, g.excerpt, g.intro, g.body, ...(g.faqs ?? []).flatMap((f) => [f.q, f.a])].some((v) => v?.trim());

export async function saveTranslation(tur: CeviriTuru, id: string, girdi: CeviriGirdisi): Promise<ActionResult<{ silindi: boolean }>> {
  return runAction(async () => {
    if (!(tur in SEMA) || !isUuid(id)) throw new NotFoundError('İçerik bulunamadı.');
    const ctx = await requirePermission(tur === 'ilan' ? 'properties.update' : 'content.manage');
    const kaynak = await kaynakMetni(ctx, tur, id);
    if (!kaynak) throw new NotFoundError('İçerik bulunamadı veya erişim yetkiniz yok.');
    const sutun = CEVIRI_SUTUNU[tur];
    const silinecek = bos(girdi);
    let error: { code?: string } | null;
    if (silinecek) {
      ({ error } = await ctx.supabase.from('content_translations').delete().eq(sutun, id).eq('locale', 'en'));
    } else {
      const v: CeviriGirdisi = SEMA[tur].parse(girdi);
      if (v.faqs) {
        if (v.faqs.some((f) => Boolean(f.q) !== Boolean(f.a))) throw new ActionError('Sorunun İngilizcesini yazdıysanız yanıtını da yazın.');
        // Türkçe sorularla sıra eşliği korunur: boş çift saklanır, sitede görünmez
        if (!v.faqs.some((f) => f.q)) v.faqs = [];
      }
      // Türkçesi olan bölümün İngilizcesi boş kalırsa İngilizce sayfada o bölüm kaybolurdu
      if (tur === 'bolge') {
        if (kaynak.intro && !v.intro) throw new ActionError('Giriş metninin İngilizcesini de yazın.');
        if (kaynak.body && !v.body) throw new ActionError('Bölge rehberinin İngilizcesini de yazın.');
        if (`${v.intro ?? ''}${v.body ?? ''}`.trim().length < 20) throw new ActionError('İngilizce metin en az 20 karakter olmalıdır.');
      }
      const fields = Object.fromEntries(Object.entries(v).filter(([, x]) => (Array.isArray(x) ? x.length > 0 : Boolean(x))));
      ({ error } = await ctx.supabase
        .from('content_translations')
        .upsert(
          // Ofisi veritabanı içerikten bulur; buradaki değer yalnız zorunlu alandır
          { organization_id: ctx.org.id, ...({ [sutun]: id } as { property_id?: string }), locale: 'en', fields, source_hash: createHash('sha256').update(kaynak.ozet).digest('hex') },
          { onConflict: `${sutun},locale` },
        ));
    }
    if (ceviriTablosuYok(error)) throw new ActionError('İngilizce metin özelliği bu veritabanında henüz etkin değil.');
    assertNoDbError(error as Parameters<typeof assertNoDbError>[0]);
    updateTag(tur === 'ilan' ? cacheTags.properties(ctx.org.id) : cacheTags.content(ctx.org.id));
    return { silindi: silinecek };
  });
}
