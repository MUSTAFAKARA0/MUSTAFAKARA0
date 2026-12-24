import type { Ceviri } from '@/i18n/cekirdek';
import type { BLOG } from '@/i18n/tr/site/blog';

const en = {
  baslik: 'Property guides',
  baslikSayfa: 'Property guides – Page {sayfa}',
  metaAciklama: '{ofis} guides: helpful articles on buying, selling, renting and investing in property.',
  aciklama: 'What you need to know about buying, selling, renting and investing: title deeds, mortgages and local areas.',
  yaziyiOkuyun: 'Read the article',
  bosBaslik: 'No articles yet',
  bosAciklama: 'There are no published guides at the moment. You can browse our current listings instead.',
  bulunamadi: 'Article not found',
  okumaSuresi: { one: '{n} min read', other: '{n} min read' },
  sonGuncelleme: 'Last updated: {tarih}',
  iletisim: 'Contact',
  birlikteBulalim: 'Let’s find the property you are looking for together',
  birlikteBulalimMetin: 'Share your budget and what you expect; we will look at suitable options for you.',
  ilanlariInceleyin: 'Browse listings',
  bizeUlasin: 'Contact us',
  digerYazilar: 'More articles',
  tumYazilar: 'All articles',
} satisfies Ceviri<typeof BLOG>;
export default en;
