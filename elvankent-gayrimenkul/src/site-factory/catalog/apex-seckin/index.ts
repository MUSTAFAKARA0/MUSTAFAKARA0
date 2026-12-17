import { defineFamily } from '@/site-factory/types';

// Tasarım ailesi paketi: yalnızca veri. Sözleşme: src/site-factory/catalog/index.ts (APEX + SIGNATURE, 17.12.2026)
export default defineFamily({
  id: 'apex-seckin',
  name: 'Lüks Konut',
  description: 'Tam ekran mimari fotoğraf, zarif serif başlık, geniş boşluklar ve pirinç çizgili premium ilan kartları.',
  audience: 'Lüks konut, villa ve rezidans portföyleri',
  theme: 'seckin',
  palette: 'apex-estate',
  style: { hero: 'cinematic', headerLayout: 'transparent', card: 'outline', cardLayout: 'editorial', footerLayout: 'editorial', motion: 'expressive' },
  home: ['hero', 'spotlight', 'showcase', 'latest', 'regions', 'contact'],
});
