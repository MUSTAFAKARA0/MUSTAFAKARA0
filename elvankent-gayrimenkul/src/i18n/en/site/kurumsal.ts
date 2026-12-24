import type { Ceviri } from '@/i18n/cekirdek';
import type { KURUMSAL } from '@/i18n/tr/site/kurumsal';

const en = {
  'baslik.about': 'About us',
  'aciklama.about': 'Our office, how we work and how to reach us.',
  // Hizmet bölgesi ofisin serbest metnidir ("… genelinde" olabilir): cümleye katılmaz, ayrı yazılır
  bolgeParcasi: ' Area served: {{hizmet_bolgesi}}.',
  'metin.about': `{{sirket}} advises clients on buying, selling and renting property. Area served: {{hizmet_bolgesi}}.

## How we work

- We visit every property in person and share complete and accurate information.
- We assess prices together with current listings and market conditions in the area.
- We keep buyers, sellers, tenants and owners regularly informed throughout.`,
  'baslik.services': 'Our services',
  'aciklama.services': 'Advice on selling, letting, pricing and title deed procedures.',
  'metin.services': `## Selling

We manage the process with you, from the listing to the title deed, to bring your property together with the right buyer.

- Visiting the property and gathering complete information
- Preparing the listing text and photos
- Talking to prospective buyers and arranging viewings
- Following the paperwork and each step up to the title deed transfer

## Letting

We offer owners and tenants a clear and secure letting process.

- Initial conversations with prospective tenants
- Help with preparing the tenancy agreement
- Handover and inventory report

## Market and price analysis

We help you set a realistic price range based on similar listings in the area and current market conditions. For an official valuation report, we refer you to valuers licensed by the Capital Markets Board of Turkey (SPK).

## Title deed and paperwork

We guide you through the documents and official steps needed for sales and lettings.`,
} satisfies Ceviri<typeof KURUMSAL>;
export default en;
