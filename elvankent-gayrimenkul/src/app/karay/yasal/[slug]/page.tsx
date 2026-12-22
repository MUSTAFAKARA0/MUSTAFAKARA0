import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { findKarayLegal, KARAY_LEGAL } from '@/modules/karay/legal';
import { karaySiteUrl } from '@/modules/karay/site';
import { PLATFORM_BRAND } from '@/platform/branding/platform-brand';

export function generateStaticParams() {
  return KARAY_LEGAL.map((d) => ({ slug: d.slug }));
}

export async function generateMetadata({ params }: PageProps<'/karay/yasal/[slug]'>): Promise<Metadata> {
  const doc = findKarayLegal((await params).slug);
  // Bilinmeyen belge: 404 ağacı (karay/not-found.tsx) çizilir; düzenin ana sayfa canonical'ı orada kaldırılır
  if (!doc) notFound();
  const base = await karaySiteUrl();
  // Taslak metinler arama motorlarına kapalıdır. Canonical düzenden (ana sayfa) miras ALINMAZ: her belge kendi adresini
  // verir (KARAY_HOSTS'ta kökte /yasal/{slug}, paylaşılan adreste /karay/yasal/{slug}); metin onaylanıp dizine
  // açıldığında arama motoru belgeyi ana sayfanın kopyası saymaz.
  return {
    title: `${doc.title} (taslak)`,
    robots: { index: false, follow: true },
    alternates: { canonical: base.path(`/yasal/${doc.slug}`) },
  };
}

/** KARAYS yasal metinleri — TASLAK (hukuki onay ve şirket bilgileri bekleniyor). Renkler karay.css jetonlarından (ham renk yok). */
export default async function KarayLegalPage({ params }: PageProps<'/karay/yasal/[slug]'>) {
  const doc = findKarayLegal((await params).slug);
  if (!doc) notFound();
  return (
    <article className="ky-legal">
      <nav aria-label="Konum" className="ky-legal__crumb">
        <Link href="/karay">{PLATFORM_BRAND.name}</Link>
        <span aria-hidden="true">›</span>
        <span>{doc.title}</span>
      </nav>
      <h1>{doc.title}</h1>
      <p role="note" className="ky-legal__draft">
        TASLAK — Bu metin henüz hukuki olarak onaylanmamıştır; köşeli parantez içindeki bilgiler şirket tarafından girilecektir.
      </p>
      <div className="ky-legal__body">
        {doc.sections.map((s) => (
          <section key={s.heading}>
            <h2>{s.heading}</h2>
            <p>{s.body}</p>
          </section>
        ))}
      </div>
    </article>
  );
}
