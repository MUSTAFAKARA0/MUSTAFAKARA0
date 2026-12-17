import { defineFamily } from '@/site-factory/types';

// Tasarım ailesi paketi: yalnızca veri. Sözleşme: src/site-factory/catalog/index.ts (APEX + SIGNATURE, 17.12.2026)
export default defineFamily({
  id: 'apex-cagdas',
  name: 'Çağdaş',
  description: 'Modern ızgara, görsel ağırlıklı ilan kartları ve öne çıkan arama alanı. Canlı mor-mavi vurgular.',
  audience: 'Genç, dijital odaklı ve şehir merkezli ofisler',
  theme: 'cagdas',
  palette: 'apex-contemporary',
  style: { hero: 'centered', headerLayout: 'classic', card: 'flat', cardLayout: 'overlay', footerLayout: 'classic', motion: 'expressive' },
  home: ['hero', 'categories', 'latest', 'showcase', 'regions', 'contact'],
});
