'use server';

import { createHash } from 'node:crypto';
import { updateTag } from 'next/cache';
import { z } from 'zod';
import type { T } from '@/i18n/cekirdek';
import { INGILIZCE_METIN } from '@/i18n/tr/panel/ingilizce-metin';
import { cacheTags } from '@/lib/cache-tags';
import { formatNumber } from '@/lib/format';
import { isUuid } from '@/lib/utils';
import { kaynakMetni } from '@/modules/content/admin-ceviri';
import { CEVIRI_SUTUNU, ceviriTablosuYok, type CeviriTuru } from '@/modules/content/ceviri';
import { ActionError, assertNoDbError, NotFoundError, runAction, type ActionResult, type Ileti } from '@/platform/actions';
import { panelT } from '@/platform/auth/panel-dili';
import { requirePermission } from '@/platform/auth/session';

/**
 * Ofis içeriğinin isteğe bağlı İngilizcesini kaydeder. Bütün alanlar boşsa çeviri silinir ve site Türkçe metne döner.
 * Yetki içeriğin kendisiyle aynıdır (ilan: properties.update, ötekiler: content.manage); asıl karar satır politikasındadır.
 */
type MetinT = T<typeof INGILIZCE_METIN.tr>;
/** Kullanıcının dilinde ileti */
const ileti = (yaz: (t: MetinT) => string): Ileti => (_, cevir) => yaz(cevir(INGILIZCE_METIN));

/** Şemalar; iletiler `t`nin dilindedir */
function semalar(t: MetinT) {
  const satir = (min: number, max: number, alan: string) =>
    z
      .string()
      .transform((v) => v.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim())
      .pipe(z.string().min(min, { error: t('enAzKarakter', { alan, n: min }) }).max(max, { error: t('enFazlaKarakter', { alan, n: max }) }));
  const uzun = (min: number, max: number, alan: string) =>
    z
      .string()
      .transform((v) => v.replace(/\r\n?/g, '\n').replace(/\u0000/g, '').trim())
      .pipe(z.string().min(min, { error: t('enAzKarakter', { alan, n: min }) }).max(max, { error: t('enFazlaKarakter', { alan, n: formatNumber(max, t.locale) }) }));
  const soru = z.object({ q: satir(0, 300, t('alan.soru')), a: satir(0, 2000, t('alan.yanit')) });
  return {
    ilan: z.object({ title: satir(3, 120, t('alan.baslik')), description: uzun(20, 10_000, t('alan.aciklama')) }),
    yazi: z.object({ title: satir(3, 140, t('alan.baslik')), excerpt: satir(0, 300, t('alan.ozet')), body: uzun(20, 50_000, t('alan.icerik')) }),
    sayfa: z.object({ title: satir(2, 120, t('alan.baslik')), body: uzun(20, 60_000, t('alan.icerik')) }),
    bolge: z.object({ intro: satir(0, 600, t('alan.giris')), body: uzun(0, 20_000, t('alan.rehber')), faqs: z.array(soru).max(20) }),
  } as const;
}

export type CeviriGirdisi = { title?: string; description?: string; excerpt?: string; intro?: string; body?: string; faqs?: { q: string; a: string }[] };

const bos = (g: CeviriGirdisi) => ![g.title, g.description, g.excerpt, g.intro, g.body, ...(g.faqs ?? []).flatMap((f) => [f.q, f.a])].some((v) => v?.trim());

export async function saveTranslation(tur: CeviriTuru, id: string, girdi: CeviriGirdisi): Promise<ActionResult<{ silindi: boolean }>> {
  const SEMA = semalar(await panelT(INGILIZCE_METIN));
  return runAction(async () => {
    if (!(tur in SEMA) || !isUuid(id)) throw new NotFoundError(ileti((t) => t('icerikYok')));
    const ctx = await requirePermission(tur === 'ilan' ? 'properties.update' : 'content.manage');
    const kaynak = await kaynakMetni(ctx, tur, id);
    if (!kaynak) throw new NotFoundError(ileti((t) => t('icerikYabanci')));
    const sutun = CEVIRI_SUTUNU[tur];
    const silinecek = bos(girdi);
    let error: { code?: string } | null;
    if (silinecek) {
      ({ error } = await ctx.supabase.from('content_translations').delete().eq(sutun, id).eq('locale', 'en'));
    } else {
      const v: CeviriGirdisi = SEMA[tur].parse(girdi);
      if (v.faqs) {
        if (v.faqs.some((f) => Boolean(f.q) !== Boolean(f.a))) throw new ActionError(ileti((t) => t('yanitEksik')));
        // Türkçe sorularla sıra eşliği korunur: boş çift saklanır, sitede görünmez
        if (!v.faqs.some((f) => f.q)) v.faqs = [];
      }
      // Türkçesi olan bölümün İngilizcesi boş kalırsa İngilizce sayfada o bölüm kaybolurdu
      if (tur === 'bolge') {
        if (kaynak.intro && !v.intro) throw new ActionError(ileti((t) => t('girisEksik')));
        if (kaynak.body && !v.body) throw new ActionError(ileti((t) => t('rehberEksik')));
        if (`${v.intro ?? ''}${v.body ?? ''}`.trim().length < 20) throw new ActionError(ileti((t) => t('cokKisa')));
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
    if (ceviriTablosuYok(error)) throw new ActionError(ileti((t) => t('etkinDegil')));
    assertNoDbError(error as Parameters<typeof assertNoDbError>[0]);
    updateTag(tur === 'ilan' ? cacheTags.properties(ctx.org.id) : cacheTags.content(ctx.org.id));
    return { silindi: silinecek };
  });
}
