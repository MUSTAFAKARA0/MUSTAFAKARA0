'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { TextAreaField, TextField } from '@/components/admin/editor/fields';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';
import { saveTranslation } from '@/app/actions/admin-ceviri';
import type { CeviriAlanlari, CeviriTuru } from '@/modules/content/ceviri';

type Metin = 'title' | 'description' | 'excerpt' | 'intro' | 'body';

const ALANLAR: Record<CeviriTuru, { ad: Metin; etiket: string; en: number; satir?: number; ipucu?: string }[]> = {
  ilan: [
    { ad: 'title', etiket: 'İngilizce başlık', en: 120 },
    { ad: 'description', etiket: 'İngilizce açıklama', en: 10_000, satir: 8 },
  ],
  yazi: [
    { ad: 'title', etiket: 'İngilizce başlık', en: 140 },
    { ad: 'excerpt', etiket: 'İngilizce özet', en: 300, satir: 3 },
    { ad: 'body', etiket: 'İngilizce içerik', en: 50_000, satir: 14, ipucu: 'Biçimlendirme Türkçe içerikle aynıdır (## başlık, - liste).' },
  ],
  sayfa: [
    { ad: 'title', etiket: 'İngilizce başlık', en: 120 },
    { ad: 'body', etiket: 'İngilizce içerik', en: 60_000, satir: 14, ipucu: '{{sirket}} gibi otomatik alanlar burada da çalışır.' },
  ],
  bolge: [
    { ad: 'intro', etiket: 'İngilizce giriş metni', en: 600, satir: 3 },
    { ad: 'body', etiket: 'İngilizce bölge rehberi', en: 20_000, satir: 10 },
  ],
};

export function IngilizceForm({ tur, id, kayit, sorular, eskidi }: { tur: CeviriTuru; id: string; kayit: CeviriAlanlari | null; sorular: { tr: string; q: string; a: string }[]; eskidi: boolean }) {
  const router = useRouter();
  const [metinler, setMetinler] = useState<Partial<Record<Metin, string>>>(() => Object.fromEntries(ALANLAR[tur].map((a) => [a.ad, kayit?.[a.ad] ?? ''])));
  const [faqs, setFaqs] = useState(() => sorular.map(({ q, a }) => ({ q, a })));
  const [hatalar, setHatalar] = useState<Record<string, string>>({});
  const [bekliyor, setBekliyor] = useState(false);
  const simdi = JSON.stringify([metinler, faqs]);
  const [kayitli, setKayitli] = useState(simdi);
  const [uyari, setUyari] = useState(eskidi);
  const degisti = simdi !== kayitli;

  useEffect(() => {
    if (!degisti) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [degisti]);

  async function kaydet() {
    setBekliyor(true);
    setHatalar({});
    const res = await saveTranslation(tur, id, { ...metinler, ...(tur === 'bolge' ? { faqs } : {}) });
    setBekliyor(false);
    if (!res.ok) {
      setHatalar(Object.fromEntries(Object.entries(res.fieldErrors ?? {}).map(([k, v]) => [k, v[0]])));
      toast.error(res.error);
      return;
    }
    setKayitli(simdi);
    setUyari(false);
    toast.success(res.data.silindi ? 'İngilizce metin kaldırıldı.' : 'İngilizce metin kaydedildi.');
    router.refresh();
  }

  return (
    <div className="space-y-5">
      {uyari && (
        <p role="status" className="rounded-lg bg-warning-soft px-3 py-2 text-[12.5px] font-medium text-warning">
          Türkçe metin, İngilizcesi kaydedildikten sonra değişti. İngilizce metni gözden geçirip yeniden kaydedin.
        </p>
      )}
      <div lang="en" className="space-y-5">
        {ALANLAR[tur].map((a) => {
          const ortak = { label: a.etiket, name: a.ad, value: metinler[a.ad] ?? '', onChange: (v: string) => setMetinler((m) => ({ ...m, [a.ad]: v })), maxLength: a.en, errors: hatalar, hint: a.ipucu };
          return a.satir ? <TextAreaField key={a.ad} {...ortak} rows={a.satir} /> : <TextField key={a.ad} {...ortak} />;
        })}
      </div>
      {tur === 'bolge' && sorular.length > 0 && (
        <fieldset className="space-y-4">
          <legend className="text-[13.5px] font-semibold">Sık sorulan sorular</legend>
          <p className="text-[12.5px] text-muted-foreground">İngilizcesini yazmadığınız soru İngilizce sayfada görünmez.</p>
          {sorular.map((s, i) => {
            const yaz = (p: Partial<{ q: string; a: string }>) => setFaqs((l) => l.map((f, j) => (j === i ? { ...f, ...p } : f)));
            return (
              <div key={i} className="space-y-3 rounded-xl border border-border p-4">
                <p className="text-[13px] text-muted-foreground">{s.tr}</p>
                <TextField label="İngilizce soru" name={`faq-q-${i}`} value={faqs[i].q} onChange={(q) => yaz({ q })} maxLength={300} />
                <TextAreaField label="İngilizce yanıt" name={`faq-a-${i}`} value={faqs[i].a} onChange={(a) => yaz({ a })} maxLength={2000} rows={3} />
              </div>
            );
          })}
        </fieldset>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => void kaydet()} loading={bekliyor} disabled={!degisti && !uyari}>
          {!bekliyor && <Save />} İngilizceyi kaydet
        </Button>
        {degisti && <span className="text-[12.5px] text-muted-foreground">Kaydedilmemiş değişiklikler var.</span>}
      </div>
    </div>
  );
}
